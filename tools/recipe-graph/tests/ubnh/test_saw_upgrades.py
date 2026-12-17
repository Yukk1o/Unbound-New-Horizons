import unittest

from recipe_graph.extensions.mekanism import factory_cases, upgrade_trials
from recipe_graph.extensions import module
from recipe_graph.graph.health import upgrade_recipes
from recipe_graph.graph.mobdrops import build_routes, index_graph
from recipe_graph.checks.first_copy import collect, describe


class SawUpgradeTests(unittest.TestCase):
    block = 'mekanism:precision_sawmill'
    target = 'mekanism:basic_sawing_factory'
    installer = 'mekanism:basic_tier_installer'

    def setUp(self):
        self.row = dict(block=self.block, before=self.block, target=self.target, after=self.target,
                        installer=self.installer, result='SUCCESS', remaining=0, mined=True,
                        drops=[[self.target, 1]])

    def test_partial_or_ambiguous_evidence(self):
        self.assertEqual(upgrade_trials({}), [])
        for change in [dict(error='failed'), dict(before='other'), dict(installer='other'), dict(remaining=1),
                       dict(mined=False), dict(drops=[]), dict(after='other'), dict(result='PASS')]:
            with self.subTest(change=change):
                self.assertFalse(upgrade_trials(dict(sawUpgrades=[dict(self.row, **change)]))[0]['verified'])
        self.assertFalse(upgrade_trials(dict(sawUpgrades=[self.row, self.row]))[0]['verified'])
        self.assertFalse(upgrade_trials(dict(sawUpgradeError='failed'))[0]['verified'])

    def test_all_families_require_independent_evidence(self):
        rows = [dict(c, before=c['block'], after=c['target'], result='SUCCESS', remaining=0,
                     mined=True, drops=[[c['target'], 1]]) for c in factory_cases()]
        self.assertEqual(len({r['target'] for r in rows}), 36)
        trials = upgrade_trials(dict(factoryUpgrades=rows))
        self.assertEqual(sum(t['verified'] for t in trials), 36)
        rows[4]['before'] = rows[0]['block']
        del rows[-1]
        trials = upgrade_trials(dict(factoryUpgrades=rows, sawUpgrades=[self.row]))
        self.assertEqual([i for i, t in enumerate(trials) if not t['verified']], [4, 35])

    def test_first_machine_is_not_granted(self):
        trials = upgrade_trials(dict(sawUpgrades=[self.row]))
        self.assertEqual([t['verified'] for t in trials], [True, False, False, False])
        loot = dict(checked=2, hits=[dict(item=self.target, table=table) for table in
                                     ('mekanism:blocks/basic_sawing_factory', 'other:blocks/basic_sawing_factory')])
        server = dict(targets=[self.target], loot=loot)
        graph = dict(health=dict(upgradeTrials=trials, firstProbes=[self.target], interactions=dict(server=server)),
                     routes={self.installer: {}, 'minecraft:diamond_pickaxe': {}}, producers={})
        checks = collect(graph, {'book': {'quests': {}}})
        check = checks[self.target]
        self.assertEqual(check['selfDrops'], 1)
        self.assertEqual(check['upgradeTrials'][0]['missing'], [self.block])
        self.assertIsNone(check['route'])
        self.assertIn('缺少 ' + self.block, '\n'.join(describe(checks)))

    def test_only_paired_registered_success_enters_graph(self):
        enabled = {'mekanism': module('mekanism')}
        tool = 'minecraft:diamond_pickaxe'
        probe = dict(codecSnapshot='digest', sawUpgrades=[self.row])
        doc = dict(meta=dict(source='runtime', probeSnapshot='digest'), interactions=dict(server=probe),
                   registeredItems=[self.block, self.target, self.installer, tool])
        for altered in [dict(doc, meta={}), dict(doc, meta=dict(source='static-collect', probeSnapshot='digest')),
                        dict(doc, meta=dict(source='runtime', probeSnapshot='other')),
                        dict(doc, registeredItems=[self.block, self.installer, tool]),
                        dict(doc, interactions=dict(server=dict(probe, sawUpgrades=[dict(self.row, mined=False)])))]:
            self.assertEqual(upgrade_recipes(altered, enabled)[0], [])
        self.assertEqual(upgrade_recipes(doc, {}), ([], []))
        recipes, trials = upgrade_recipes(doc, enabled)
        recipe, = recipes
        self.assertEqual(trials[0]['recipe'], recipe['id'])
        self.assertTrue(recipe['inputs'][2]['tool'])
        consumers = index_graph(recipes)[1]
        inputs = {tool, self.block, self.installer}
        for missing in inputs:
            self.assertNotIn(self.target, build_routes(recipes, consumers, inputs - {missing}, [], [], []))
        routes = build_routes(recipes, consumers, inputs - {self.block}, [], [], [self.block])
        self.assertEqual(routes[self.target][:2], (3, recipe['id']))
