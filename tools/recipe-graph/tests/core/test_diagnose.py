import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from recipe_graph.paths import TOOL_DIR
from recipe_graph.reporting.diagnose import Report, SCHEMA


class DiagnoseTests(unittest.TestCase):
    def setUp(self):
        self.data = {
            "recipes": {
                "make": ["demo:make", [[["a", "b"], ["#item:demo:input"], 2, None, False, False],
                                       [["machine"], ["machine"], 1, None, True, False]], ["out"], {}, {}, 1],
                "loop": ["demo:make", [[["out"], ["out"], 1, None, False, False]], ["machine"], {}, {}, 1],
            },
            "views": {"graph": {"b": None}},
            "names": {"zh_cn": {"out": "合成器"}},
            "diagnostics": {"snapshot": {"source": "runtime"}, "phases": {"b": 3}, "chosen": {},
                            "origins": {"raw": {"file": "server_scripts/example.js"}}, "sources": {"make": "raw"}},
            "questReport": {"cycleGate": [{"id": "cycle", "path": ["machine"], "steps": [], "verification": "check"}],
                            "cycleMembers": {"cycle": ["machine", "out"]}},
        }

    def test_first_source_evidence_is_separate_from_main_route(self):
        cold = {"causes": {"b": ["make"]}, "firstSources": {"b": {"notes": ["test"]}}}
        self.data["questReport"]["audit"] = {"conflictImpact": {"coldStart": cold}}
        item = Report(self.data).query("item", "b")
        self.assertTrue(item["reachable"])
        self.assertEqual(item["coldStartLoss"], ["make"])
        self.assertEqual(item["firstSourceEvidence"]["notes"], ["test"])
        self.assertIsNone(Report(self.data).item("out")["firstSourceEvidence"])

    def test_trades_are_searchable_without_granting_reachability(self):
        self.assertIsNone(Report(self.data).item("b")["tradeOffers"])
        offer = {"merchant": "pack:smith", "result": ["sale", 2], "costs": [["b", 1]]}
        self.data["health"] = {"interactions": {"server": {"trades": {"offers": [offer]}}}}
        report = Report(self.data)
        self.assertEqual(report.item("b")["tradeOffers"]["total"], 0)
        sale = report.item("sale")
        self.assertFalse(sale["reachable"])
        self.assertEqual(sale["tradeOffers"]["rows"], [offer])

    def test_alternative_and_machine(self):
        item = Report(self.data).query("item", "out")
        self.assertEqual(item["cycles"], ["cycle"])
        make = item["producers"]["rows"][0]
        self.assertEqual(make["missingSlots"], [2])
        self.assertEqual(make["inputs"][0]["witness"], "b")
        self.assertEqual(make["origin"]["file"], "server_scripts/example.js")
        self.assertEqual(Report(self.data).item("b")["phase"], "pending_drop")

    def test_trace_stops_on_cycles_and_limits(self):
        trace = Report(self.data).trace("out")
        self.assertEqual([x["id"] for x in trace["nodes"]], ["out", "machine"])
        self.assertEqual(Report(self.data, 1).trace("out")["queued"], 1)
        self.assertEqual(Report(self.data, 1, 1).query("cycle", "cycle")["members"]["rows"], ["out"])
        self.data.pop("diagnostics")
        with self.assertRaises(ValueError):
            Report(self.data).trace("b")

    def test_cli_returns_json_and_ignores_script(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp, "index.html")
            p.write_text('<script id="data" type="application/json">' + json.dumps(self.data)
                         + '</script><script>throw Error()</script>', "utf8")

            def call(*args):
                run = subprocess.run([sys.executable, TOOL_DIR / "ci.py", "run", "diagnose", *args,
                                      "--out", tmp], capture_output=True)
                doc = json.loads(run.stdout)
                self.assertEqual(doc["schema"], SCHEMA)
                return run.returncode, doc

            rc, doc = call("search", "合成器")
            self.assertEqual(rc, 0)
            self.assertEqual(doc["result"]["rows"][0]["id"], "out")
            rc, doc = call("item", "missing")
            self.assertEqual(rc, 2)
            self.assertIn("error", doc)
            p.write_text("missing", "utf8")
            self.assertEqual(call("summary")[0], 2)
