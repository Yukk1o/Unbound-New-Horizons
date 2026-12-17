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

    def test_cycle_changes_and_retained_machine_slot(self):
        disabled = self.report.recipes.pop('d')
        self.data['health']['cycleProbes'] = ['goal']
        change = {'op': 'replace', 'recipe': 'b', 'from': 'tool', 'to': 'goal'}
        result = impact(self.report, [change])
        self.assertEqual(result['dependencyCycles']['created'], 1)
        self.assertEqual(result['dependencyCycles']['entered']['rows'], ['goal'])
        self.assertEqual(result['applied'][0]['missingSlots'], [dict(slot=2, raw=['goal'], count=1, unit=None, machine=True)])
        self.assertEqual(result['targets']['goal']['producers']['rows'][0]['missingSlots'], result['applied'][0]['missingSlots'])
        self.assertTrue(result['dependencyCycles']['probes']['rows'][0]['after'])
        self.report.recipes['d'] = disabled
        self.data['health']['blockedRecipes'] = {'d': 'unknown recipe'}
        self.assertEqual(impact(self.report, [change])['dependencyCycles']['created'], 0)

    def test_removing_a_loop_does_not_supply_a_missing_input(self):
        del self.data['recipes']['d']
        self.data['recipes']['b'][1][1][0:2] = [['goal'], ['goal']]
        self.data['recipes']['c'][1].append([['missing'], ['missing'], 20, 'mB', False, False])
        del self.report.routes['goal']
        result = impact(Report(self.data), [{'op': 'replace', 'recipe': 'b', 'from': 'goal', 'to': 'missing'}])
        self.assertEqual(result['dependencyCycles']['cleared'], 1)
        self.assertFalse(result['targets']['goal']['after'])
        self.assertEqual(result['gained']['total'], 0)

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
