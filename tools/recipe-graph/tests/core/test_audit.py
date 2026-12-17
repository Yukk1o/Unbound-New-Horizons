"""Regression cases for task progression, yield checks and exception scope."""
import unittest

from recipe_graph.checks.progression import classify, scan_progression, assess_paths, needs_table
from recipe_graph.checks.yield_check import yield_scan


def rec(name, kind="mekanism:crushing", **raw):
    return {"id": name, "type": kind, "json": raw}


def edge(name, a, b, consumed=1, made=1):
    return rec(name, input={"item": a, "count": consumed}, output={"id": b, "count": made})


class AuditTests(unittest.TestCase):
    def test_yield_ties_use_aliases_without_renaming_original_recipes(self):
        rows = [edge('a', 'x', 'y'), edge('b', 'x', 'y'), edge('better', 'x', 'y', 1, 3)]
        result, _ = yield_scan(rows, {}, {}, aliases={'a': 'z'})
        self.assertEqual(result[0]['recipes'], ['better', 'b'])
        result, _ = yield_scan(rows[::-1], {}, {}, aliases={'a': 'z'})
        self.assertEqual(result[0]['recipes'], ['better', 'b'])

    def test_shaped_and_inverse(self):
        pack = rec("pack", "minecraft:crafting_shaped", pattern=["xxx"]*3,
                   key={"x": {"item": "nugget"}}, result={"id": "ingot"})
        self.assertFalse(yield_scan([pack, edge("unpack", "ingot", "nugget", 1, 9)], {}, {})[0])
        rows, _ = yield_scan([pack, edge("unpack", "ingot", "nugget", 1, 10)], {}, {})
        self.assertEqual(len(rows), 1)
        self.assertAlmostEqual(rows[0]["factor"], 10/9)

    def test_same_basket_and_probability(self):
        sag = rec("sag", "enderio:sag_milling", input={"tag": "ores"},
                  outputs=[{"item": {"id": "dust", "count": 1}},
                           {"item": {"id": "dust", "count": 2}, "chance": 0.5}])
        rows, _ = yield_scan([sag, edge("grind", "ore", "dust", 2, 2)],
                            {"item": {"ores": ["ore"]}}, {})
        self.assertEqual(rows[0]["rates"], ["2", "1"])
        self.assertTrue(rows[0]["uncertain"])
        self.assertEqual(rows[0]["recipes"], ["sag", "grind"])

    def test_extra_consumable_is_not_free(self):
        craft = rec("craft", "minecraft:crafting_shapeless",
                    ingredients=["a", "z"], result={"id": "b", "count": 10})
        rows, _ = yield_scan([craft, edge("forward", "a", "b"), edge("back", "b", "a")], {}, {})
        self.assertFalse(rows)

    def test_self_gain_and_threshold(self):
        rows, _ = yield_scan([edge("dup", "a", "a", 1, 2), edge("base", "x", "y"),
                              edge("better", "x", "y", 2, 3)], {}, {"minMultiplier": 1.5})
        self.assertEqual({r["kind"] for r in rows}, {"cycle", "ratio"})

    def test_whitelist_is_scoped(self):
        rows = [{"kind": k, "item": "test:x", "recipes": ["test:abc"]} for k in ("bypass", "cycle")]
        pending, ignored = classify(rows, [{"kind": "cycle", "recipe": "test:*", "reason": "intentional"}])
        self.assertEqual([r["kind"] for r in pending], ["bypass"])
        self.assertEqual(ignored[0]["rule"]["reason"], "intentional")
        self.assertEqual(len(classify(rows, [{"id": pending[0]["id"]}])[1]), 1)
        with self.assertRaises(ValueError):
            classify(rows, [{"reason": "oops"}])

    def test_ancestor_path_and_no_bootstrap(self):
        book = {k: {"tasks": [{"members": [k], "item": k}], "parents": ps}
                for k, ps in [("ore", []), ("gate", ["ore"]), ("goal", ["gate"])]}
        graph = {"recipes": {k: {"id": k, "type": "mod:machine", "inputs": [{"alts": [x]}],
                                 "outputs": [y]} for k,x,y in [
            ("melt","ore","liquid"), ("cast","liquid","goal"), ("normal","gate","goal"),
            ("pack","goal","block"), ("unpack","block","goal")]}}
        hits, _ = scan_progression(graph, book, {})
        self.assertEqual([h["recipes"] for h in hits], [["cast", "melt"]])
        self.assertEqual(hits[0]["unproven"], ["ore"])
        locked, _ = scan_progression(graph, book, {"machinesByType": {"mod:machine": ["gate"]}})
        self.assertFalse(locked)


class ProgressionEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.book = {k: {"tasks": [{"item": k, "members": [k]}], "parents": ps}
                     for k, ps in [("pick", []), ("gate", ["pick"]), ("goal", ["gate"])]}
        self.graph = {"recipes": {}}
        self.cfg = {"sources": ["wood"], "sourcesAfter": {"pick": ["a_ore"]}}
        self.craft("tool", "wood", "pick")
        self.craft("shortcut", "a_ore", "goal")

    def craft(self, rid, resource, item):
        self.graph["recipes"][rid] = {"id": rid, "type": "minecraft:crafting_shaped",
                                      "inputs": [{"alts": [resource]}], "outputs": [item]}

    def scan(self):
        rows, _ = scan_progression(self.graph, self.book, self.cfg)
        assess_paths(rows, self.book)
        return rows

    def test_recipe_size_and_workbench(self):
        for pattern, required in [(["xx", "xx"], False), (["xxx"], True), (["x"] * 3, True)]:
            self.assertEqual(needs_table(rec("r", "minecraft:crafting_shaped", pattern=pattern)), required)
        for n in (4, 5):
            self.assertEqual(needs_table(rec("r", "minecraft:crafting_shapeless", ingredients=["x"]*n)), n > 4)
        self.cfg["tableRecipes"] = {"shortcut"}
        self.assertFalse(self.scan())
        self.craft("workbench", "a_ore", "minecraft:crafting_table")
        self.assertEqual(self.scan()[0]["recipes"], ["shortcut", "workbench", "tool"])

    def test_quest_order_alone_is_not_evidence(self):
        self.assertIn("常规路线未使用该前置", self.scan()[0]["reviewReasons"])
        self.craft("normal", "gate", "goal")
        row, = self.scan()
        self.assertFalse(row["reviewReasons"])
        self.assertEqual(row["sourceTools"], {"a_ore": "pick"})
        self.book["gate"]["parents"] = []
        self.assertFalse(self.scan()[0]["reviewReasons"])

    def test_partial_quest_and_unknown_machine(self):
        self.craft("normal", "gate", "goal")
        self.book["goal"]["tasks"].append({"item": "part", "members": ["part"]})
        self.assertIn("未覆盖全部任务要求", self.scan()[0]["reviewReasons"])
        self.craft("part1", "gate", "part")
        self.craft("part2", "a_ore", "part")
        self.graph["recipes"]["part2"]["type"] = "mod:unknown"
        self.assertTrue(all(r["reviewReasons"] for r in self.scan()))
        self.cfg["machinesByType"] = {"mod:unknown": ["pick"]}
        self.assertFalse(any(r["reviewReasons"] for r in self.scan()))

    def test_objective_evidence_and_quantity_are_separate(self):
        self.craft("normal", "gate", "goal")
        self.book["goal"]["tasks"].append({"item": "#parts", "members": ["part", "other"],
                                           "components": {"ftbfiltersystem:filter": "item_tag(parts)"}})
        self.craft("alternate", "wood", "part")
        def goal():
            return next(row for row in self.scan() if row["item"] == "goal")
        self.assertFalse(goal()["reviewReasons"])
        self.book["goal"]["tasks"][0]["count"] = 5
        self.assertEqual(goal()["questCoverage"]["quantities"], {"goal": 5})
        self.assertIn("任务数量未验证", goal()["reviewReasons"])
        self.graph["recipes"]["alternate"]["type"] = "mod:unknown"
        self.assertEqual(goal()["questCoverage"]["uncertain"], ["#parts"])
        self.assertEqual(goal()["questCoverage"]["missing"], [])

    def test_dimension_requires_quest_and_config_items(self):
        self.cfg = {"sources": ["wood"], "dimensions": {
            "moon": {"requires": ["rocket"], "mobs": ["alien"]}}}
        self.graph["mobSources"] = {"a_ore": ["alien"]}
        self.book["arrival"] = {"tasks": [{"type": "dimension", "value": "moon"}],
                                "parents": ["launch"]}
        self.book["launch"] = {"tasks": [{"members": ["pad"], "item": "pad"}], "parents": []}
        self.assertFalse(self.scan())
        self.craft("build", "wood", "rocket")
        self.assertFalse(self.scan())
        self.craft("pad", "wood", "pad")
        row, = self.scan()
        self.assertEqual(row["path"]["a_ore"]["dimension"], "moon")
        self.assertEqual(row["path"]["@dim/moon"]["inputs"], ["rocket", "pad"])
        self.assertIn("生物生成与掉落条件待核对", row["reviewReasons"])
        self.book["goal"]["parents"] = ["arrival"]
        self.assertFalse(self.scan())
        self.cfg["dimensions"]["home"] = {"start": True, "mobs": ["alien"]}
        self.assertEqual(self.scan()[0]["path"]["a_ore"]["dimension"], "home")

    def test_no_dimension_bootstrap_or_unknown_spawn(self):
        self.cfg = {"sources": ["wood"], "dimensions": {
            "end": {"requires": ["key"], "mobs": ["dragon"]}}}
        self.graph["mobSources"] = {"a_ore": ["dragon", "unknown"]}
        self.craft("key", "a_ore", "key")
        self.assertFalse(self.scan())

    def test_alternate_ingredient_is_not_a_second_recipe(self):
        self.cfg = {"sources": ["wood"]}
        self.graph["recipes"]["shortcut"]["inputs"][0]["alts"] = ["gate", "wood"]
        self.assertIn("常规路线未使用该前置", self.scan()[0]["reviewReasons"])

    def test_ancestor_must_have_real_inputs(self):
        self.cfg = {"sources": ["wood"]}
        self.craft("shortcut", "pick", "goal")
        self.craft("normal", "gate", "goal")
        self.assertEqual(self.scan()[0]["path"]["pick"]["inputs"], ["wood"])
        self.cfg["sources"] = []
        self.assertEqual(self.scan()[0]["unproven"], ["pick"])

    def test_blocked_log_tag_cannot_supply_derived_items(self):
        self.book["gate"]["tasks"] = [{"item": "#logs", "members": ["oak", "birch"]}]
        self.cfg = {"sources": ["oak", "birch"]}
        self.craft("planks", "oak", "plank")
        self.craft("sticks", "plank", "stick")
        self.craft("axe", "stick", "goal")
        self.assertFalse(self.scan())


if __name__ == "__main__":
    unittest.main()
