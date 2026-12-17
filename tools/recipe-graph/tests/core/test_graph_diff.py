"""Paired-report comparisons keep raw findings independent of the graph check."""
import copy
import unittest

from recipe_graph.graph.mobdrops import normalize_all
from recipe_graph.runtime.graph_diff import compare, markdown
from recipe_graph.sources.source_rules import classify


def document(live):
    rid = 'runtime' if live else 'declared'
    return dict(pack='test', recipes={rid: ['craft', [[['x'], ['x'], 1, None, False, False]], ['y'], {}, {}, 1]},
                views={'graph': {'x': None, 'y': rid}}, health={'targets': {'y': True}},
                runtime=dict(status='compared', snapshotSha256='digest', exportedAt='today', reconciliation={},
                             matchedAuto=[{'static': 'declared', 'runtime': 'runtime'}], renumbered=[]),
                diagnostics=dict(snapshot=dict(source='runtime' if live else 'static-collect', exportedAt='today'),
                                 solver=dict(roots=[['x'], [], [], []], inactive=[], gates={}),
                                 phases={'x': 0, 'y': 0}, sources={}, chosen={'y': ['x']}),
                questReport=dict(book={'quests': {'q': {'tasks': [{'item': 'y', 'reachable': True}]}}},
                                 issues=[], cycleMembers={}, audit=dict(active=[dict(kind='ratio', item='y',
                                     recipes=[rid], rates=['2', '1'])], ignored=[], review=[])))


class ReconciliationTests(unittest.TestCase):
    def setUp(self):
        self.s, self.l = document(False), document(True)

    def test_alias_and_evidence_are_not_rewrites(self):
        self.l['recipes']['runtime'][1][0][2] = None
        old = copy.deepcopy(self.l)
        result = compare(self.s, self.l)
        self.assertEqual(self.l, old)
        self.assertEqual(len(result['implicitCounts']), 1)
        self.assertFalse(result['recipeChanges'] or result['auditStatic'] or result['witnesses'])
        self.assertIn('共有图配方 1', markdown(result))
        self.l['recipes']['runtime'][1][0][2] = 2
        self.assertEqual(compare(self.s, self.l)['recipeChanges'][0]['id'], 'declared')

    def test_mismatched_or_incomplete_proof(self):
        for field in ('snapshotSha256', 'exportedAt'):
            bad = copy.deepcopy(self.l)
            bad['runtime'][field] = 'different'
            with self.assertRaises(ValueError):
                compare(self.s, bad)
        self.l['diagnostics']['phases']['x'] = 1
        with self.assertRaisesRegex(ValueError, '复现'):
            compare(self.s, self.l)
        self.l['diagnostics']['phases']['x'] = 0
        self.l['health']['specialSources'] = dict(materialVariants=['runtime'])
        with self.assertRaisesRegex(ValueError, '实测'):
            compare(self.s, self.l)

    def test_equal_totals_cannot_hide_different_results(self):
        self.l['recipes']['runtime'][2] = ['z']
        self.l['views']['graph'] = {'x': None, 'z': 'runtime'}
        self.l['diagnostics'].update(phases={'x': 0, 'z': 0}, chosen={'z': ['x']})
        self.l['health']['targets']['y'] = False
        quests = self.l['questReport']
        quests['book']['quests']['q']['tasks'][0]['reachable'] = False
        quests['cycleMembers']['loop'] = ['y']
        quests['audit']['active'][0]['rates'] = ['3', '1']
        result = compare(self.s, self.l)
        self.assertEqual(result['reachable'], [2, 2])
        self.assertEqual([v['item'] for v in result['routeChanges']], ['y', 'z'])
        for key in ('tasks', 'cycles', 'targets', 'auditStatic', 'auditRuntime', 'recipeChanges'):
            self.assertEqual(len(result[key]), 1)

    def test_duplicate_audit_rows_and_phase(self):
        self.l['diagnostics']['solver']['roots'] = [[], ['x'], [], []]
        self.l['diagnostics']['phases'] = {'x': 1, 'y': 1}
        self.l['questReport']['audit']['active'] *= 2
        result = compare(self.s, self.l)
        self.assertEqual(len(result['phaseChanges']), 2)
        self.assertEqual(len(result['auditRuntime']), 1)
        self.assertFalse(result['auditStatic'])

    def test_tie_order_and_typed_material_source(self):
        self.s['recipes']['declared'][2].append('alt')
        self.l['recipes']['runtime'][2].insert(0, 'alt')
        for doc, pick in [(self.s, 'y'), (self.l, 'alt')]:
            doc['recipes']['finish'] = ['craft', [[['alt', 'y'], ['#tag'], 1, None, False, False]], ['end'], {}, {}, 1]
            doc['views']['graph'].update(alt=doc['views']['graph']['y'], end='finish')
            doc['diagnostics']['phases'].update(alt=0, end=0)
            doc['diagnostics']['chosen'].update(alt=['x'], end=[pick])
        self.l['health'].update(specialSources={'materialVariants': ['cast']},
                                interactions={'server': {'codecSnapshot': 'digest'}})
        self.l['recipes']['cast'] = ['cast', [[['x'], ['x'], 1, None, False, False]], ['part'], {}, {}, 1]
        self.l['views']['graph']['part'] = 'cast'
        self.l['diagnostics']['phases']['part'] = 0
        self.l['diagnostics']['chosen']['part'] = ['x']
        result = compare(self.s, self.l)
        self.assertTrue(result['witnesses'][0]['equalAfterOrdering'])
        self.assertEqual(result['routeChanges'][0]['evidence'], 'material_probe')
        self.assertFalse(result['recipeChanges'])

    def test_hilt_texture_is_a_reference(self):
        station = {'type': 'neoforge:difference', 'base': {'tag': 'a:tables'}, 'subtracted': {'item': 'a:station'}}
        raw = dict(key={'w': station}, pattern=['w'], texture=station, result={'id': 'a:station'})
        row = dict(id='a:change', type='hilt:crafting_shaped_retextured', json=raw)
        recipes, *_ = normalize_all([row], {'item': {'a:tables': ['a:table', 'a:station']}})
        self.assertEqual([s['alts'] for s in recipes[0]['inputs']], [['a:table']])
        self.assertIs(raw['texture'], station)

    def test_bare_mineral_spoils_still_need_extraction(self):
        row = dict(id='a:vein', type='immersiveengineering:mineral_mix',
                   json=dict(ores=[{'output': {'id': 'a:ore'}}], spoils=[{'id': 'a:rock'}]))
        recipes, *_ = normalize_all([row], {})
        self.assertEqual(recipes[0]['outputs'], ['a:ore', 'a:rock'])
        classify(recipes, [row], set())
        self.assertIn('blockedReason', recipes[0])
