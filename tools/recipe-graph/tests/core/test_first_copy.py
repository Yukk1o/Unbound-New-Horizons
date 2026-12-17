import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from recipe_graph.checks.first_copy import collect
from recipe_graph.checks.cycle_gate import dependency_changes, trend_summary
from recipe_graph.reporting.diagnose import Report


class FirstCopyTests(unittest.TestCase):
    def test_chemical_probe_needs_empty_tank_control_and_consumption(self):
        from recipe_graph.checks.first_copy import machine_trial
        sample = dict(target="chip", count=1, materials=["m", "chem:test:gas"], amounts=[1, 2])
        ok = dict(status="IDLE", ticks=10, id="chip_recipe", outputs=[["chip", 1]],
                  chemicalInput=2, chemicalRemaining=0)
        empty = dict(status="IDLE", ticks=0, id="null", outputs=[], chemicalInput=0, chemicalRemaining=0)
        row = dict(sample=sample, execution=ok, withoutChemical=empty)
        self.assertEqual(machine_trial(row)["status"], "PRODUCED")
        for bad in [dict(row, withoutChemical=None), dict(row, withoutChemical=ok),
                    dict(row, execution=dict(ok, chemicalRemaining=1)), dict(row, executionError="failed")]:
            self.assertEqual(machine_trial(bad)["status"], "UNVERIFIED")

    def test_common_slots_ignore_disabled_and_keep_or(self):
        recipes = {'craft': {'type': 'craft', 'inputs': [{'alts': ['board']}, {'alts': ['a', 'b']}]},
                   'auto': {'type': 'auto', 'inputs': [{'alts': ['board']}, {'alts': ['a'], 'machine': True}]},
                   'disabled': {'type': 'other', 'inputs': []}}
        graph = dict(health={'firstProbes': ['chip']}, producers={'chip': list(recipes)},
                     routes={}, recipes=recipes, solver={'inactive': ['disabled']})
        quests = {'book': {'quests': {'q': {'rewards': [{'item': 'chip'}]}}}}
        check = collect(graph, quests)['chip']
        self.assertEqual(check['commonMissing'], ['board'])
        self.assertEqual(check['rewards'], ['q'])
        self.assertIsNone(check['loot'])
        self.assertTrue(check['sources'][0]['missing'][1]['machine'])
        self.assertEqual(check['status'], 'UNRESOLVED')
        graph['routes']['chip'] = {'phase': 0}
        self.assertEqual(collect(graph, quests)['chip']['status'], 'ESCAPABLE')
        self.assertEqual(collect(dict(graph, routes={}, producers={}), quests)['chip']['status'], 'UNSUPPORTED')

    def test_overlap_preserves_splits_and_slots(self):
        def group(*items):
            return dict(kind='dependency', item=items[0], inputs={x: [dict(recipe=x, slots=[
                dict(machine=True, choices=list(items))])] for x in items})
        old = {'a': group('A', 'B')}
        delta, = dependency_changes(old, {'b': group('A', 'B', 'C')})
        self.assertEqual(delta['status'], 'EXPANDED')
        self.assertEqual(delta['added'], ['C'])
        self.assertEqual(delta['slotsChanged'], [('A','A'), ('B','B')])
        self.assertEqual(delta['recipesAdded'], [('C','C')])
        split = dependency_changes(old, {'b': group('A'), 'c': group('B')})
        self.assertEqual([x['status'] for x in split], ['SHRUNK', 'SHRUNK'])
        self.assertFalse(dependency_changes(old, {'d': group('D')}))

    def test_upstream_probes_follow_all_alternatives(self):
        def recipe(*choices):
            return dict(type='craft', inputs=[dict(alts=list(choices))])
        graph = dict(health={'firstProbes': ['target', 'machine', 'a']}, routes={},
                     producers={'target': ['or', 'other'], 'a': ['a'], 'b': ['b'], 'machine': ['cycle']},
                     recipes={'or': recipe('a', 'b'), 'other': recipe('a'), 'a': recipe('machine'),
                              'b': recipe('machine'), 'cycle': recipe('target')})
        quests = {'book': {'quests': {}}}
        self.assertEqual(collect(graph, quests)['target']['upstreamProbes'], ['machine'])
        graph['routes']['b'] = {'phase': 0}
        self.assertEqual(collect(graph, quests)['target']['upstreamProbes'], [])

    def test_candidate_needs_unique_matching_internal_slots(self):
        def group(ids, choice='a', priority=0):
            rows = [dict(recipe=rid, slots=[dict(machine=False, choices=[choice])]) for rid in ids]
            return dict(kind='dependency', item='a', inputs={'a': rows},
                        recipeDetails={rid: dict(priority=priority, tools=[]) for rid in ids})
        old = {'old': group(['left'])}
        delta, = dependency_changes(old, {'new': group(['right'], priority=-1)})
        pair, = delta['sameSlotCandidates']
        self.assertEqual((pair['before']['priority'], pair['after']['priority']), (0, -1))
        self.assertEqual(delta['recipesAdded'], [('a', 'right')])
        for other in (group(['right', 'second']), group(['right'], choice='b')):
            self.assertFalse(dependency_changes(old, {'new': other})[0]['sameSlotCandidates'])

    def test_leaving_a_group_does_not_imply_reachability(self):
        def report(key, members):
            return dict(active=[dict(kind='dependency', id=key, item='a',
                                     inputs={x: [] for x in members})], ignored=[])
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            (folder / 'cycle_report.json').write_text(json.dumps(report('old', 'abcd')), 'utf8')
            (folder / 'recipe_graph.json').write_text(json.dumps(
                dict(producers={}, consumers={'c': []}, routes={'b': {}})), 'utf8')
            trend_summary(folder, report('new', 'a'), folder, 'old')
            change, = json.loads((folder / 'cycle_trend.json').read_text('utf8'))['dependencyChanges']
            self.assertEqual(change['removedReachable'], ['b'])
            self.assertEqual(change['removedUnreachable'], ['c'])
            self.assertEqual(change['removedUnknown'], ['d'])

    def test_trials_are_evidence_not_acquisition(self):
        sample = dict(target='machine', count=1, block='assembler', materials=['a'], amounts=[1])
        completed = dict(status='IDLE', ticks=10, outputs=[['machine', 1]], id='recipe')
        idle = dict(status='IDLE', ticks=0, outputs=[], id='null')
        server = dict(firstMachines=[dict(sample=sample, execution=run) for run in
                                     [completed, idle, dict(completed, status='WORKING'), dict(completed, outputs=[])]],
                      structureScan=dict(targets=['machine'], checked=4, failed=['broken'],
                                         hits=[dict(item='machine', template='ruin', kind='inventory')]),
                      firstCrafts=[dict(target='machine', omit='test:part', chip='chip', result=None)])
        graph = dict(health=dict(firstProbes=['machine','other'], interactions=dict(server=server)), routes={}, producers={})
        checks = collect(graph, {'book': {'quests': {}}})
        check = checks['machine']
        self.assertEqual(check['status'], 'UNSUPPORTED')
        self.assertEqual([t['status'] for t in check['machineTrials']],
                         ['PRODUCED', 'NO_START', 'UNVERIFIED', 'UNVERIFIED'])
        self.assertEqual(check['structureScan']['failed'], 1)
        self.assertEqual(check['structureScan']['hits'][0]['template'], 'ruin')
        self.assertIsNone(checks['other']['structureScan'])
        self.assertEqual(check['crafts'][0]['omit'], 'test:part')

    def test_first_query(self):
        report = Report({'recipes': {}, 'views': {'graph': {}}, 'questReport': {
            'firstCopy': {'chip': {'commonMissing': ['board']}}}})
        self.assertEqual(report.query('first', 'chip')['commonMissing'], ['board'])
        with self.assertRaises(ValueError):
            report.query('first', 'other')
