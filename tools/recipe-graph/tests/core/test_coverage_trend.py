import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from recipe_graph.checks import coverage_trend, regression
from recipe_graph.checks.cycle_gate import enforce
from recipe_graph.reporting.diagnose import Report


def sample(first="a", reason="NO_OUTPUT", slot=1, alias=None, source="static"):
    graph = dict(solver=dict(inactive=["off"]), recipes={
        k: dict(id=k, type="m:recipe", machineState="unknown") for k in (first, "off")})
    coverage = dict(issuesByType={"m:recipe": 2}, issues=[
        dict(id=first, type="m:recipe", reason="NO_OUTPUT"),
        dict(id="stable", type="m:recipe", reason=reason)],
        unresolvedInputs=[dict(id="machine", slot=slot, type="m:recipe", reason="empty",
                               category="missing_tag", alternatives=["b", "a"])])
    return regression.snapshot(source, {}, {"active": []}, {}, coverage, {}, graph=graph, aliases=alias)


class CoverageTrend(unittest.TestCase):
    def test_same_counts_do_not_hide_id_replacements_or_changed_reasons(self):
        delta = regression.compare(sample("b", "INVALID_JSON", 2), sample(), "incremental")
        self.assertFalse(delta["blocking"])
        self.assertFalse(delta["coverage"]["types"])
        details = delta["coverage"]["details"]
        self.assertEqual(details["issues"]["added"][0][0]["id"], "b")
        self.assertEqual(details["issues"]["removed"][0][0]["id"], "a")
        self.assertEqual(details["issues"]["changed"][0]["after"][0]["reason"], "INVALID_JSON")
        self.assertEqual(details["inputs"]["added"][0][0]["slot"], 2)
        self.assertEqual(details["machines"]["total"], 1)
        self.assertEqual(details["machines"]["removed"][0][0]["id"], "a")
        self.assertIn("槽 2", "\n".join(coverage_trend.describe(delta["coverage"], "a")))

    def test_canonical_ids_and_duplicate_variants(self):
        old, current = sample(), sample("generated", alias={"generated": "a"})
        delta = regression.compare(current, old, "incremental")["coverage"]["details"]
        self.assertFalse(any(row[k] for row in delta.values() for k in ("added", "removed", "changed")))
        repeated = current["coverageDetails"]["issues"]
        repeated.append(repeated[0])
        current["groups"]["unsupported"]["m:recipe"] = "3"
        delta = regression.compare(current, old, "incremental")["coverage"]
        self.assertEqual(len(delta["details"]["issues"]["changed"]), 1)
        self.assertEqual(delta["types"], [dict(type="m:recipe", before=2, after=3)])

    def test_legacy_or_incompatible_references_never_invent_ids(self):
        old = sample()
        old.pop("coverageDetails")
        old["groups"]["unsupported"]["m:recipe"] = "3"
        delta = regression.compare(sample(), old, "incremental")["coverage"]
        self.assertNotIn("details", delta)
        self.assertEqual((delta["before"], delta["total"]), (3, 2))
        old["groups"]["unsupported"]["m:recipe"] = "legacy"
        self.assertIn("warning", regression.compare(sample(), old, "incremental")["coverage"])
        bad = sample()
        bad["coverageDetails"]["inputs"][0]["slot"] = 0
        self.assertIn("warning", regression.compare(sample(), bad, "incremental")["coverage"])
        with self.assertRaises(ValueError):
            regression.compare(sample(), sample(source="live"), "incremental")

    @patch("builtins.print")
    def test_previous_failed_report_is_diagnostic_only(self, _):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            previous = folder / "previous"
            baseline = folder / "baseline"
            previous.mkdir()
            baseline.mkdir()
            now = sample()
            now["groups"]["dependency"]["new"] = "cycle"
            (folder / regression.FILE).write_text(json.dumps(now), "utf8")
            (baseline / regression.FILE).write_text(json.dumps(sample()), "utf8")
            for path, ref in [(folder, now), (previous, sample("previous"))]:
                report = dict(active=[], ignored=[], coverageReference=coverage_trend.reference(ref))
                (path / "cycle_report.json").write_text(json.dumps(report), "utf8")
            self.assertEqual(enforce([folder], None, previous, "red", mode="incremental", reference=baseline), 5)
            gate = json.loads((folder / "ci_trend.json").read_text("utf8"))
            trend = json.loads((folder / "cycle_trend.json").read_text("utf8"))
            self.assertEqual(gate["blocking"], {"dependency": ["new"]})
            self.assertFalse(gate["coverage"]["details"]["issues"]["added"])
            self.assertEqual(trend["coverage"]["details"]["issues"]["added"][0][0]["id"], "a")
            data = {"recipes": {}, "views": {"graph": {}}}
            ci = Report(data, reports={"gate": dict(blocked=True, trend=gate, cycles=trend)}).query("ci", None)
            self.assertEqual(ci["previous"], "red")
            self.assertEqual(ci["blocking"]["total"], 1)
            self.assertEqual(ci["recentCoverage"]["details"]["issues"]["added"]["total"], 1)
            self.assertIsNone(Report(data).query("ci", None)["blocked"])
