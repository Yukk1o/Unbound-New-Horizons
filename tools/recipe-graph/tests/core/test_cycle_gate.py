import contextlib
import json
import io
from pathlib import Path
import tempfile
import unittest

from recipe_graph.checks.cycle_gate import enforce, inspect, write_reports
from recipe_graph.graph.cycles import dependencies


def graph(*rows):
    recipes, producers = {}, {}
    for name, out, *slots in rows:
        recipes[name] = {"inputs": [{"alts": s} for s in slots]}
        producers.setdefault(out, []).append(name)
    return {"recipes": recipes, "producers": producers, "routes": {}}


def quests():
    return {"book": {"quests": {}}, "audit": {"active": [], "ignored": []}}


class CycleTests(unittest.TestCase):
    def test_necessary_and_optional(self):
        g = graph(("a", "A", ["B"], ["ore"]), ("b", "B", ["A"]))
        g["recipes"]["a"]["inputs"][0]["machine"] = True
        row, = dependencies(g)
        self.assertEqual(row["path"], ["A", "B", "A"])
        self.assertTrue(row["steps"][0]["machine"])
        g["recipes"]["a"]["inputs"][0]["alts"].append("other")
        self.assertFalse(list(dependencies(g)))

    def test_required_loop_needs_every_alternative(self):
        g = graph(("a", "A", ["B", "C"]), ("b", "B", ["A"]), ("c", "C", ["A"]))
        g["health"] = {"cycleProbes": ["A"], "targets": {"B": False}}
        loop, = inspect(g, quests(), [])["active"][0]["requiredLoops"]
        self.assertEqual(loop["targets"], ["B"])
        self.assertEqual([s["recipe"] for s in loop["steps"]], ["a", "b", "c"])
        g["recipes"]["c"]["inputs"][0]["alts"].append("C")
        self.assertFalse(inspect(g, quests(), [])["active"][0]["requiredLoops"])

    def test_nested_alternatives_and_external_sources(self):
        rows = (("a", "A", ["B", "C"]), ("b", "B", ["A"]), ("c", "C", ["A"]))
        g = graph(*rows)
        row, = dependencies(g)
        self.assertEqual(set(row["inputs"]), {"A", "B", "C"})
        self.assertFalse(list(dependencies(graph(*rows, ("other", "C", ["ore"])))))
        for key, value in (("routes", {"B": {}}), ("mobSources", {"A": ["pig"]})):
            self.assertFalse(list(dependencies({**g, key: value})))
        g["recipes"]["b"]["blockedReason"] = "unknown"
        self.assertFalse(list(dependencies(g)))

    def test_independent_groups_and_non_cyclic_tail(self):
        g = graph(("a", "A", ["A"]), ("b", "B", ["A", "B"]), ("c", "C", ["A"]),
                  ("d", "D", ["D"]), ("e", "E", []))
        self.assertEqual(sorted(r["item"] for r in dependencies(g)), ["A", "D"])

    def test_equivalent_runtime_slot_order_and_auto_ids(self):
        a = graph(("static", "A", ["ore"], ["A"]))
        b = graph(("live", "A", ["A"], ["ore"]))
        row, = inspect(a, quests(), [])["active"]
        live, = inspect(b, quests(), [{"id": row["id"]}], {"live": "static"})["ignored"]
        self.assertEqual(live["steps"][0]["slot"], 1)
        self.assertEqual(live["recipes"], ["live"])
        self.assertNotEqual(inspect(b, quests(), [])["active"][0]["id"], row["id"])

    def test_quest_and_gain(self):
        q = quests()
        q["book"]["quests"] = {"X": {"parents": ["Y"]}, "Y": {"parents": ["X"]}}
        q["audit"]["active"] = [{"kind": "cycle"}, {"kind": "ratio"}]
        rows = inspect(graph(), q, [])["active"]
        self.assertEqual([r["kind"] for r in rows], ["quest_cycle", "cycle"])
        self.assertEqual(rows[0]["path"], ["X", "Y", "X"])

    def test_source_annotations_and_baseline(self):
        g, q = graph(("a", "A", ["A"])), quests()
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
            folder = Path(tmp)
            (folder / "runtime_diff.json").write_text(json.dumps({"changed": [{"id": "a", "reason": "test"}]}))
            report = write_reports(folder, g, q, [], [{"id": "a", "file": "server_scripts/test.js"}])
            row, = report["active"]
            self.assertEqual(row["id"], inspect(g, q, [])["active"][0]["id"])
            self.assertEqual(row["runtimeDifferences"], {"a": "test"})
            self.assertEqual(row["steps"][0]["origin"], "server_scripts/test.js")
            old = folder / "previous"
            old.mkdir()
            previous = [row, dict(row, id="removed"), dict(row, id="waived")]
            (old / "cycle_report.json").write_text(json.dumps({"active": previous}))
            report["ignored"].append(dict(row, id="waived", rule={}))
            report["active"].append(dict(row, id="new"))
            (folder / "cycle_report.json").write_text(json.dumps(report))
            self.assertEqual(enforce([folder], None, old), 5)
            trend = json.loads((folder / "cycle_trend.json").read_text("utf8"))
            for key, rid in [("added", "new"), ("retained", row["id"]), ("removed", "removed"), ("waived", "waived")]:
                self.assertEqual([x["id"] for x in trend[key]], [rid])

    def test_gate_keeps_reports_and_honors_exact_exception(self):
        g, q = graph(("a", "A", ["A"])), quests()
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
            folder = Path(d)
            r = write_reports(folder, g, q, [])["active"][0]
            self.assertEqual(enforce([folder], folder / "summary.md"), 5)
            verdict = json.loads((folder / "gate.json").read_text("utf8"))
            self.assertEqual(verdict["exitCode"], 5)
            self.assertEqual(verdict["strictBlocks"], [r["id"]])
            self.assertEqual(verdict["blocking"]["dependency"], [r["id"]])
            self.assertTrue(verdict["blocked"])
            self.assertIn(r["id"], (folder / "cycle_report.md").read_text("utf8"))
            rule = {"id": r["id"], "kind": "dependency", "reason": "verified"}
            write_reports(folder, g, q, [rule])
            self.assertFalse((folder / "gate.json").exists())
            self.assertEqual(enforce([folder], None), 0)
            self.assertFalse(json.loads((folder / "gate.json").read_text("utf8"))["blocked"])
            g["recipes"]["a"]["inputs"][0]["machine"] = True
            self.assertTrue(inspect(g, q, [rule])["active"])
