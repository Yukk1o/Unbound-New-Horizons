import unittest
from recipe_graph.checks.first_copy import collect
from recipe_graph.checks.cycle_gate import dependency_changes
from recipe_graph.reporting.diagnose import Report


class FirstCopyTests(unittest.TestCase):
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

    def test_trials_are_evidence_not_acquisition(self):
        sample = dict(target='machine', count=1, block='assembler', materials=['a'], amounts=[1])
        completed = dict(status='IDLE', ticks=10, outputs=[['machine', 1]], id='recipe')
        idle = dict(status='IDLE', ticks=0, outputs=[], id='null')
        server = dict(firstMachines=[dict(sample=sample, execution=run) for run in
                                     [completed, idle, dict(completed, status='WORKING'), dict(completed, outputs=[])]],
                      structureScan=dict(targets=['machine'], checked=4, failed=['broken'],
                                         hits=[dict(item='machine', template='ruin', kind='inventory')]),
                      crafts=[dict(target='machine', sensor='minecraft:air', circuit='chip', result=None)])
        graph = dict(health=dict(firstProbes=['machine','other'], interactions=dict(server=server)), routes={}, producers={})
        checks = collect(graph, {'book': {'quests': {}}})
        check = checks['machine']
        self.assertEqual(check['status'], 'UNSUPPORTED')
        self.assertEqual([t['status'] for t in check['machineTrials']],
                         ['PRODUCED', 'NO_START', 'UNVERIFIED', 'UNVERIFIED'])
        self.assertEqual(check['structureScan']['failed'], 1)
        self.assertEqual(check['structureScan']['hits'][0]['template'], 'ruin')
        self.assertIsNone(checks['other']['structureScan'])
        self.assertEqual(check['crafts'][0]['omit'], '传感器')

    def test_first_query(self):
        report = Report({'recipes': {}, 'views': {'graph': {}}, 'questReport': {
            'firstCopy': {'chip': {'commonMissing': ['board']}}}})
        self.assertEqual(report.query('first', 'chip')['commonMissing'], ['board'])
        with self.assertRaises(ValueError):
            report.query('first', 'other')
