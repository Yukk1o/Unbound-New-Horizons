import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import ci
from recipe_graph.ci_profile import load, library
from recipe_graph.paths import PROFILE_PATH
from recipe_graph.sources.mining import build, load as terrain, block_drops
from recipe_graph.extensions.cyber_ware_port import blueprints
from recipe_graph.extensions.ae2 import condenser
from recipe_graph.sources.special_sources import inherit_dimensions, attach, DATA


class SpecialTests(unittest.TestCase):
    def test_placed_sources(self):
        data = terrain()
        data["worldLoot"] = {"surfaces": {"biomesoplenty:volcanic_plains": ["biomesoplenty:black_sand"]}}
        rows, _ = build(data, {}, {})
        found = {r["outputs"][0]: r for r in rows if r["type"] == "recipe_graph:mine"}
        for item in ("minecraft:cherry_sapling", "minecraft:sweet_berries", "minecraft:moss_block",
                     "biomesoplenty:orange_sand", "biomesoplenty:white_sand", "biomesoplenty:black_sand"):
            self.assertEqual(found[item]["inputs"][0]["alts"], ["@dim/minecraft:overworld"])
        self.assertEqual(found["minecraft:cherry_sapling"]["outputChances"]["minecraft:cherry_sapling"], .05)
        table = data["loot_table/blocks"]["minecraft:sweet_berry_bush"]
        self.assertFalse(list(block_drops(table, state={"Name": "minecraft:sweet_berry_bush",
                                                       "Properties": {"age": "1"}})))

    def test_meteorite_growth_does_not_require_press_chest(self):
        data = terrain()
        data["worldLoot"] = {"meteorite": {"presses": False, "flawlessOnly": True}}
        def rows():
            return [row for row in build(data, {}, {})[0] if "ae2:meteorite" in row.get("mining", {}).get("sources", {})]
        sources = rows()
        cluster = next(r for r in sources if r["outputs"] == ["ae2:certus_quartz_crystal"])
        self.assertTrue(cluster["id"].startswith("@salvage/"))
        self.assertIn("minecraft:wooden_pickaxe", cluster["inputs"][1]["alts"])
        self.assertNotIn(["ae2:quartz_block"], [r["outputs"] for r in sources])
        data["worldLoot"]["meteorite"]["flawlessOnly"] = False
        self.assertIn(["ae2:quartz_block"], [r["outputs"] for r in rows()])
        data["worldgen/structure_set"].pop("ae2:meteorite")
        self.assertFalse(rows())

    def test_water_only_for_default_transform(self):
        from recipe_graph.extensions.ae2 import water_transforms
        rows = [dict(id=k, type="ae2:transform", inputs=[]) for k in ("a", "b")]
        records = [dict(rows[0], json={"result": {"count": 2}}),
                   dict(rows[1], json={"circumstance": {"type": "explosion"}})]
        water_transforms(rows, records)
        self.assertEqual(rows[0]["inputs"][0]["alts"], ["fluid:minecraft:water"])
        self.assertEqual(rows[0]["outputCount"], 2)
        self.assertFalse(rows[1]["inputs"])

    def test_boss_and_scanner_are_gated(self):
        from recipe_graph.extensions.cyber_ware_port import cyber_sources
        from recipe_graph.graph.routes import build_routes, index_graph
        target = "cyber_ware_port:heart_upgrades_medkit"
        tags = {"block": {"minecraft:wither_summon_base_blocks": ["minecraft:soul_sand"]},
                "item": {"cyber_ware_port:cyberware": [target]}}
        rows = [{"type": "cyber_ware_port:assembly", "outputs": [target]}]
        cyber_sources(rows, [target], tags)
        recipes = rows[1:]
        self.assertEqual([s["count"] for s in recipes[0]["inputs"]], [3, 4])
        _, consumers = index_graph(recipes)
        roots = ["minecraft:soul_sand", "minecraft:paper", "cyber_ware_port:scanner"]
        def solve():
            return build_routes(recipes, consumers, roots, (), (), ())
        self.assertNotIn(target, solve())
        roots.append("cyber_ware_port:cyber_wither_skeleton_skull")
        self.assertIn("@blueprint/" + target, solve())
        roots.remove("minecraft:paper")
        self.assertNotIn("@blueprint/" + target, solve())

    def test_condenser_capacity_and_cost(self):
        products = {"ae2:condenser", "ae2:cell_component_16k"}
        self.assertIsNone(condenser(256000, products))
        products.add("ae2:cell_component_64k")
        slots = condenser(256000, products)["inputs"]
        self.assertEqual(slots[0]["count"], 256000)
        self.assertEqual(slots[2]["alts"], ["ae2:cell_component_64k"])
        self.assertTrue(all(s["machine"] for s in slots[1:]))
        self.assertIsNone(condenser(0, products))

    def test_blueprints_are_specific(self):
        row = {"type": "cyber_ware_port:engineering", "id": "a", "outputs": ["x:part"]}
        record = dict(row, json={"input": {"item": "x:a"}, "blueprint_chance": .15})
        other = {"type": "cyber_ware_port:assembly", "inputs": [], "outputs": ["x:b"]}
        blueprints([row, other], [record])
        self.assertEqual(row["outputChances"]["@blueprint/x:a"], .15)
        self.assertNotIn(other["inputs"][0]["alts"][0], row["outputs"])
        evidence = {"skeleton": {"nether": []}}
        inherit_dimensions(evidence, {"cyber": "skeleton"})
        self.assertIn("nether", evidence["cyber"])

    def test_probe_cannot_fall_back_to_snapshot(self):
        ref = json.loads(DATA.read_text("utf8"))
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            mods = {k: {"jar": v} for k, v in ref["jars"].items()}
            (p / "mods.json").write_text(json.dumps(mods), encoding="utf8")
            mobs = {}
            result = attach(p, {"meta": {"source": "runtime"}}, [], [], mobs)
            self.assertTrue(result["unavailable"])
            self.assertFalse(mobs)
            attach(p, {}, [], [], mobs)
            self.assertTrue(mobs)
            (p / "mods.json").write_text("{}")
            self.assertFalse(attach(p, {}, [], [], {})["drops"])

    def test_material_witness_needs_matching_template(self):
        ref = json.loads(DATA.read_text("utf8"))
        sample = next(x for x in ref["grids"] if x["recipe"])
        row = {"id": sample["recipe"], "outputs": [sample["result"]]}
        record = dict(row, type="modernfoundry:crafting_shaped_materials", json={"pattern": ["x"]})
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            (p / "mods.json").write_text(json.dumps({"modernfoundry": {"jar": ref["jars"]["modernfoundry"]}}))
            self.assertFalse(attach(p, {}, [row], [record], {})["crafts"])
            self.assertNotIn("testedGrid", row)


class ProfileTests(unittest.TestCase):
    def test_invalid_profile(self):
        cfg = json.loads(PROFILE_PATH.read_text("utf8"))
        self.assertIn(cfg["neoforge"], library(cfg).parts)
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "ci.json"
            p.write_text(json.dumps(dict(cfg, serverConfigs=["config/../other"])))
            with self.assertRaises(ValueError):
                load(p)

    def test_render_without_scenario_keeps_reports_on_gate_failure(self):
        cfg = dict(load(), scenario=None)
        with patch("ci.step", side_effect=[2, 0, 0]) as run:
            self.assertEqual(ci.render(cfg, Path("out")), 2)
        self.assertEqual([c.args[0] for c in run.call_args_list],
                         ["mobdrops", "quest_check", "visualize"])
        self.assertNotIn("--simulation", run.call_args_list[-1].args)
