import unittest

from recipe_graph.checks import first_source
from recipe_graph.checks.conflicts import samples, SHAPELESS


class FirstSourceTests(unittest.TestCase):
    def setUp(self):
        self.row = {"id": "pair", "recipes": ["win", "lose"], "outputs": [["x", 1], ["y", 1]],
                    "domain": "minecraft:crafting", "overlap": "exact",
                    "probe": {"status": "CONFIRMED", "selected": "win", "other": "lose"},
                    "crafter": {"status": "CONFIRMED", "selected": "win"}}
        self.graph = {"solver": {"inactive": []}, "routes": {"y": {}},
                      "recipes": {"lose": {"inputs": [{"alts": ["ore"]}]}},
                      "producers": {"y": ["lose"]}}
        self.trial = {"lost": ["y", "downstream"], "quests": [{"quest": "q", "items": ["y"]}]}
        self.evidence = {"tables": 12, "loot": [], "rewards": []}

    def assess(self):
        losers = first_source.candidates([self.row])
        return first_source.assess(self.graph, losers, self.trial, {"y": self.evidence})["items"]

    def test_only_direct_outputs_and_distinct_quests(self):
        found = self.assess()
        self.assertEqual(list(found), ["y"])
        self.assertEqual(found["y"]["status"], "high")
        self.assertEqual(found["y"]["quests"], ["q"])
        self.trial["lost"] = []
        self.assertEqual(self.assess()["y"]["status"], "retained")

    def test_missing_evidence_or_possible_sources_are_not_high(self):
        for evidence in ({}, {"tables": 1, "loot": ["chest"]}, {"tables": 1, "rewards": ["q"]},
                         {"tables": 1, "failedTables": 1}, {"tables": 1, "unknownTags": 1},
                         {"tables": 1, "actions": [{"after": "air", "drops": ["y"]}]}):
            self.evidence = evidence
            self.assertEqual(self.assess()["y"]["status"], "review")
        self.evidence = {"tables": 1}
        self.graph["producers"]["y"].append("alternative")
        self.assertEqual(self.assess()["y"]["status"], "review")
        self.graph["solver"]["inactive"] = ["alternative"]
        self.assertEqual(self.assess()["y"]["status"], "high")
        self.graph["recipes"]["lose"]["inputs"][0]["alts"].append("second")
        self.assertEqual(self.assess()["y"]["status"], "review")

    def test_other_wins_and_partial_overlap(self):
        self.row["crafter"] = {"status": "UNVERIFIED"}
        self.assertEqual(self.assess()["y"]["status"], "review")
        self.row["crafter"] = {"status": "CONFIRMED", "selected": "lose"}
        self.assertFalse(self.assess())
        self.row["overlap"] = "partial"
        self.assertFalse(self.assess())

    def test_machine_requires_execution_reverse_and_access(self):
        test = {"mode": "ticks", "cold": {"id": "win", "outputs": [["x", 1]]}}
        self.row.update(domain="mbd2:demo", probe={"status": "MATCHED", "execution": test})
        self.row.pop("crafter")
        self.assertEqual(self.assess()["y"]["status"], "review")
        test["reversed"] = test["cold"]
        test["outputAccess"] = {"y": {"guiInput": False, "insertingSides": 0}}
        self.assertEqual(self.assess()["y"]["status"], "high")
        test["outputAccess"]["y"]["insertingSides"] = 1
        self.assertEqual(self.assess()["y"]["status"], "review")
        test["reversed"] = {"id": "lose", "outputs": [["y", 1]]}
        self.assertFalse(self.assess())

    def test_scan_collects_both_outputs_without_duplicating_sample(self):
        records = [{"id": key, "type": SHAPELESS, "json": {"ingredients": [{"item": "ore"}],
                    "result": {"id": key}}} for key in "abc"]
        targets = set()
        self.assertEqual(len(samples(records, {}, targets=targets)), 1)
        self.assertEqual(targets, set("abc"))
