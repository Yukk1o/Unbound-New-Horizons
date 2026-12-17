import unittest
from recipe_graph.graph.machines import attach_machines, check_access, needs_table
from recipe_graph.graph.routes import index_graph
from recipe_graph.graph.recipes import normalize_all
from recipe_graph.checks.progression import reachable


class MachineTests(unittest.TestCase):
    def test_no_bootstrap_and_factory_alternative(self):
        recipes = [{"id": "mill", "type": "milling", "inputs": [{"alts": ["ore"]}], "outputs": ["dust"]},
                   {"id": "assemble", "type": "craft", "inputs": [{"alts": ["dust"]}], "outputs": ["mill"]}]
        report = attach_machines(recipes, [], {"machinesByType": {"milling": [["mill", "factory"]]}})
        producers, consumers = index_graph(recipes)
        self.assertEqual(report["withoutRecipe"], ["factory"])
        routes = reachable({"ore"}, set(), consumers)
        self.assertNotIn("dust", routes)
        cycle = check_access(recipes, producers, routes)["possibleCycles"]["mill"]
        self.assertEqual([step["output"] for step in cycle], ["dust", "mill"])
        routes = reachable({"ore", "factory"}, set(), consumers)
        self.assertIn("mill", routes)
        self.assertFalse(check_access(recipes, producers, routes)["possibleCycles"])

    def test_station_sizes(self):
        for pattern, needed in [(["XX", "XX"], False), (["X X", " X "], True)]:
            self.assertEqual(needs_table({"type": "enderio_evolution:machine_upgrade",
                                          "json": {"pattern": pattern}}), needed)
        for pattern, needed in [(["XX ", "XX "], False), (["XXX"], True), (["X","X","X"], True)]:
            self.assertEqual(needs_table({"type": "mekanism:mek_data", "json": {"pattern": pattern}}), needed)
        self.assertTrue(needs_table({"type": "excessive_utilities:keep_paintbrush",
                                    "json": {"pattern": {"pattern": ["XXX"]}}}))

    def test_table_must_be_built_before_packing(self):
        records = [
            {"id": "planks", "type": "minecraft:crafting_shapeless",
             "json": {"ingredients": [{"item": "log"}], "result": {"id": "wood"}}},
            {"id": "bench", "type": "minecraft:crafting_shaped",
             "json": {"pattern": ["xx", "xx"], "key": {"x": {"item": "wood"}},
                      "result": {"id": "minecraft:crafting_table"}}},
            {"id": "pack", "type": "minecraft:crafting_shaped",
             "json": {"pattern": ["xxx"] * 3, "key": {"x": {"item": "nugget"}},
                      "result": {"id": "ingot"}}}]
        recipes, *_ = normalize_all(records, {})
        attach_machines(recipes, records)
        _, consumers = index_graph(recipes)
        self.assertNotIn("ingot", reachable({"nugget"}, set(), consumers))
        routes = reachable({"log", "nugget"}, set(), consumers)
        self.assertEqual(routes["ingot"][2], ["nugget", "minecraft:crafting_table"])
        self.assertEqual(routes["minecraft:crafting_table"][2], ["wood"])

    def test_mirror_and_unknown(self):
        r = [{"id": key, "type": "mmcr:machine_recipe", "inputs": [], "outputs": ["x"]} for key in ("a","b")]
        report = attach_machines(r, [{"id": "a", "type": "mmcr:machine_recipe", "json": {"recipe_pool":"old"}}],
                                 {"disabledPools": ["old"]})
        self.assertEqual(report["disabledRecipes"], {"a":"old"})
        self.assertEqual(r[0]["machineState"], "unknown")

    def test_fluid_output(self):
        for typ in ("immersiveengineering:fermenter", "immersiveengineering:squeezer"):
            raw = {"fluid":{"amount": 80, "id": "mod:oil"}, "input":{"item":"mod:seed"}}
            recipes, *_ = normalize_all([{"id":"example", "type":typ, "json":raw}], {})
            self.assertEqual(recipes[0]["outputs"], ["fluid:mod:oil"])
            self.assertEqual(recipes[0]["fluidOutputs"], {"fluid:mod:oil":80})
            self.assertEqual(len(recipes[0]["inputs"]), 1)
