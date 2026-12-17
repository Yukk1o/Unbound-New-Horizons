from recipe_graph.paths import TOOL_DIR
import unittest
import json
import subprocess
import tempfile
from pathlib import Path
from fractions import Fraction

from recipe_graph.graph.mobdrops import normalize_recipe, normalize_all
from recipe_graph.sources.spawns import ingest, resolve, loot_hints
from recipe_graph.checks.yield_check import balances, Unsupported


class TemplateTests(unittest.TestCase):
    def test_neoforge_overlay_and_shaped_key(self):
        from recipe_graph.collection.collect import neoforge_recipes, normalize_shaped
        recipes = neoforge_recipes()
        self.assertIn({"tag": "c:rods/wooden"}, recipes["minecraft:stone_axe"]["json"]["key"].values())
        raw = {"type": "minecraft:crafting_shaped", "key": {
            "A": [{"item": "book"}], "B": [{"item": "x:a"}, {"item": "x:b"}]}}
        normalized = normalize_shaped(raw)
        self.assertEqual(normalized["key"]["A"], {"item": "minecraft:book"})
        self.assertEqual(normalized["key"]["B"], raw["key"]["B"])
        self.assertIsInstance(raw["key"]["A"], list)

    def test_wood_variants(self):
        from recipe_graph.extensions.supplementaries import wood_variants
        mods = {"moonlight": {"jar": "moonlight-1.21.1-3.8.3-neoforge.jar"},
                "supplementaries": {"jar": "supplementaries-1.21.1-4.1.4-neoforge.jar"}}
        recipes = {}
        for family, items in [("way_sign", ["minecraft:oak_sign"]),
                              ("cannon_boat", ["supplementaries:cannon", "minecraft:oak_boat"])]:
            rid = "supplementaries:" + family + "_oak"
            recipes[rid] = {"type": "minecraft:crafting_shapeless", "json": {
                "ingredients": [{"item": i} for i in items], "result": {"id": rid, "count": 2}}}
        for item in ("x:pine_sign", "x:pine_planks", "x:pine_boat", "x:dry_sign", "x:dry_planks"):
            recipes[item] = {"json": {"result": {"id": item}}}
        self.assertFalse(wood_variants(recipes, {}))
        generated = wood_variants(recipes, mods)
        self.assertEqual(len(generated), 3)
        rid = "supplementaries:cannon_boat_pine"
        row = generated[rid]
        self.assertEqual(row["json"]["result"]["id"], "supplementaries:x/cannon_boat_pine")
        slots = normalize_recipe(rid, row["type"], row["json"])[0]["inputs"]
        self.assertEqual([v["raw"] for v in slots], [["supplementaries:cannon"], ["x:pine_boat"]])
        self.assertEqual(balances(row, {})[0], {("supplementaries:cannon",): 1, ("x:pine_boat",): 1})
        self.assertEqual(balances(generated["supplementaries:way_sign_dry"], {})[0], {("x:dry_sign",): 1})
        recipes[rid] = row
        self.assertNotIn(rid, wood_variants(recipes, mods))
        for item in ("minecraft:bamboo_raft", "minecraft:bamboo_sign", "minecraft:bamboo_planks",
                     "dungeonsdelight:wormwood_boat", "minecraft:dark_oak_sign", "minecraft:dark_oak_planks"):
            recipes[item] = {"json": {"result": {"id": item}}}
        variants = wood_variants(recipes, mods)
        self.assertIn("supplementaries:way_sign_dark_oak/minecraft/dark_oak", variants)
        for name, actual in [("bamboo", "minecraft:bamboo_raft"), ("wormwood", "dungeonsdelight:wormwood_boat")]:
            inputs = balances(variants["supplementaries:cannon_raft_" + name], {})[0]
            self.assertIn((actual,), inputs)

    def test_replacement_and_stack_count(self):
        rows = {}
        for rid, kind in [("craft", "minecraft:crafting_shaped"), ("machine", "mekanism:mek_data")]:
            rows["x:" + rid] = {"type": kind, "json": {"type": kind, "key": {
                "A": {"tag": "c:basic"}, "B": {"tag": "c:multi"}}, "result": {"id": "x:chip"}}}
        for rid in ("keep", "delete"):
            rows["x:" + rid] = {"type": "mekanismelements:infinity_ore_reprocessing",
                                "json": {"output": {"id": "mekanism:dust_osmium", "count": 16}}}
        rows["x:tagged"] = {"type": "immersiveengineering:crusher",
                            "json": {"result": {"basePredicate": {"tag": "c:dusts/osmium"}, "count": 2}}}
        rows["x:other"] = {"type": "modernfoundry:casting_table", "json": {"result": {"tag": "c:other"}}}
        tags = {"item": {"c:dusts/osmium": ["mekanism:dust_osmium"], "c:other": ["mekanism:dust_osmium", "x:y"],
                         "c:basic": ["x:chip"], "c:multi": ["x:chip", "x:other"]}}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "server_scripts").mkdir()
            (root / "server_scripts/test.js").write_text("""
                ServerEvents.recipes(e => {
                    e.remove({output: /^mekanism:dust_osmium$/})
                    e.remove({id: 'x:delete'})
                    e.forEachRecipe({id: 'x:other'}, r => {
                        const res=r.json.get('result')
                        e.custom({type:'x:test', cast:res, fluid:{tag:res.get('tag')}}).id('x:copy')
                    })
                    e.replaceInput({input: 'x:chip'}, 'x:chip', '#c:lv')
                    e.shaped('2x ae2:formation_core', ['a'], {a: 'x:chip'}).id('x:two')
                    e.shapeless('4x x:part', ['x:chip']).id('x:four')
                })
            """, encoding="utf8")
            for key, obj in [("original_recipes", {"recipes": rows}), ("tags_static", tags), ("mods", {})]:
                (root / (key + ".json")).write_text(json.dumps(obj), encoding="utf8")
            subprocess.run(["node", TOOL_DIR / "js/harness.mjs", "--out", tmp, "--kubejs", tmp],
                           check=True, capture_output=True)
            result = json.loads((root / "effective_recipes.json").read_text("utf8"))["recipes"]
            self.assertIn("x:keep", result)
            self.assertNotIn("x:tagged", result)
            self.assertIn("x:other", result)
            self.assertEqual(result["x:copy"]["json"], {
                "type": "x:test", "cast": {"tag": "c:other"}, "fluid": {"tag": "c:other"}})
            self.assertNotIn("x:delete", result)
            self.assertEqual(result["x:two"]["json"]["result"], {"id": "ae2:formation_core", "count": 2})
            self.assertEqual(result["x:four"]["json"]["result"], {"id": "x:part", "count": 4})
            self.assertEqual(result["x:craft"]["json"]["key"], {"A": {"tag": "c:lv"}, "B": {"tag": "c:multi"}})
            self.assertEqual(result["x:craft"]["json"]["result"], {"id": "x:chip"})
            self.assertEqual(result["x:machine"]["json"], rows["x:machine"]["json"])


class TagTests(unittest.TestCase):
    def test_registered_item_conditions_are_version_bound(self):
        from recipe_graph.collection.collect import registry_facts, missing_mods
        row = {"neoforge:conditions": [{"type": "neoforge:item_exists", "item": "x:missing"}]}
        self.assertEqual(missing_mods(row, {"x"}, {"x:missing"}), ["x:missing"])
        self.assertEqual(missing_mods(row, {"x"}), [])
        self.assertEqual(registry_facts({"x": {"jar": "future.jar"}}), (set(), {}))

    def test_plural_tag_folders_are_not_loaded(self):
        from recipe_graph.collection.collect import scan_kubejs_data
        with tempfile.TemporaryDirectory() as tmp:
            for folder in ("items", "fluids", "item", "fluid"):
                path = Path(tmp, "data", "x", "tags", folder, folder + ".json")
                path.parent.mkdir(parents=True)
                path.write_text('{"values":["x:member"]}', encoding="utf8")
            layer, stats = scan_kubejs_data(tmp)
            self.assertEqual(stats["legacy_plural_tag_files"], 2)
            self.assertEqual(set(layer["tags"]["item"]), {"x:item"})
            self.assertEqual(set(layer["tags"]["fluid"]), {"x:fluid"})

    def test_nested_tag_removal_across_layers(self):
        from recipe_graph.collection.collect import merge_tag_layers, expand_tags
        base = {"item": {"fish": ["x:cod", "x:pufferfish"], "food": ["#fish"], "meal": ["#food"]}}
        layer = {"item": {"food": {"remove": ["x:pufferfish"]}}}
        def members(*layers):
            return expand_tags(merge_tag_layers([base, layer, *layers]))[0]["item"]["meal"]
        self.assertEqual(members(), ["x:cod"])
        self.assertEqual(members({"item": {"food": ["x:pufferfish"]}}), ["x:cod", "x:pufferfish"])
        self.assertEqual(members({"item": {"food": {"replace": True, "values": ["x:b"]}}}), ["x:b"])

    def test_vanilla_tag_version(self):
        from recipe_graph.collection.collect import VANILLA_TAGS_FILE
        items = json.loads(VANILLA_TAGS_FILE.read_text("utf8"))["item"]
        self.assertIn("minecraft:trim_templates", items)
        self.assertNotIn("minecraft:wooden_tool_materials", items)

    def test_condition_order(self):
        conditions = {
            "script": {"type": "hilt:tag_filled", "tag": "c:added"},
            "empty": {"type": "hilt:tag_filled", "tag": "c:missing"},
            "fluid": {"type": "hilt:tag_filled", "tag": "c:added", "registry": "minecraft:fluid"},
            "nested": {"type": "neoforge:not", "value": {"type": "neoforge:tag_empty", "tag": "c:missing"}},
            "combo": {"type": "hilt:tag_combination_filled", "match": "c:missing"},
            "positive": {"type": "neoforge:tag_empty", "tag": "c:added"},
            "intersection": {"type": "hilt:tag_combination_filled", "match": ["c:added", "c:other"]},
            "ignored": {"type": "hilt:tag_combination_filled", "match": "c:added", "ignore": "c:added"},
            "or_empty": {"type": "neoforge:or", "values": [
                {"type": "hilt:tag_filled", "tag": "c:missing"},
                {"type": "neoforge:mod_loaded", "modid": "absent"}]},
            "or_unknown": {"type": "neoforge:or", "values": [
                {"type": "hilt:tag_filled", "tag": "c:missing"}, {"type": "other:condition"}]},
            "not_unknown": {"type": "neoforge:not", "value": {"type": "other:condition"}},
            "and_false": {"type": "neoforge:and", "values": [
                {"type": "hilt:tag_filled", "tag": "c:missing"}, {"type": "other:condition"}]},
            "unknown": {"type": "other:condition", "tag": "c:missing"},
        }
        recipes = {"x:" + k: {"type": "x:test", "json": {"neoforge:conditions": [c]}}
                   for k, c in conditions.items()}
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "server_scripts").mkdir()
            (root / "server_scripts/test.js").write_text("""
                ServerEvents.recipes(e => {
                    if (e.containsRecipe({id: 'x:empty'})) throw Error('inactive recipe')
                })
                ServerEvents.tags('item', e => { e.add('c:added', 'x:a'); e.add('c:other', 'x:b') })
            """, encoding="utf8")
            for key, obj in [("original_recipes", {"recipes": recipes, "rawTags": {
                    "item": {"c:parent": ["#c:added"], "c:top": ["#c:parent", "x:base"]}}}), ("tags_static", {}), ("mods", {})]:
                (root / (key + ".json")).write_text(json.dumps(obj), encoding="utf8")
            subprocess.run(["node", TOOL_DIR / "js/harness.mjs", "--out", tmp, "--kubejs", tmp],
                           check=True, capture_output=True)
            result = json.loads((root / "effective_recipes.json").read_text("utf8"))
            updated = json.loads((root / "tags_final.json").read_text("utf8"))
            self.assertEqual(updated["item"]["c:top"], ["x:a", "x:base"])
            self.assertEqual(result["stats"]["errors"], 0)
            self.assertEqual(set(result["recipes"]), {"x:script", "x:unknown", "x:or_unknown", "x:not_unknown"})

    def test_optional_tag_provider(self):
        from recipe_graph.collection.collect import parse_tag_json
        data = {"values": [{"id": "absent:optional", "required": False},
                           {"id": "loaded:optional", "required": False},
                           {"id": "#absent:tag", "required": False},
                           {"id": "absent:required"}, "other:explicit"]}
        self.assertEqual(parse_tag_json(data, {"loaded"})["values"],
                         ["loaded:optional", "#absent:tag", "absent:required", "other:explicit"])
        self.assertEqual(parse_tag_json({"remove": [{"id": "#loaded:excluded", "required": False},
                                                     "loaded:other"]})["remove"],
                         ["#loaded:excluded", "loaded:other"])

    def test_reprocessing_needs_seawater_and_machine(self):
        from recipe_graph.graph.machines import attach_machines
        typ = "mekanismelements:infinity_ore_reprocessing"
        record = {"id": "x:tin", "type": typ, "json": {
            "chemical_input": {"chemical": "mekanismelements:seawater", "amount": 9500},
            "item_input": {"item": "mekanism:dirty_dust_tin", "count": 1},
            "output": {"id": "mekanism:dust_tin", "count": 16}}}
        inputs, outputs, _ = balances(record, {})
        self.assertEqual(inputs, {("chem:mekanismelements:seawater",): 9500, ("mekanism:dirty_dust_tin",): 1})
        self.assertEqual(outputs, {"mekanism:dust_tin": 16})
        recipes = normalize_all([record], {})[0]
        attach_machines(recipes, [record])
        self.assertTrue(any(slot.get("machine") and slot["alts"] == [typ] for slot in recipes[0]["inputs"]))

    def test_block_registry_and_missing_slot(self):
        record = {"id": "x:mud", "type": "modernfoundry:casting_basin", "json": {
            "cast": {"type": "modernfoundry:block_tag", "tag": "x:dirt"}, "result": "minecraft:mud"}}
        tags = {"item": {"x:dirt": ["x:wrong"]}}
        recipes, _, _, report = normalize_all([record], tags)
        self.assertEqual(report["unresolvedInputs"][0]["alternatives"], ["#block:x:dirt"])
        self.assertEqual(recipes[0]["inputs"][0]["alts"], [])
        tags["block"] = {"x:dirt": ["minecraft:dirt"]}
        self.assertEqual(normalize_all([record], tags)[0][0]["inputs"][0]["alts"], ["minecraft:dirt"])


class GenerationTests(unittest.TestCase):
    def test_tags_override_and_removal(self):
        data = {}
        def put(name, obj):
            ingest(data, "data/minecraft/" + name + ".json", obj)
        put("tags/worldgen/biome/is_overworld", {"values": ["#minecraft:woods"]})
        put("tags/worldgen/biome/woods", {"values": ["minecraft:forest"]})
        put("worldgen/biome/forest", {"spawners": {"monster": [{"type": "test:a"}]}})
        put("neoforge/biome_modifier/add", {"type": "neoforge:add_spawns",
            "biomes": "#minecraft:woods", "spawners": {"type": "test:b"}})
        put("neoforge/biome_modifier/remove", {"type": "neoforge:remove_spawns",
            "biomes": "minecraft:forest", "entity_types": ["test:a"]})
        found = resolve(data)["evidence"]
        self.assertNotIn("test:a", found)
        self.assertIn("minecraft:overworld", found["test:b"])
        put("neoforge/biome_modifier/add", {"type": "neoforge:none"})
        self.assertFalse(resolve(data)["evidence"])

    def test_moon_and_unmapped(self):
        data = {}
        ingest(data, "data/u/dimension/moon.json", {"generator": {"biome_source": {
            "type": "new_horizoncore:radial_rings", "ice_biome": "u:ice", "ring_biome": "u:ring",
            "base": {"type": "minecraft:multi_noise", "biomes": [{"biome": "u:plain"}]}}}})
        for name in ("plain", "ring", "ice", "other"):
            ingest(data, "data/u/worldgen/biome/" + name + ".json",
                   {"spawners": {"monster": [{"type": name}]}})
        report = resolve(data)
        self.assertEqual(set(report["evidence"]), {"plain", "ring", "ice"})
        self.assertIn("biome/u:other", report["unresolved"])

    def test_shared_loot_conditions_only(self):
        entry = {"type": "minecraft:item", "name": "shard"}
        table = {"pools": [{"conditions": [{"condition": "minecraft:killed_by_player"}],
                            "entries": [entry]}]}
        self.assertTrue(loot_hints(table)["shard"])
        table["pools"].append({"entries": [entry]})
        self.assertFalse(loot_hints(table))


class YieldParsingTests(unittest.TestCase):
    def test_creosote_uses_fluid_registry_and_millibuckets(self):
        oil = "immersiveengineering:creosote"
        tags = {"fluid": {"c:creosote": [oil]}, "item": {"c:creosote": ["wrong:bucket"]}}
        ingredient = {"type": "immersiveengineering:fluid_stack", "tag": "c:creosote", "amount": 1000}
        shaped = {"id": "wood", "type": "immersiveengineering:shaped_fluid",
                  "json": {"pattern": ["www", "wbw", "www"], "key": {"w": {"item": "x:plank"}, "b": ingredient},
                           "result": {"id": "x:wood", "count": 8}}}
        oven = {"id": "oven", "type": "immersiveengineering:coke_oven",
                "json": {"input": {"item": "x:coal"}, "creosote": 500, "result": {"id": "x:coke"}}}
        recipes, _, missing, _ = normalize_all([shaped, oven], tags)
        self.assertFalse(missing)
        slot = recipes[0]["inputs"][1]
        self.assertEqual((slot["alts"], slot["count"], slot["unit"]), (["fluid:" + oil], 1000, "mB"))
        self.assertEqual(recipes[1]["outputs"], ["x:coke", "fluid:" + oil])
        self.assertEqual(recipes[1]["fluidOutputs"]["fluid:" + oil], 500)
        self.assertEqual(balances(shaped, tags)[0][("fluid:" + oil,)], 1000)
        self.assertEqual(balances(oven, tags)[1]["fluid:" + oil], 500)
        oven["json"]["creosote"] = 0
        self.assertEqual(normalize_all([oven], tags)[0][0]["outputs"], ["x:coke"])

    def test_forestry_consumes_fluid_and_box(self):
        raw = {"box": {"item": "x:box"}, "liquid": {"id": "x:water", "amount": 100},
               "recipe": {"key": {"X": {"item": "x:dust"}}, "pattern": ["XX"],
                          "result": {"id": "x:out"}}}
        typ = "forestry:carpenter"
        inputs, _, _ = balances({"type": typ, "json": raw}, {})
        self.assertEqual(inputs, {("x:box",): 1, ("fluid:x:water",): 100, ("x:dust",): 2})
        normalized = normalize_recipe("x:test", typ, raw)
        self.assertEqual(len(normalized[0]["inputs"]), 3)

    def test_alternatives_and_cutting(self):
        raw = {"ingredients": [[{"item": "x:a"}, {"item": "x:b"}]],
               "result": [{"chance": 0.5, "item": {"id": "x:out", "count": 3}}]}
        rec = {"type": "farmersdelight:cutting", "json": raw}
        inputs, outputs, uncertain = balances(rec, {})
        self.assertEqual(inputs, {("x:a", "x:b"): 1})
        self.assertEqual(outputs["x:out"], Fraction(3, 2))
        self.assertTrue(uncertain)
        raw["ingredients"][0][0]["count"] = 2
        with self.assertRaises(Unsupported):
            balances(rec, {})
