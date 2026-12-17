import unittest
from copy import deepcopy
from fractions import Fraction

from recipe_graph.checks.inventory import batch_lookup, simulate_inventory
from recipe_graph.checks.yield_check import balances, Unsupported, yield_scan
from recipe_graph.extensions.mbd2 import SERIALIZER, conflict_process
from recipe_graph.graph.mobdrops import normalize_all
from recipe_graph.reporting.diagnose import Report


TAGS = {"chemical": {"c:oxygen": ["x:oxygen"]}}


def recipe():
    return {"id": "press", "type": "pack:press", "json": {
        "type": "pack:press", "duration": 20, "priority": 0,
        "inputs": {"item": [{"content": {"item": "x:die"}, "chance": 0.0}],
                   "fluid": [{"content": {"fluid": "x:oil", "amount": 3}, "perTick": True}],
                   "mek_chemical": [{"content": {"tag": "c:oxygen", "amount": 7}}],
                   "forge_energy": [{"content": 100, "perTick": True}]},
        "outputs": {"item": [{"content": {"item": "x:plate", "count": 2}}]}}}


class MBD2Tests(unittest.TestCase):
    def test_first_machine_cases_include_one_chemical_tank_and_prefer_own_template(self):
        from recipe_graph.extensions.mbd2 import first_machine_cases
        row = recipe()
        row["json"]["inputs"].pop("fluid")
        row["json"]["inputs"]["item"][0].pop("chance")
        second = deepcopy(row)
        second["id"] = "other"
        second["type"] = second["json"]["type"] = "pack:other"
        second["json"]["inputs"]["forge_energy"][0]["content"] = 20
        rules = dict(firstMachineProbes={"x:plate": ["pack:press", "pack:other"]},
                     machinesByType={"pack:press": ["x:block"], "pack:other": ["x:other"]})
        for rows in ([row, second], [second, row]):
            cases = first_machine_cases(rows, TAGS, rules)
            self.assertEqual({(c["block"], c["template"], c["energy"]) for c in cases},
                             {("x:block", "press", 100), ("x:other", "other", 20)})
            self.assertTrue(all("chem:x:oxygen" in c["materials"] for c in cases))
        row["json"]["inputs"]["mek_chemical"].append({"content": {"chemical": "x:second", "amount": 2}})
        self.assertEqual(first_machine_cases([row], TAGS, rules), [])

    def test_first_machine_cases_include_alternatives_and_control(self):
        from recipe_graph.extensions.mbd2 import first_machine_cases
        row = recipe()
        row['json']['inputs'] = {'item': [{'content': {'tag': 'a:chips', 'count': 2}}],
                                 'fluid': [{'content': {'fluid': 'a:solder', 'amount': 20}}]}
        rules = dict(firstMachineProbes={'x:plate': ['pack:press', 'pack:other']},
                     machinesByType={'pack:press': ['a:block'], 'pack:other': ['a:control']})
        tags = {'item': {'a:chips': ['a:c1', 'a:c2']}}
        cases = first_machine_cases([row, row], tags, rules)
        self.assertEqual(len(cases), 4)
        self.assertEqual({c['block'] for c in cases}, {'a:block', 'a:control'})
        self.assertEqual(cases[0]['amounts'], [2, 20])
        self.assertIn('fluid:a:solder', cases[0]['materials'])
        self.assertEqual(first_machine_cases([row], {}, rules), [])
        row['json']['inputs']['fluid'][0]['perTick'] = True
        self.assertEqual(first_machine_cases([row], tags, rules), [])

    def test_serializer_and_machine_share_material_batches(self):
        row = recipe()
        for typ in ("pack:press", SERIALIZER):
            row["type"] = typ
            before = deepcopy(row)
            self.assertEqual(balances(row, TAGS),
                             ({("fluid:x:oil",): 60, ("chem:x:oxygen",): 7}, {"x:plate": 2}, False))
            graph = normalize_all([row], TAGS)[0][0]
            self.assertEqual(graph["type"], "pack:press")
            self.assertTrue(graph["inputs"][0]["tool"])
            self.assertEqual(graph["inputs"][1]["count"], 60)
            self.assertEqual(row, before)
            with self.assertRaises(ValueError):
                conflict_process(typ, row["json"], TAGS)

    def test_inventory_reserves_die_once_and_pays_for_two_batches(self):
        row = recipe()
        graph = normalize_all([row], TAGS)[0][0]
        stock = {"x:die": 1, "fluid:x:oil": 120, "chem:x:oxygen": 14}
        path = {"x:plate": {"recipe": "press", "inputs": list(stock)}}
        inventory = simulate_inventory([{"members": ["x:plate"], "count": 4}], path, {"press": graph},
                                       stock=stock, lookup=batch_lookup([row], TAGS))
        self.assertEqual(inventory["status"], "covered")
        self.assertEqual(inventory["retained"], {"x:die": 1})
        self.assertEqual(inventory["batches"], {"press": 2})
        self.assertFalse(inventory["remaining"])

    def test_fractional_duration_only_matters_for_tick_materials(self):
        row = recipe()
        raw = row["json"]
        raw["duration"] = 17.75
        with self.assertRaisesRegex(Unsupported, "invalid_tick_duration"):
            balances(row, TAGS)
        raw["inputs"]["fluid"][0].pop("perTick")
        self.assertEqual(balances(row, TAGS)[0][("fluid:x:oil",)], 3)
        self.assertEqual(conflict_process(row["type"], raw, TAGS).domain, "mbd2:pack:press")

    def test_probability_and_generation(self):
        row = recipe()
        row["json"]["outputs"] = {
            "forge_energy": [{"content": 123, "perTick": True}],
            "mek_chemical": [{"content": {"chemical": "x:gas", "amount": 3}, "perTick": True}],
            "item": [{"content": {"item": "x:dust"}, "chance": 0.05}]}
        _, outputs, uncertain = balances(row, TAGS)
        self.assertEqual(outputs, {"chem:x:gas": 60, "x:dust": Fraction(1, 20)})
        self.assertTrue(uncertain)
        self.assertEqual(normalize_all([row], TAGS)[0][0]["outputChances"], {"x:dust": 0.05})
        self.assertIsNone(batch_lookup([row], TAGS)("press"))

    def test_disabled_extension_mismatch_and_unsupported_fields(self):
        row = recipe()
        with self.assertRaises(Unsupported):
            balances(row, TAGS, enabled=[])
        with self.assertRaisesRegex(Unsupported, "unresolved_tag"):
            balances(row, {})
        with self.assertRaisesRegex(Unsupported, "machine_type"):
            balances(dict(row, type="pack:other"), TAGS)
        row["json"]["inputs"]["fluid"][0]["chance"] = 0.5
        with self.assertRaisesRegex(Unsupported, "probabilistic_input"):
            balances(row, TAGS)
        row = recipe()
        row["json"]["outputs"]["item"][0]["content"]["components"] = {"x:kind": 2}
        with self.assertRaisesRegex(Unsupported, "components"):
            balances(row, TAGS)

    def test_ai_explains_skips_even_without_a_graph_node(self):
        row = recipe()
        del row["json"]["outputs"]
        alerts, coverage = yield_scan([row], TAGS, {})
        self.assertFalse(alerts)
        data = {"views": {"graph": {}}, "recipes": {}, "questReport": {"audit": {"coverage": coverage}}}
        report = Report(data)
        reason = "mbd2.no_material_output"
        summary = report.query("summary", None)["yieldCoverage"]
        self.assertEqual(summary["skipReasons"], {reason: 1})
        self.assertEqual(summary["classifiedSkips"]["rows"], [{"recipe": "press", "reason": reason}])
        self.assertEqual(report.query("recipe", "press")["yieldSkipReason"], reason)
        data["recipes"]["press"] = ["pack:press", [], [], {}, {}, None]
        self.assertEqual(Report(data).recipe("press")["yieldSkipReason"], reason)
