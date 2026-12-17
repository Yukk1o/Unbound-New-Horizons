import unittest

from recipe_graph.adapters.ubnh.probe import saw_trials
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
        self.assertEqual(saw_trials({}), [])
        for change in [dict(error='failed'), dict(before='other'), dict(installer='other'), dict(remaining=1),
                       dict(mined=False), dict(drops=[]), dict(after='other'), dict(result='PASS')]:
            with self.subTest(change=change):
                self.assertFalse(saw_trials(dict(sawUpgrades=[dict(self.row, **change)]))[0]['verified'])
        self.assertFalse(saw_trials(dict(sawUpgrades=[self.row, self.row]))[0]['verified'])
        self.assertFalse(saw_trials(dict(sawUpgradeError='failed'))[0]['verified'])

    def test_first_machine_is_not_granted(self):
        trials = saw_trials(dict(sawUpgrades=[self.row]))
        self.assertEqual([t['verified'] for t in trials], [True, False, False, False])
        loot = dict(checked=2, hits=[dict(item=self.target, table=table) for table in
                                     ('mekanism:blocks/basic_sawing_factory', 'other:blocks/basic_sawing_factory')])
        server = dict(result=dict(upgradeTrials=trials), targets=[self.target], loot=loot)
        graph = dict(health=dict(firstProbes=[self.target], interactions=dict(server=server)),
                     routes={self.installer: {}, 'minecraft:diamond_pickaxe': {}}, producers={})
        checks = collect(graph, {'book': {'quests': {}}})
        check = checks[self.target]
        self.assertEqual(check['selfDrops'], 1)
        self.assertEqual(check['upgradeTrials'][0]['missing'], [self.block])
        self.assertIsNone(check['route'])
        self.assertIn('缺少 ' + self.block, '\n'.join(describe(checks)))
