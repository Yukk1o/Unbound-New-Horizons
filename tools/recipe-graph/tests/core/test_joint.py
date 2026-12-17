import unittest
from types import SimpleNamespace

from recipe_graph.graph.joint import from_report, joint_trial


def row(key, output, *slots):
    return dict(id=key, outputs=[output], inputs=[{'alts': list(s)} for s in slots])


class JointTests(unittest.TestCase):
    def setUp(self):
        self.roots = [[], [], [], [], {}]
        self.rows = [row('make', 't', 'a', 'bc'), row('derive', 'b', 'c'), row('back', 'a', 't')]

    def test_independent_subsets_and_rebuild(self):
        result = joint_trial(self.rows, self.roots, {}, ['a', 'b', 'c'], 't', ['t'])
        self.assertEqual(result['minimal'], [['a', 'b'], ['a', 'c']])
        self.assertEqual(len(result['cases']), 8)
        self.assertFalse(any(c['reached'] for c in result['cases'][:4]))
        both = result['cases'][5]
        self.assertEqual(both['gain'], 2)
        self.assertEqual(both['unlocked'], ['t'])
        self.assertEqual(both['rebuild'], {'a': ['back'], 'c': []})
        self.assertEqual(both['independent'], [])
        self.assertEqual(result['cases'][-1]['independent'], ['b'])
        self.assertEqual(self.roots[0], [])

    def test_gates_and_disabled_recipes(self):
        report = SimpleNamespace(info={'solver': {'roots': [[], [], [], ['drop']], 'gates': {'drop':['dim']},
                                                    'inactive': ['shortcut']}, 'phases': {}}, health={}, routes={},
                                 recipes={'r': ['type', [[['drop']], [['a']]], ['goal']],
                                          'dim': ['type', [[['b']]], ['dim']],
                                          'shortcut': ['type', [[['a']]], ['goal']]})
        result = from_report(report, ['a','b'], 'goal')
        self.assertEqual(result['minimal'], [['a', 'b']])
        self.assertEqual(result['cases'][-1]['via'], 'r')
        self.assertEqual(result['cases'][-1]['gain'], 3)

    def test_invalid_or_stale(self):
        for ids in [[], ['a','a'], ['t'], ['unknown'], list('abcdef')]:
            with self.assertRaises(ValueError):
                joint_trial(self.rows, self.roots, {}, ids, 't')
        with self.assertRaisesRegex(RuntimeError, '原图'):
            joint_trial(self.rows, self.roots, {'c': (0,)}, ['a'], 't')
