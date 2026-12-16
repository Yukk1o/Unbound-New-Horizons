import copy
import unittest

from recipe_graph.checks.conflict_probe import analyze, observation
from recipe_graph.checks.conflicts import sample


class ConflictProbeTests(unittest.TestCase):
    def setUp(self):
        self.row = {"id": "pair", "kind": "conflict", "domain": "mekanism:crushing", "inputs": ["ore"],
                    "width": 0, "counts": [1, 1], "recipes": ["a", "b"], "outputs": [["dust", 1], ["part", 2]],
                    "overlap": "exact"}
        self.case = dict(sample(self.row), matches=["a", "b"], selected="a", output=["dust", 1])

    def test_selector_does_not_prove_choice_or_change_crafter(self):
        self.row["domain"] = "minecraft:crafting"
        case = dict(self.case, domain="minecraft:crafting", crafter={"selected": "b", "output": ["part", 2]})
        server = {"conflicts": [case], "conflictSelectors": ["polymorph"]}
        graph = {"snapshot": {"source": "runtime"}, "health": {"interactions": {"server": server}}}
        summary = analyze(graph, {"active": [self.row], "ignored": []}, {})
        self.assertEqual(summary["channels"]["manual"]["excluded"], [])
        self.assertEqual(summary["channels"]["crafter"]["excluded"], ["a"])
        self.assertEqual(self.row["probe"]["status"], "UNVERIFIED")
        self.assertEqual(self.row["crafter"]["status"], "CONFIRMED")

    def test_missing_or_ambiguous_evidence(self):
        for checks in ([], [self.case] * 2, [dict(self.case, grid=["other"])],
                       [dict(self.case, error="probe failed")], [dict(self.case, matches=["a"])],
                       [dict(self.case, selected="c")], [dict(self.case, output=["dust", 2])]):
            self.assertEqual(observation(self.row, checks)["status"], "UNVERIFIED")

    def test_impact_does_not_mutate_graph_or_confuse_partial_matches(self):
        rows = {"a": ("ore", "dust"), "b": ("ore", "part"), "machine": ("part", "press"),
                "travel": ("press", "@dim/moon"), "use": ("press", "plate")}
        graph = {"snapshot": {"source": "runtime"}, "health": {"interactions": {"server": {"conflicts": [self.case]}}},
                 "solver": {"roots": [["ore"], [], [], []], "gates": {}, "inactive": []},
                 "recipes": {}, "routes": {"ore": {"recipe": None, "phase": 0, "inputs": []}}, "producers": {}}
        for rid, (source, output) in rows.items():
            graph["recipes"][rid] = {"id": rid, "inputs": [{"alts": [source], "machine": rid == "use"}],
                                     "outputs": [output]}
            graph["routes"][output] = {"recipe": rid, "phase": 0, "inputs": [source]}
            graph["producers"][output] = [rid]
        audit = {"active": [self.row], "ignored": []}
        quests = {"q": {"tasks": [{"item": "plate"}, {"item": "#mixed", "members": ["plate", "ore"]}]}}
        original = copy.deepcopy(graph)
        trial = analyze(graph, audit, quests)
        self.assertEqual(trial["excluded"], ["b"])
        self.assertEqual(trial["causes"]["plate"], ["b"])
        self.assertEqual(trial["dimensions"], ["@dim/moon"])
        self.assertEqual(trial["machines"], ["press"])
        self.assertEqual(len(trial["quests"]), 1)
        self.assertEqual(original, graph)
        self.row["overlap"] = "partial"
        self.assertNotIn("excluded", analyze(graph, audit, quests))
        self.assertEqual(self.row["probe"]["status"], "PARTIAL")
        self.row["overlap"] = "exact"
        graph["snapshot"]["source"] = "static"
        self.assertNotIn("excluded", analyze(graph, audit, quests))
        self.assertEqual(self.row["probe"]["status"], "UNVERIFIED")
