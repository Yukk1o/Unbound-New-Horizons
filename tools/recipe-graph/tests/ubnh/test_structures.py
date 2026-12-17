import unittest

from recipe_graph.extensions import immersiveengineering, mmcr
from recipe_graph.graph.structures import attach, catalog
from recipe_graph.checks.progression import reachable
from recipe_graph.graph.routes import index_graph

PROVIDERS = {"immersiveengineering": immersiveengineering, "mmcr": mmcr}


class StructureTests(unittest.TestCase):
    def test_ie_override_and_block_counts(self):
        book = catalog(PROVIDERS)
        oven = book["immersiveengineering:coke_oven"]
        self.assertEqual(oven["parts"], {"immersiveengineering:cokebrick": 27})
        self.assertEqual(oven["size"], [3, 3, 3])
        self.assertTrue(book["immersiveengineering:assembler"]["disabled"])

    def test_mmcr_ports_replace_casings(self):
        book = catalog(PROVIDERS)
        miner = book["unboundmm:void_miner"]
        self.assertEqual(miner["parts"]["kubejs:void_miner_casing"], 5)
        self.assertEqual(miner["ports"]["energy_input_hatch"], [1, 2])
        self.assertEqual(sum(miner["parts"].values()), 11)
        self.assertEqual(sum(book["unboundmm:assembly_foundry"]["parts"].values()), 90)

    def test_coke_requires_formation(self):
        recipes = [{"id": "test", "inputs": [{"alts": ["coal"]}],
                    "type": "immersiveengineering:coke_oven", "outputs": ["coke"]}]
        attach(recipes, [], PROVIDERS)
        _, consumers = index_graph(recipes)
        roots = {"coal", "immersiveengineering:cokebrick"}
        self.assertNotIn("coke", reachable(roots, set(), consumers))
        roots.add("immersiveengineering:hammer")
        self.assertIn("coke", reachable(roots, set(), consumers))
        self.assertNotIn("coke", reachable(roots, {"immersiveengineering:cokebrick"}, consumers))

    def test_controller_alone_does_not_work(self):
        recipes = [{"id": "test", "inputs": [], "type": "mmcr:machine_recipe", "outputs": ["ore"]}]
        attach(recipes, [{"id": "test", "type": "mmcr:machine_recipe",
                          "json": {"recipe_pool": "unboundmm:void_miner"}}], PROVIDERS)
        _, consumers = index_graph(recipes)
        roots = {"mmcr:void_miner_controller"}
        self.assertNotIn("ore", reachable(roots, set(), consumers))
        self.assertEqual(recipes[0]["inputs"][0]["alts"], ["@built/unboundmm:void_miner"])
