import copy
import unittest

from recipe_graph.checks.conflict_probe import analyze, observation, first_sources, execution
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

    def test_cold_start_is_independent_and_retains_other_sample_winners(self):
        from unittest.mock import patch

        rows, checks = [], []
        for source, winner in (("ore", "a"), ("plate", "b")):
            row = dict(self.row, domain="mmcr:pool", inputs=[source],
                       process={"roles": [["input", "input"]], "amounts": [[1, 1]],
                                "conditions": [{}, {}], "results": [[["dust", 1]], [["part", 2]]]})
            run = dict(id=winner, inputs=True, done=True, outputs=[row["outputs"][row["recipes"].index(winner)]])
            rows.append(row)
            checks.append(dict(sample(row), first=winner, matches=["a", "b"], method="mmcr.search", execution=run))
        graph = {"snapshot": {"source": "runtime"}, "solver": {"roots": []},
                 "health": {"interactions": {"server": {"conflicts": checks}}}}
        with patch("recipe_graph.checks.conflict_probe.replay", return_value={}) as replay:
            trial = analyze(graph, {"active": rows[:1], "ignored": []}, {})
            self.assertNotIn("excluded", trial)
            self.assertEqual(replay.call_args.args[2], {"b"})
            analyze(graph, {"active": rows, "ignored": []}, {})
            self.assertEqual(replay.call_args.args[2], set())

    def test_machine_output_access_requires_all_six_sides(self):
        row = dict(self.row, domain="mbd2:press", process={"results": [[["dust", 1]], [["part", 2]]]})
        run = dict(id="a", ticks=5, duration=5, status="IDLE", outputs=[["dust", 1]])
        access = {"item": "part", "guiInput": False, "insert": [False] * 6}
        case = dict(method="mbd2.lookup", execution=run, matches=["a", "b"], outputAccess=[access],
                    reversed=dict(run, id="b", outputs=[["part", 2]]))
        result = execution(row, case)
        self.assertEqual(result["outputAccess"]["part"], {"guiInput": False, "insertingSides": 0})
        self.assertEqual(result["reversed"]["id"], "b")
        access["insert"][2] = True
        self.assertEqual(execution(row, case)["outputAccess"]["part"]["insertingSides"], 1)
        access["insert"].pop()
        self.assertNotIn("outputAccess", execution(row, case))
        case["reversed"]["ticks"] = 4
        self.assertNotIn("reversed", execution(row, case))

    def test_first_source_evidence_separates_absent_and_unchecked(self):
        test = {"cold": {"outputs": [["dust", 1]]}}
        rows = [dict(self.row, probe={"execution": test})]
        trial = {"lost": ["part", "other"]}
        self.assertEqual(first_sources(trial, rows, {})["part"]["notes"], [])
        server = {"targets": ["part"], "loot": {"checked": 2, "hits": [{"table": "chest", "item": "part"}]},
                  "result": {"tagHits": [{"table": "bonus", "item": "part"}],
                             "rewards": [{"quest": "quest", "item": "part"}]},
                  "portClicks": [{"action": "use", "target": "part", "after": "dust", "rotated": True,
                                  "items": ["tool"]},
                                 {"action": "mine", "target": "part", "block": "dust", "after": "air",
                                  "drops": ["part"], "items": []},
                                 {"action": "use", "target": "part", "error": "failed"}]}
        found = first_sources(trial, rows, server)
        self.assertEqual(set(found), {"part"})
        self.assertEqual(found["part"]["rewards"], ["quest"])
        self.assertEqual(found["part"]["loot"], ["chest", "bonus"])
        self.assertIn("拆除后取得目标物品", found["part"]["notes"])
        self.assertIn("交互测试不完整，请查看原始记录", found["part"]["notes"])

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
