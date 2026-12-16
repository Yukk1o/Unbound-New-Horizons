from copy import deepcopy
import unittest

from recipe_graph.graph.mobdrops import trial_routes


class TrialTests(unittest.TestCase):
    def setUp(self):
        self.rows = [{"id": "factory", "type": "craft", "outputs": ["factory"],
                      "inputs": [{"raw": ["#item:mv"], "alts": ["chip"], "count": 2}]},
                     {"id": "chip", "type": "cut", "outputs": ["chip"],
                      "inputs": [{"raw": ["factory"], "alts": ["factory"]},
                                 {"raw": ["late"], "alts": ["late"], "machine": True}]}]
        self.spec = {"targets": ["chip"], "alternatives": [
            {"output": "factory", "type": "craft", "from": "#item:mv", "to": "#item:lv"},
            {"output": "chip", "type": "cut", "from": "late", "to": "early", "machine": True}]}
        self.tags = {"item": {"lv": ["board"]}}

    def run_trial(self):
        seeds = ["board", "early"]
        return trial_routes(self.spec, self.rows, dict.fromkeys(seeds), (seeds, (), (), ()), self.tags)

    def test_drop_one_at_a_time_without_changing_graph(self):
        original = deepcopy(self.rows)
        both, first, second = self.run_trial()["cases"]
        self.assertEqual(both["unlocked"], ["chip"])
        self.assertEqual(both["added"], 2)
        self.assertEqual(first["missing"], ["chip"])
        self.assertEqual(second["missing"], ["chip"])
        self.assertEqual(original, self.rows)

    def test_invalid_evidence_skips_trial(self):
        self.tags["item"]["lv"] = []
        self.assertIn("skipped", self.run_trial())
        self.tags["item"]["lv"] = ["board"]
        self.rows.append(self.rows[0])
        self.assertIn("skipped", self.run_trial())
