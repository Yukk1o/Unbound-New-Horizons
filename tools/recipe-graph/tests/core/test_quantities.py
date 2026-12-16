import copy
from fractions import Fraction
import unittest

from recipe_graph.graph.mobdrops import normalize_all
from recipe_graph.graph.quantities import effective
from recipe_graph.runtime.runtime_diff import compare, quantity_warnings
from recipe_graph.checks.yield_check import balances, Unsupported


def recipe(kind, **fields):
    return dict(id="x:test", type=kind, json=fields)


def snapshot(row):
    return dict(meta=dict(exportedAt="2026-12-16T09:00:00Z", format=2), recipes=[row], tags={})


class QuantityTests(unittest.TestCase):
    def test_shapeless_components_use_one_slot_per_entry(self):
        predicate = dict(type="neoforge:components", items="x:wire", components={"x:tier": "low"}, strict=True)
        row = recipe("minecraft:crafting_shapeless", ingredients=[dict(predicate, count=2), predicate],
                     result={"id": "x:casing"})
        live = recipe(row["type"], ingredients=[predicate, predicate], result={"id": "x:casing"})
        diff = compare(snapshot(row), snapshot(live))
        self.assertEqual(len(diff["changed"]), 1)
        self.assertTrue(diff["quantityWarnings"][0]["verified"])
        self.assertIn("已核对", diff["changed"][0]["reason"])
        self.assertEqual(effective(row), live["json"])
        self.assertEqual(row["json"]["ingredients"][0]["count"], 2)
        self.assertEqual(len(normalize_all([row], {})[0][0]["inputs"]), 2)
        self.assertEqual(effective(dict(row, type="x:custom")), row["json"])

    def test_stonecutter_uses_stack_and_keeps_raw_warning(self):
        row = recipe("minecraft:stonecutting", count=2, ingredient={"item": "x:a"}, result={"id": "x:b"})
        live = recipe(row["type"], ingredient={"item": "x:a"}, result={"id": "x:b", "count": 1})
        diff = compare(snapshot(row), snapshot(live))
        self.assertEqual(len(diff["changed"]), 1)
        self.assertTrue(diff["quantityWarnings"][0]["verified"])
        self.assertIsNone(quantity_warnings({row["id"]: row})[0]["verified"])
        self.assertEqual(balances(row, {})[1]["x:b"], 1)
        live["json"]["result"]["count"] = 3
        mismatch = compare(snapshot(row), snapshot(live))
        self.assertFalse(mismatch["quantityWarnings"][0]["verified"])
        self.assertNotIn("已核对", mismatch["changed"][0]["reason"])
        self.assertEqual(balances(live, {})[1]["x:b"], 3)

    def test_crusher_chance_and_sized_predicate(self):
        row = recipe("immersiveengineering:crusher", input={"item": "x:onion"}, result={"item": "x:dye"},
                     secondaries=[{"chance": .2, "output": {"item": "x:dye", "count": 3}},
                                  {"chance": 1, "output": {"item": "x:green", "count": 2}},
                                  {"chance": 1, "output": {"basePredicate": {"item": "x:blue"}, "count": 4}}])
        original = copy.deepcopy(row)
        _, out, uncertain = balances(row, {})
        self.assertEqual(out, {"x:dye": Fraction(6, 5), "x:green": 1, "x:blue": 4})
        self.assertTrue(uncertain)
        self.assertEqual(row, original)
        self.assertEqual(len(quantity_warnings({row["id"]: row})), 2)
        self.assertIs(effective(dict(row, layer="runtime")), row["json"])

    def test_infusion_separates_material_and_chemical(self):
        row = recipe("mekanism:metallurgic_infusing", item_input={"tag": "c:dust", "amount": 4},
                     chemical_input={"chemical": "x:lead", "amount": 10}, per_tick_usage=False,
                     output={"id": "x:b"})
        tags = {"item": {"c:dust": ["x:a"]}}
        self.assertEqual(balances(row, tags)[0], {("x:a",): 1, ("chem:x:lead",): 10})
        slots = normalize_all([row], tags)[0][0]["inputs"]
        self.assertEqual({s["alts"][0]: s["count"] for s in slots}, {"x:a": 1, "chem:x:lead": 10})
        row["json"]["item_input"]["count"] = 2
        self.assertEqual(balances(row, tags)[0][("x:a",)], 2)
        row["json"]["per_tick_usage"] = True
        with self.assertRaises(Unsupported):
            balances(row, tags)
