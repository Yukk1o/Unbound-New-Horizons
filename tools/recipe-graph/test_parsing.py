import unittest
from fractions import Fraction

from mobdrops import normalize_recipe, normalize_all
from spawns import ingest, resolve, loot_hints
from yield_check import balances, Unsupported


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
