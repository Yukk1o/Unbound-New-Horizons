import copy
import unittest

from recipe_graph.graph.impact import impact
from recipe_graph.reporting.diagnose import Report


class ImpactTests(unittest.TestCase):
    def setUp(self):
        self.data = {
            "recipes": {
                "a": ["craft", [[["input"], ["input"], 1, None, False, False]], ["part"], {}, {}, 1],
                "b": ["craft", [[["part"], ["part"], 1, None, False, False],
                                [["tool"], ["tool"], 1, None, True, False]], ["goal"], {}, {}, 1],
                "c": ["craft", [[["goal"], ["goal"], 1, None, False, False]], ["part"], {}, {}, 1],
                "d": ["craft", [], ["goal"], {}, {}, 1],
            },
            "views": {"graph": {"input": None, "part": "a", "tool": None, "goal": "b"}},
            "health": {"targets": {"goal": True}},
            "questReport": {"book": {"quests": {"q": {"tasks": [
                {"item": "goal"}, {"item": "#options", "members": ["goal", "input"]}]}}}},
            "diagnostics": {"solver": {"roots": [["input", "tool"], [], [], []], "gates": {}, "inactive": ["d"]},
                            "phases": dict.fromkeys(["input", "tool", "part", "goal"], 0)},
        }
        self.report = Report(self.data)

    def test_cycle_no_new_free_root_or_mutation(self):
        original = copy.deepcopy(self.data)
        result = impact(self.report, [{"op": "disable", "recipe": "a"}])
        self.assertEqual(result["lost"]["rows"], ["goal", "part"])
        self.assertEqual(result["questItemChanges"]["total"], 1)
        self.assertEqual(self.data, original)

    def test_add_replace_and_alternative(self):
        edits = [{"op": "replace", "recipe": "a", "from": "input", "to": "goal"}]
        self.assertFalse(impact(self.report, edits)["targets"]["goal"]["after"])
        edits.append({"op": "add", "inputs": ["input"], "output": "part"})
        self.assertEqual(impact(self.report, edits)["lost"]["total"], 0)
        edits[0]["op"] = "alternative"
        self.assertEqual(impact(self.report, edits[:1])["lost"]["total"], 0)

    def test_fail_closed(self):
        for changes in [[], [{"op": "disable", "recipe": "d"}],
                        [{"op": "disable", "type": "craft", "output": "part"}],
                        [{"op": "add", "output": "part", "inputs": []}],
                        [{"op": "replace", "recipe": "a", "from": "input", "to": "absent"}]]:
            with self.assertRaises(ValueError):
                impact(self.report, changes)
        self.report.info["solver"]["roots"][0].remove("tool")
        with self.assertRaisesRegex(ValueError, "复算"):
            impact(self.report, [{"op": "disable", "recipe": "a"}])
