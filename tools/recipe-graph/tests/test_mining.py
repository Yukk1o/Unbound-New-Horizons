from recipe_graph.paths import PROFILE_DIR
import json
import unittest

from recipe_graph.sources.mining import build, load
from recipe_graph.graph.mobdrops import build_routes, index_graph
from recipe_graph.checks.progression import scan_progression


class MiningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cfg = json.loads((PROFILE_DIR / 'audit_config.json').read_text('utf8'))['progression']
        terrain = json.loads((PROFILE_DIR / 'config.json').read_text('utf8'))['terrain']
        cls.recipes, cls.meta = build(load(), cfg['dimensions'], terrain)
        cls.producers, cls.consumers = index_graph(cls.recipes)

    def solve(self, *seeds):
        return build_routes(self.recipes, self.consumers, self.meta['starts'] + list(seeds), (), (), ())

    def test_pickaxe_and_silk(self):
        wood = self.solve('minecraft:wooden_pickaxe')
        self.assertIn('minecraft:cobblestone', wood)
        self.assertNotIn('minecraft:raw_iron', wood)
        stone = self.solve('minecraft:stone_pickaxe')
        self.assertIn('minecraft:raw_iron', stone)
        self.assertNotIn('minecraft:iron_ore', stone)
        self.assertIn('minecraft:iron_ore', self.solve('minecraft:stone_pickaxe', '@ability/silk_touch'))

    def test_moon_ore_requires_travel_and_tool(self):
        item = 'ltxi:raw_niobium'
        sources = {r['mining']['dimension'] for r in self.producers[item]}
        self.assertEqual(sources, {'unbound:moon'})
        self.assertNotIn(item, self.solve('minecraft:diamond_pickaxe'))
        self.assertNotIn(item, self.solve('minecraft:iron_pickaxe', 'unbound:lunar_rocket'))
        self.assertIn(item, self.solve('minecraft:diamond_pickaxe', 'unbound:lunar_rocket'))

    def test_structure_fallback_and_tool(self):
        self.assertNotIn('minecraft:blast_furnace', self.solve())
        phase, rid, _ = self.solve('minecraft:wooden_pickaxe')['minecraft:blast_furnace']
        self.assertEqual(phase, 1)
        self.assertIn('minecraft:village_plains', self.meta['sources'][rid]['sources'])
        self.assertNotIn('minecraft:spawner', self.producers)

    def test_salvage_only_generates_review(self):
        book = {'gate': {'tasks': [{'members': ['gate']}], 'parents': []},
                'goal': {'tasks': [{'members': ['minecraft:crafting_table']}], 'parents': ['gate']}}
        graph = {'recipes': {r['id']: r for r in self.recipes}}
        rows, _ = scan_progression(graph, book, {'dimensions': {'minecraft:overworld': {'start': True, 'mobs': []}}})
        self.assertTrue(rows)
        self.assertIn('依赖遗迹生成与拆取', rows[0]['reviewReasons'])
