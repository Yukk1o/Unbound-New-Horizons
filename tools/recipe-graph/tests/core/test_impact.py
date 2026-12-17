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
        self.assertEqual(result['blockerTrace']['roots']['rows'], ['part'])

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

    def test_trace_cycle_and_disabled_evidence(self):
        del self.data['recipes']['d']
        changes = [{'op': 'disable', 'recipe': 'a'}]
        trace = impact(Report(self.data), changes, focus='goal')['blockerTrace']
        self.assertEqual(trace['counts'], {'mandatory_cycle': 2})
        goal, part = trace['nodes']['rows']
        self.assertEqual(goal['cycleAnchor'], part['cycleAnchor'])
        self.assertEqual(part['parent']['recipe'], 'b')
        self.assertEqual(part['inactive'][0]['status'], 'disabled')
        self.assertEqual(trace['frontier']['total'], 0)
        self.assertEqual(impact(self.report, changes, focus='tool')['blockerTrace']['nodes']['total'], 0)
        with self.assertRaisesRegex(ValueError, '未知目标'):
            impact(self.report, changes, focus='bogus')

    def test_trace_explores_all_options_before_pagination(self):
        self.data['recipes']['e'] = ['craft', [[['y', 'x'], ['#tag'], 20, 'mB', False, False],
                                               [['input', 'other'], ['#available'], 1, None, False, False]], ['goal']]
        self.data['health']['blockedRecipes'] = {'d': 'unverified'}
        self.data['health']['evidence'] = {'removedMachines': {'x': {'removed': [{'file': 'test.js'}]}}}
        changes = [{'op': 'disable', 'recipe': 'a'}]
        trace = impact(Report(self.data, limit=1), changes, focus='goal')['blockerTrace']
        self.assertEqual(trace['nodes']['rows'][0]['producerCount'], 2)
        self.assertEqual(trace['nodes']['rows'][0]['inactive'][0]['reason'], 'unverified')
        self.assertEqual(trace['nodes']['total'], 4)
        self.assertEqual(trace['frontier']['total'], 2)
        self.assertEqual(trace['frontier']['rows'][0]['removed'], [{'file': 'test.js'}])
        page = impact(Report(self.data, limit=1, offset=1), changes, focus='goal')['blockerTrace']
        self.assertEqual(page['frontier']['rows'][0]['path'], ['goal', 'y'])
        self.assertEqual(page['counts'], trace['counts'])
        self.assertNotIn('mandatory_cycle', trace['counts'])

    def test_trace_dimension_and_empty_slot(self):
        self.data['diagnostics']['solver']['roots'][3] = ['drop']
        self.data['diagnostics']['solver']['gates'] = {'drop': ['@dim/moon']}
        self.data['recipes']['e'] = ['craft', [[['drop'], ['drop'], 1, None, False, False],
                                               [[], ['#empty'], 1, None, False, True]], ['goal']]
        self.data['health']['inputGaps'] = {'e': {'2': {'reason': 'unknown_tag'}}}
        trace = impact(Report(self.data), [{'op': 'disable', 'recipe': 'b'}], focus='goal')['blockerTrace']
        self.assertEqual(trace['counts']['dimension_gate'], 1)
        self.assertEqual(trace['nodes']['rows'][0]['producers'][0]['missingSlots'][1]['role'], 'tool')
        gap, dim = trace['frontier']['rows']
        self.assertEqual(gap['inputGap']['reason'], 'unknown_tag')
        self.assertEqual(dim['path'], ['goal', 'drop', '@dim/moon'])

    def test_trace_uses_changed_slots_and_skips_search(self):
        edits = [{'op': 'replace', 'recipe': 'b', 'from': 'tool', 'to': 'goal'}]
        trace = impact(self.report, edits)['blockerTrace']
        self.assertEqual(trace['roots']['rows'], ['goal'])
        slot = trace['nodes']['rows'][0]['producers'][0]['missingSlots'][0]
        self.assertEqual((slot['role'], slot['examples']), ('machine', ['goal']))
        self.assertIsNone(impact(self.report, edits, compare_cycles=False)['blockerTrace'])
