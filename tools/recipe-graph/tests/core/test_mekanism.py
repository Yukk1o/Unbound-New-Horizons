import unittest
from copy import deepcopy

from recipe_graph.checks.inventory import batch_lookup
from recipe_graph.checks.yield_check import Unsupported, balances, yield_scan
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.graph.recipes import normalize_all


TAGS = {"item": {"x:glass": ["x:red_glass", "x:blue_glass"], "x:red": ["x:red_glass", "x:red_rock"]},
        "fluid": {"x:water": ["x:water"]}, "chemical": {"x:pigment": ["x:red"]}}


def recipe(kind, **raw):
    return {"id": "x:test", "type": "mekanism:" + kind, "json": raw}


def routes(row, *seeds):
    graph = normalize_all([row], TAGS)[0]
    return build_routes(graph, index_graph(graph)[1], seeds, (), (), ())


class MekanismTests(unittest.TestCase):
    def test_extract_requires_one_stack_matching_both_tags(self):
        row = recipe("pigment_extracting", input={"type": "neoforge:intersection", "count": 2,
                     "children": [{"tag": "x:glass"}, {"tag": "x:red"}]}, output={"id": "x:red", "amount": 16})
        before = deepcopy(row)
        self.assertEqual(balances(row, TAGS), ({("x:red_glass",): 2}, {"chem:x:red": 16}, False))
        self.assertNotIn("chem:x:red", routes(row, "x:red_rock", "x:blue_glass"))
        self.assertIn("chem:x:red", routes(row, "x:red_glass"))
        self.assertEqual(row, before)

    def test_paint_excludes_target_color_and_requires_pigment(self):
        row = recipe("painting", item_input={"type": "neoforge:difference", "base": {"tag": "x:glass"},
                     "subtracted": {"item": "x:red_glass"}}, chemical_input={"tag": "x:pigment", "amount": 32},
                     output={"id": "x:red_glass"}, per_tick_usage=False)
        self.assertEqual(balances(row, TAGS)[0], {("x:blue_glass",): 1, ("chem:x:red",): 32})
        self.assertNotIn("x:red_glass", routes(row, "x:blue_glass"))
        self.assertIn("x:red_glass", routes(row, "x:blue_glass", "chem:x:red"))
        self.assertEqual(normalize_all([row], TAGS)[0][0]["inputs"][0]["alts"], ["x:blue_glass"])

    def test_missing_or_disjoint_predicates_cannot_produce(self):
        for tag in ("x:missing", "x:glass"):
            row = recipe("pigment_extracting", input={"type": "neoforge:intersection",
                         "children": [{"tag": tag}, {"item": "x:red_rock"}]}, output={"id": "x:red", "amount": 2})
            self.assertNotIn("chem:x:red", routes(row, "x:red_rock", "x:red_glass"))
            self.assertTrue(normalize_all([row], TAGS)[3]["unresolvedInputs"])
            with self.assertRaisesRegex(Unsupported, "unresolved_predicate"):
                balances(row, TAGS)

    def test_combiner_counts_both_inputs_and_detects_ratio(self):
        row = recipe("combining", main_input={"item": "x:a"}, extra_input={"item": "x:b", "count": 2},
                     output={"id": "x:c", "count": 6})
        self.assertNotIn("x:c", routes(row, "x:a"))
        self.assertEqual(balances(row, TAGS)[0], {("x:a",): 1, ("x:b",): 2})
        other = {"id": "x:craft", "type": "minecraft:crafting_shapeless", "json": {
            "ingredients": ["x:a", "x:b", "x:b"], "result": {"id": "x:c", "count": 3}}}
        findings, _ = yield_scan([row, other], TAGS, {})
        self.assertEqual([(x["kind"], x["factor"]) for x in findings], [("ratio", 2)])

    def test_tick_consumption_is_not_a_fixed_batch(self):
        for typ in ("injecting", "purifying", "compressing", "nucleosynthesizing", "metallurgic_infusing"):
            row = recipe(typ, item_input={"item": "x:a"}, chemical_input={"chemical": "x:b", "amount": 5},
                         output={"id": "x:c"}, duration=30, per_tick_usage=True)
            self.assertEqual(yield_scan([row], TAGS, {})[1]["skipDetails"], {"x:test": "mekanism.per_tick_usage"})
            self.assertIsNone(batch_lookup([row], TAGS)("x:test"))
            self.assertIn("x:c", routes(row, "x:a", "chem:x:b"))
            del row["json"]["per_tick_usage"]
            with self.assertRaisesRegex(Unsupported, "unknown_usage"):
                balances(row, TAGS)
            row["json"]["per_tick_usage"] = False
            self.assertEqual(balances(row, TAGS)[0][("chem:x:b",)], 5)

    def test_reaction_uses_three_registries_and_both_products(self):
        row = recipe("reaction", item_input={"type": "neoforge:compound", "children": [
            {"item": "x:water"}, {"item": "x:ice"}]}, fluid_input={"tag": "x:water", "amount": 500},
            chemical_input={"chemical": "x:water", "amount": 100}, item_output={"id": "x:c", "count": 3},
            chemical_output={"id": "x:c", "amount": 10})
        inputs, outputs, _ = balances(row, TAGS)
        self.assertEqual(inputs, {("x:ice", "x:water"): 1, ("fluid:x:water",): 500, ("chem:x:water",): 100})
        self.assertEqual(outputs, {"x:c": 3, "chem:x:c": 10})
        self.assertNotIn("x:c", routes(row, "x:ice", "fluid:x:water"))
        del row["json"]["item_output"]
        self.assertEqual(balances(row, TAGS)[1], {"chem:x:c": 10})

    def test_chemical_outputs_and_unknown_inputs(self):
        gas = {"chemical": "x:a", "amount": 2}
        result = {"id": "x:b", "amount": 4}
        for typ in ("pigment_mixing", "chemical_infusing"):
            row = recipe(typ, left_input=gas, right_input=gas, output=result)
            self.assertEqual(balances(row, TAGS), ({("chem:x:a",): 4}, {"chem:x:b": 4}, False))
        row = recipe("washing", fluid_input={"fluid": "x:water", "amount": 5}, chemical_input=gas, output=result)
        self.assertEqual(balances(row, TAGS)[0], {("chem:x:a",): 2, ("fluid:x:water",): 5})
        row = recipe("dissolution", item_input="x:dust", chemical_input=gas, per_tick_usage=False, output=result)
        self.assertEqual(balances(row, TAGS)[1], {"chem:x:b": 4})
        row["json"]["extra_input"] = {"item": "x:other"}
        self.assertNotIn("chem:x:b", routes(row, "x:dust", "chem:x:a"))
        with self.assertRaisesRegex(Unsupported, "unknown_fields"):
            balances(row, TAGS)
