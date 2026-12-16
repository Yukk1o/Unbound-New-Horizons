import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

import mining
from world_sources import bundled, prepare, washing_recipes, ingest, block_modifier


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

    def test_sandbox_water_level_and_consumption(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for k, value in [("original_recipes", {"recipes": {}}), ("tags_static", {}), ("mods", {})]:
                (root / (k + ".json")).write_text(json.dumps(value))
            (root / "server_scripts").mkdir()
            (root / "server_scripts/test.js").write_text("""
            BlockEvents.rightClicked(e => {
              if(e.block.id !== 'minecraft:water_cauldron')return
              const n = Number(e.block.properties.level)
              if(e.item.id === 'x:dirty' || (n === 1 && e.item.id === 'x:partial'))e.item.shrink(1)
              e.cancel()
              if(n===1)e.block.set('minecraft:cauldron')
              else e.block.set('minecraft:water_cauldron',{level:n-1})
              e.player.give(Item.of('x:clean'))
            })""")
            subprocess.run(["node", mining.HERE / "js/harness.mjs", "--out", tmp, "--kubejs", tmp],
                           check=True, capture_output=True)
            events = json.loads((root / "harness_result.json").read_text("utf8"))["washing"]
            row, = washing_recipes(events)
            self.assertEqual(row["outputs"], ["x:clean"])
            self.assertEqual([s["alts"][0] for s in row["inputs"]],
                             ["x:dirty", "minecraft:water_bucket", "minecraft:cauldron"])
