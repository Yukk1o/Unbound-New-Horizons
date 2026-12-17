"""Post-render CI results must describe this export, including failed runs."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from recipe_graph.checks.cycle_gate import enforce, write_reports
from recipe_graph.paths import TOOL_DIR
from recipe_graph.reporting import offline
from recipe_graph.reporting.diagnose import read_report
from recipe_graph.reporting.visualize import html_page
from tests.core.test_cycle_gate import graph, quests
from tests.core.test_graph_diff import document


def embedded(path):
    return json.loads(path.read_bytes().partition(offline.START)[2].partition(offline.END)[0])


class OfflineReportTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def page(self, folder, cycles=False, *, strict=True):
        folder.mkdir(exist_ok=True)
        rows = graph(("a", "A", ["A"])) if cycles else graph()
        write_reports(folder, rows, quests(), [])
        path = folder / "index.html"
        extra = offline.initial(folder, quests=folder / "quest_report.json", strict_drops=strict)
        path.write_text(html_page(document(folder.name == "live"), extra), "utf8")
        return path

    def test_current_result_is_per_graph_even_if_the_first_fails(self):
        a, b = self.root / "static", self.root / "live"
        static, live = self.page(a, True), self.page(b)
        before = read_report(static)
        with redirect_stdout(io.StringIO()):
            self.assertEqual(enforce([a, b], None), 5)
        fail, success = embedded(static)["gate"], embedded(live)["gate"]
        self.assertTrue(fail["blocked"])
        self.assertFalse(success["blocked"])
        self.assertEqual(fail["strictBlocks"], fail["trend"]["blocking"]["dependency"])
        self.assertIsNone(success["cycles"]["baseline"])
        self.assertEqual(read_report(static), before)
        # Reusing a directory for a visualization cannot import a stale verdict.
        self.assertNotIn("gate", embedded(self.page(a)))

    def test_stale_cycle_digest_and_legacy_export_are_left_alone(self):
        path = self.page(self.root, True)
        before = path.read_bytes()
        write_reports(self.root, graph(), quests(), [])
        with redirect_stdout(io.StringIO()):
            self.assertEqual(enforce([self.root], None), 0)
        self.assertEqual(before, path.read_bytes())
        path.write_text("<html>legacy</html>", "utf8")
        with redirect_stdout(io.StringIO()):
            self.assertEqual(enforce([self.root], None), 0)
        self.assertEqual(path.read_text("utf8"), "<html>legacy</html>")

    def test_graph_comparison_is_attached_to_both_unmodified_payloads(self):
        paths = [self.page(self.root / name) for name in ("static", "live")]
        before = list(map(read_report, paths))
        command = [sys.executable, "-X", "utf8", TOOL_DIR / "ci.py", "run", "graph_diff", self.root]
        subprocess.run(command, check=True, stdout=subprocess.PIPE)
        paired = json.loads((self.root / "graph_diff.json").read_text("utf8"))
        for path in paths:
            self.assertEqual(embedded(path)["paired"], paired)
            self.assertNotIn("gate", embedded(path))
        with redirect_stdout(io.StringIO()):
            self.assertEqual(enforce([p.parent for p in paths], None), 0)
        self.assertEqual(list(map(read_report, paths)), before)
        for path in paths:
            self.assertEqual(embedded(path)["paired"], paired)
            self.assertIn("gate", embedded(path))

    def test_replaced_audit_with_identical_cycles_cannot_attach_to_previous_page(self):
        path = self.page(self.root)
        baseline = self.root / "ci_baseline.json"
        data = json.loads(baseline.read_text("utf8"))
        data["groups"]["ratio"]["other"] = "test:example"
        baseline.write_text(json.dumps(data), "utf8")
        with redirect_stdout(io.StringIO()):
            self.assertEqual(enforce([self.root], None), 0)
        self.assertNotIn("gate", embedded(path))

    def test_removed_ids_retain_the_previous_item_name(self):
        old, now = self.root / "previous", self.root / "current"
        self.page(old, True)
        path = self.page(now)
        with redirect_stdout(io.StringIO()):
            self.assertEqual(enforce([now], None, mode="incremental", reference=old), 0)
        gate = embedded(path)["gate"]
        removed = gate["trend"]["changes"]["dependency"]["removed"]
        self.assertEqual(len(removed), 1)
        self.assertEqual(gate["identities"]["dependency"][removed[0]], "A")

    def test_no_script_injection_or_second_template_substitution(self):
        doc = document(False)
        marker = "</script><script>alert(1)</script> __GAME_DATA__ __REPORT_DATA__"
        doc["pack"] = marker
        path = self.root / "index.html"
        path.write_text(html_page(doc, {"note": marker}, {"title": marker}), "utf8")
        offline.attach(self.root, "paired", {"field": marker}, key="snapshotSha256", expected="digest")
        self.assertEqual(read_report(path)["pack"], marker)
        self.assertEqual(embedded(path)["note"], marker)
        self.assertEqual(embedded(path)["paired"]["field"], marker)
        self.assertNotIn("<script>alert(1)", path.read_text("utf8"))
        with redirect_stdout(io.StringIO()):
            offline.attach(self.root, "paired", {}, key="snapshotSha256", expected="another-run")
        self.assertEqual(embedded(path)["paired"]["field"], marker)

    def test_drop_and_parser_evidence_without_paths_or_baseline(self):
        drops = dict(input="private/file", pendingItems=[{"item": "test:a"}], stats={"pendingMobDropItems": 1})
        coverage = dict(inputRecords=2, recognizedRecords=1, issues=[dict(id="a")], private="do not copy")
        for name, value in (("mob_drops_report", drops), ("normalization_coverage", coverage)):
            (self.root / f"{name}.json").write_text(json.dumps(value), "utf8")
        extra = offline.initial(self.root, quests=None, strict_drops=True)
        self.assertEqual(extra["drops"]["pending"], drops["pendingItems"])
        self.assertTrue(extra["drops"]["strict"])
        self.assertNotIn("input", extra["drops"])
        self.assertNotIn("private", extra["coverage"])
        self.assertNotIn("gateDigest", extra)
        self.assertNotIn("gate", extra)
