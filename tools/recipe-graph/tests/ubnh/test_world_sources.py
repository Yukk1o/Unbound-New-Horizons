from recipe_graph.paths import TOOL_DIR
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from recipe_graph.sources import mining
from recipe_graph.sources.world_sources import bundled, prepare, washing_recipes, ingest
from recipe_graph.extensions.immersiveengineering import block_modifier


class WorldTests(unittest.TestCase):
    def test_meteorite_needs_structure_config_tag_and_pick(self):
        d = mining.load()
        d["worldLoot"] = {"meteorite": {"presses": True, "config": "test"}}
        d["itemTags"] = {"ae2:inscriber_presses": ["ae2:logic_processor_press"]}
        def sources():
            rows, _ = mining.build(d, {}, {})
            return [r for r in rows if "ae2:logic_processor_press" in r["outputs"]]
        row = next(r for r in sources() if "minecraft:overworld" in r["id"])
        self.assertIn("minecraft:wooden_pickaxe", row["inputs"][1]["alts"])
        self.assertEqual(row["inputs"][0]["alts"], ["@dim/minecraft:overworld"])
        d["worldLoot"]["meteorite"]["presses"] = False
        self.assertFalse(sources())
        d["worldLoot"]["meteorite"]["presses"] = True
        d["worldgen/structure_set"].pop("ae2:meteorite")
        self.assertFalse(sources())

    def test_modifier_and_override(self):
        d = mining.load()
        state = bundled({"immersiveengineering": {"jar": "ImmersiveEngineering-1.21.1-12.4.2-194.jar"}})
        d["worldLoot"] = state
        rows, _ = mining.build(d, {}, {})
        direct = [r for r in rows if r["id"].startswith("@mine/minecraft:overworld/") and
                  r["outputs"] == ["immersiveengineering:seed"]]
        self.assertEqual(len(direct), 2)
        for r in direct:
            self.assertEqual(r["outputChances"]["immersiveengineering:seed"], 0.1)
            self.assertIn("不用剪刀", r["mining"]["conditions"])
        obj = state["definitions"]["immersiveengineering:hemp_from_grass"]
        obj["conditions"].append({"condition": "x:unknown"})
        self.assertIsNone(block_modifier(obj))
        ingest(state, "data/neoforge/loot_modifiers/global_loot_modifiers.json", {"replace": True})
        self.assertEqual(state["entries"], [])

    def test_config(self):
        with TemporaryDirectory() as tmp:
            p = Path(tmp)
            l0 = {"mods": {"ae2": {"jar": "appliedenergistics2-19.2.20.jar"}}}
            (p / "ae2-common.toml").write_text("[worldGen]\nspawnPressesInMeteorites=false")
            self.assertFalse(prepare(l0, p, p)["meteorite"]["presses"])
            l0["mods"]["ae2"]["jar"] = "other.jar"
            self.assertNotIn("meteorite", prepare(l0, p, p))

    def test_bamboo_requires_placement_and_loot(self):
        d = mining.load()
        def bamboo():
            rows, _ = mining.build(d, {"minecraft:overworld": {"start": True}}, {})
            return [r for r in rows if "minecraft:bamboo" in r["outputs"] and r["id"].startswith("@mine/")]
        self.assertTrue(bamboo())
        table = d["loot_table/blocks"].pop("minecraft:bamboo")
        self.assertFalse(bamboo())
        d["loot_table/blocks"]["minecraft:bamboo"] = table
        d["neoforge/biome_modifier"]["test:disable"] = {
            "type": "neoforge:remove_features", "features": "minecraft:bamboo",
            "biomes": "minecraft:bamboo_jungle"}
        self.assertFalse(bamboo())

    def test_mod_ores_respect_configs(self):
        mods = {"mekanism": {"jar": "Mekanism-1.21.1-10.7.19.85.jar"},
                "immersiveengineering": {"jar": "ImmersiveEngineering-1.21.1-12.4.2-194.jar"}}
        d = mining.load()
        with TemporaryDirectory() as tmp:
            path = Path(tmp)
            d["worldLoot"] = prepare({"mods": mods}, path, path)
            blocks = {b for _, b, _ in mining.ore_sources(d, {})}
            self.assertIn("immersiveengineering:ore_aluminum", blocks)
            self.assertNotIn("immersiveengineering:ore_lead", blocks)
            self.assertIn("mekanism:fluorite_ore", blocks)
            self.assertIn("mekanism:block_salt", blocks)
            salt = d["worldgen/placed_feature"]["mekanism:salt"]
            salt["placement"].append({"type": "unknown:restriction"})
            self.assertNotIn("mekanism:block_salt", {b for _, b, _ in mining.ore_sources(d, {})})
            salt["placement"].pop()
            (path / "Mekanism").mkdir()
            (path / "Mekanism/world.toml").write_text("[fluorite]\nshouldGenerate=false\n[salt]\nshouldGenerate=false")
            d["worldLoot"] = prepare({"mods": mods}, path, path)
            self.assertNotIn("mekanism:block_salt", {b for _, b, _ in mining.ore_sources(d, {})})
            self.assertNotIn("mekanism:fluorite_ore", {b for _, b, _ in mining.ore_sources(d, {})})

    def test_plant_needs_moon_and_stage(self):
        d = mining.load()
        key = "kubejs:moondew_stage3"
        d["interactions"] = {"columns": {key: {"file": "test", "states": [{"Name": "kubejs:moondew_seg0",
            "Properties": {"age": "3"}}], "low": {"x:fruit": 2}, "high": {"x:fruit": 3}}}}
        rows, _ = mining.build(d, {}, {})
        row, = [r for r in rows if r["outputs"] == ["x:fruit"]]
        self.assertEqual(row["inputs"][0]["alts"], ["@dim/unbound:moon"])
        self.assertIn("生长阶段 3", row["mining"]["conditions"])

    def test_sandbox_water_level_and_consumption(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for k, value in [("original_recipes", {"recipes": {}}), ("tags_static", {}), ("mods", {})]:
                (root / (k + ".json")).write_text(json.dumps(value))
            (root / "server_scripts").mkdir()
            (root / "server_scripts/test.js").write_text("""
            LevelEvents.tick(e => {
              const it=e.level.entities.iterator()
              while(it.hasNext()){
                const ent=it.next(), stack=ent.getItem()
                if(ent.isInWater() && stack.id==='x:ore')ent.setItem(Item.of('x:dust',stack.getCount()))
                if(ent.isInWater() && stack.id==='x:loss')ent.setItem(Item.of('x:dust',1))
                if(stack.id==='x:dry')ent.setItem(Item.of('x:dust',stack.getCount()))
              }
            })
            BlockEvents.rightClicked(e => {
              if(e.block.id !== 'minecraft:water_cauldron')return
              if(e.item.id === 'x:interrupted')e.cancel()
              const n = Number(e.block.properties.level)
              if(e.item.id === 'x:dirty' || e.item.id === 'x:interrupted' || (n === 1 && e.item.id === 'x:partial'))e.item.shrink(1)
              if(n===1)e.block.set('minecraft:cauldron')
              else e.block.set('minecraft:water_cauldron',{level:n-1})
              e.player.give(Item.of('x:clean'))
              e.cancel()
            })
            BlockEvents.drops('x:cable', e => {
              if(e.getTool().id !== 'x:cutter')e.getItemEntities().clear()
            })""")
            subprocess.run(["node", TOOL_DIR / "js/harness.mjs", "--out", tmp, "--kubejs", tmp],
                           check=True, capture_output=True)
            result = json.loads((root / "harness_result.json").read_text("utf8"))
            self.assertEqual(result["interactions"]["exits"][0]["inputs"], ["x:interrupted"])
            self.assertEqual(result["interactions"]["tools"]["x:cable"], ["x:cutter"])
            events = result["washing"]
            row, water = sorted(washing_recipes(events), key=lambda r: r["type"])
            self.assertEqual(water["outputs"], ["x:dust"])
            self.assertEqual([s["alts"][0] for s in water["inputs"]], ["x:ore", "fluid:minecraft:water"])
            self.assertTrue(water["inputs"][1]["tool"])
            self.assertEqual(row["outputs"], ["x:clean"])
            self.assertEqual([s["alts"][0] for s in row["inputs"]],
                             ["x:dirty", "minecraft:water_bucket", "minecraft:cauldron"])
