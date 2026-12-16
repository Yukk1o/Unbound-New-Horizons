import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from recipe_graph.checks.cycle_gate import enforce
from recipe_graph.checks.regression import FILE, compare, snapshot


def build(source="live", target=True):
    cycles = {"active": [{"kind": "dependency", "id": "old", "item": "sample"}]}
    audit = {"active": [{"kind": "conflict", "id": "pair", "item": "part", "probe": {"status": "CONFIRMED"}}]}
    return snapshot(source, {"goal": target}, cycles, audit, {}, {})


class RegressionTests(unittest.TestCase):
    def test_existing_errors_remain_visible(self):
        old = build(target=False)
        self.assertEqual(compare(old, old, "incremental")["blocking"], {})
        self.assertEqual(set(compare(old, None, "strict")["blocking"]), {"dependency", "confirmed", "target"})

    def test_yield_loop_is_only_a_strict_failure(self):
        old = build()
        current = copy.deepcopy(old)
        current["groups"]["cycle"]["gain"] = "ore"
        self.assertEqual(compare(current, old, "incremental")["blocking"], {})
        self.assertEqual(compare(current, old, "strict")["blocking"]["cycle"], ["gain"])

    def test_new_issues_and_target_loss(self):
        old = build()
        now = build(target=False)
        for k in now["groups"]:
            if k != "target":
                now["groups"][k]["new"] = "x"
        now["targets"]["new"] = False
        now["groups"]["target"]["new"] = "new"
        result = compare(now, old, "incremental")
        self.assertEqual(result["blocking"], {"dependency": ["new"], "confirmed": ["new"],
                                              "quest_cycle": ["new"], "target": ["goal"]})
        self.assertEqual(result["changes"]["ratio"]["added"], ["new"])
        self.assertEqual(result["changes"]["dependency"]["retained"], ["old"])

    def test_static_overlap_and_invalid_baselines(self):
        static = build("static")
        self.assertEqual(static["groups"]["confirmed"], {})
        self.assertEqual(static["groups"]["conflict"], {"pair": "part"})
        for bad in (None, {}, build(), dict(static, pack="other"), dict(static, version=0)):
            with self.assertRaises(ValueError):
                compare(static, bad, "incremental")

    @patch("recipe_graph.checks.cycle_gate.PROBE", None)
    @patch("builtins.print")
    def test_failed_trend_is_not_the_gate_reference(self, _):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            good, prior = folder / "good", folder / "prior"
            good.mkdir()
            prior.mkdir()
            seed = build()
            current = copy.deepcopy(seed)
            current["groups"]["dependency"]["new"] = "next"
            (good / FILE).write_text(json.dumps(seed), "utf8")
            (folder / FILE).write_text(json.dumps(current), "utf8")
            report = {"active": [], "ignored": []}
            for path in (prior, folder):
                (path / "cycle_report.json").write_text(json.dumps(report), "utf8")
            for _ in range(2):
                self.assertEqual(enforce([folder], None, prior, mode="incremental", reference=good), 5)
            self.assertEqual(json.loads((good / FILE).read_text("utf8")), seed)
            (folder / FILE).write_text(json.dumps(seed), "utf8")
            self.assertEqual(enforce([folder], None, prior, mode="incremental", reference=good), 0)
            self.assertTrue((folder / "ci_trend.md").is_file())
