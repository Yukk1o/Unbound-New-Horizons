import unittest

from recipe_graph.checks.inventory import batch_lookup, simulate_inventory


def task(x, count=1):
    return {"item": x, "members": [x], "count": count}


class InventoryTests(unittest.TestCase):
    def setUp(self):
        self.path = {}
        self.recipes = {}

    def make(self, item, amount, *ingredients):
        slots = [{"alts": [x], "count": n} for x, n in ingredients]
        self.recipes[item] = {"inputs": slots, "outputs": [item], "outputCount": amount}
        self.path[item] = {"recipe": item, "inputs": [x for x, _ in ingredients]}

    def test_round_up_share_surplus_and_reserve_objectives(self):
        self.make("board", 4, ("log", 1))
        self.make("box", 1, ("board", 3))
        self.make("rod", 2, ("board", 1))
        tasks = [task("box"), task("rod", 2), task("log")]
        result = simulate_inventory(tasks, self.path, self.recipes, {"log": 1})
        self.assertEqual(result["shortage"], {"log": 1})
        self.assertEqual(result["batches"]["board"], 1)
        result = simulate_inventory([task("box", 2)], self.path, self.recipes, {"log": 2})
        self.assertEqual(result["remaining"], {"board": 2})
        self.assertEqual(result["status"], "covered")

    def test_equipment_once_and_external_supply(self):
        for item in ("a", "b"):
            self.make(item, 1, ("ore", 2), ("press", 1), ("hammer", 1))
            self.recipes[item]["inputs"][1]["machine"] = True
            self.recipes[item]["inputs"][2]["tool"] = True
        result = simulate_inventory([task("a", 5), task("b", 2)], self.path, self.recipes,
                                    {"hammer": 1, "press": 1})
        self.assertEqual(result["external"], {"ore": 14})
        self.assertEqual(result["retained"], {"hammer": 1, "press": 1})
        self.assertEqual(result["status"], "conditional")

    def test_mold_requires_first_copy_and_returns_it(self):
        self.make("plate", 1, ("mold", 1), ("ingot", 2))
        self.recipes["plate"]["outputs"].append("mold")
        def lookup(rid):
            return {("mold",): 1, ("ingot",): 2}, {"plate": 1, "mold": 1}
        result = simulate_inventory([task("plate", 4)], self.path, self.recipes, {"ingot": 8}, lookup)
        self.assertEqual(result["external"], {"mold": 1})
        self.assertEqual(result["remaining"], {"mold": 1})

    def test_serializer_and_unknown_recipe(self):
        self.make("slab", None, ("rock", 1))
        raw = {"ingredient": {"item": "rock"}, "count": 9, "result": {"id": "slab", "count": 2}}
        lookup = batch_lookup([{"id": "slab", "type": "minecraft:stonecutting", "json": raw}], {})
        result = simulate_inventory([task("slab", 5)], self.path, self.recipes, {"rock": 2}, lookup)
        self.assertEqual(result["shortage"], {"rock": 1})
        self.assertEqual(raw["count"], 9)
        self.assertEqual(simulate_inventory([task("slab")], self.path, self.recipes)["status"], "unknown")

    def test_probability_and_recursion_are_not_proof(self):
        self.make("a", 1, ("b", 1))
        self.make("b", 1, ("a", 1))
        self.assertEqual(simulate_inventory([task("a")], self.path, self.recipes)["status"], "unknown")
        self.recipes["a"]["outputChances"] = {"a": .5}
        self.assertEqual(simulate_inventory([task("a")], self.path, self.recipes, {"b": 1})["unknown"], ["a"])

    def test_mining_counts_resources_and_keeps_pickaxe(self):
        self.make("ore", None, ("pick", 1), ("@dim/home", 1))
        self.recipes["ore"]["type"] = "recipe_graph:mine"
        self.recipes["ore"]["inputs"][0]["tool"] = True
        result = simulate_inventory([task("ore", 20)], self.path, self.recipes, {"pick": 1})
        self.assertEqual(result["external"], {"ore": 20})
        self.assertEqual(result["retained"]["pick"], 1)
        self.assertFalse(result["batches"])

    def test_missing_item_count_and_tag_alternative(self):
        goals = [task("red", 5), {"item": "#logs", "members": ["oak", "birch"], "count": 3}]
        result = simulate_inventory(goals, {}, {}, {"oak": 1, "birch": 3})
        self.assertEqual(result["missing"], {"red": 5})
        self.assertEqual(result["remaining"], {"oak": 1})
        self.assertEqual(result["status"], "short")
