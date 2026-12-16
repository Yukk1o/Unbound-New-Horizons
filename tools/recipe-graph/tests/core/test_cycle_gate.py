import contextlib
import io
from pathlib import Path
import tempfile
import unittest

from recipe_graph.checks.cycle_gate import dependencies, enforce, inspect, write_reports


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

    def test_gate_keeps_reports_and_honors_exact_exception(self):
        g, q = graph(("a", "A", ["A"])), quests()
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
            folder = Path(d)
            r = write_reports(folder, g, q, [])["active"][0]
            self.assertEqual(enforce([folder], folder / "summary.md"), 5)
            self.assertIn(r["id"], (folder / "cycle_report.md").read_text("utf8"))
            rule = {"id": r["id"], "kind": "dependency", "reason": "verified"}
            write_reports(folder, g, q, [rule])
            self.assertEqual(enforce([folder], None), 0)
            g["recipes"]["a"]["inputs"][0]["machine"] = True
            self.assertTrue(inspect(g, q, [rule])["active"])
