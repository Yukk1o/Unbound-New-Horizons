import unittest
from itertools import combinations
from random import Random

from recipe_graph.graph.mobdrops import build_routes, index_graph
from recipe_graph.graph.startup import search, _batch, _rules


def recipe(output, *slots, machine=False):
    return dict(id=output, outputs=[output], inputs=[dict(alts=list(s), machine=machine) for s in slots])


class StartupTests(unittest.TestCase):
    def setUp(self):
        self.roots = [[], [], [], [], {}]
        self.rows = [recipe('T', 'AB', 'C', machine=True), recipe('A','T'), recipe('B','T'), recipe('C','T')]

    def test_minimum_and_budget(self):
        result = search(self.rows, self.roots, {}, 'ABCT', 'T')
        self.assertEqual(result['plans'], [['A','C'], ['B','C']])
        self.assertEqual(result['minimum'], 2)
        self.assertEqual(result['missingRebuild'], [[], []])
        self.assertEqual(result['tested'], 6)
        self.assertTrue(all(result['examples'][0]['rebuild'].values()))
        self.assertTrue(search(self.rows, self.roots, {}, 'ABCT', 'T', budget=5)['truncated'])
        self.assertIsNone(search(self.rows, self.roots, {}, 'ABCT', 'T', depth=1)['minimum'])
        self.assertFalse(search(self.rows, self.roots, {}, 'ABCT', 'T', depth=1)['truncated'])

    def test_scopes_and_missing_inputs(self):
        self.rows[0]['inputs'][1]['machine'] = False
        self.assertIsNone(search(self.rows, self.roots, {}, 'ABCT', 'T')['minimum'])
        self.assertEqual(search(self.rows, self.roots, {}, 'ABCT', 'T', 'items')['minimum'], 2)
        self.rows[0]['inputs'].append(dict(alts=[]))
        self.assertIsNone(search(self.rows, self.roots, {}, 'ABCT', 'T', 'items')['minimum'])
        with self.assertRaises(ValueError):
            search(self.rows, self.roots, {}, 'ABC', 'T')
        with self.assertRaises(RuntimeError):
            search(self.rows, self.roots, {'X': (0,)}, 'ABCT', 'T')

    def test_batch_matches_full_solver(self):
        rng = Random(121)
        batch = [v for n in range(1, 5) for v in combinations('ABCDEF', n)]
        roots = [['X'], [], [], ['Y'], {'Y': ['B', 'D']}]
        for _ in range(35):
            rows = [recipe(x, *(rng.sample('ABCDEFXY', rng.randint(1, 3)) for _ in range(rng.randint(1, 3))))
                    for x in 'ABCDEFT']
            consumers = index_graph(rows)[1]
            start = build_routes(rows, consumers, *roots)
            if 'T' in start:
                continue
            masks = _batch(_rules(rows, roots, start.keys(), ['T']), batch, 'T')
            for i, picks in enumerate(batch):
                after = build_routes(rows, consumers, ['X', *picks], *roots[1:])
                self.assertEqual(bool(masks & (1 << i)), 'T' in after)
