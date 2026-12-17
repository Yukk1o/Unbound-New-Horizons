import copy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from recipe_graph.checks import first_copy
from recipe_graph.checks.cycle_gate import upgrade_control
from recipe_graph.graph import scan_plan
from recipe_graph.reporting.diagnose import Report
from recipe_graph.runtime.graph_diff import membership_changes, paired_scans
from recipe_graph.server import ci_server


def fixture():
    def slot(*ids, **kw):
        return dict(alts=list(ids), **kw)

    rows = {
        "loop_a": [slot("x:b"), slot("x:ore1", "x:ore2"), slot("x:ok", "x:skip"),
                   slot("@built/x:forge", machine=True)],
        "loop_b": [slot("x:a")],
        "forge": [slot("x:hammer", tool=True), slot("fluid:x:water"), slot("chem:x:acid")],
        "extract": [slot("x:press", machine=True), slot(raw=["#x:missing"])],
        "blocked": [slot("x:forbidden")],
        "off": [slot("x:inactive")],
        "press": [slot("x:b")],
        "portal": [slot("x:ship1", "x:ship2")],
    }
    recipes = {rid: dict(id=rid, type="x:craft", inputs=slots) for rid, slots in rows.items()}
    recipes["blocked"]["blockedReason"] = "unknown mechanism"
    return dict(recipes=recipes, routes={"x:ok": {}}, solver=dict(inactive=["off", "blocked"]),
                producers={"x:a": ["loop_a"], "x:b": ["loop_b"], "@built/x:forge": ["forge"],
                           "x:ore1": ["extract", "blocked", "off"], "x:press": ["press"],
                           "@dim/x:home": ["portal"]})


class ScanPlanTests(unittest.TestCase):
    def test_all_missing_alternatives_machines_and_tools_without_seeding(self):
        graph = fixture()
        original = copy.deepcopy(graph)
        plan = scan_plan.build(graph, ["@dim/x:home", "x:ok"])
        self.assertEqual(plan["members"], ["x:a", "x:b"])
        self.assertEqual(plan["targets"], sorted({"x:a", "x:b", "x:ore1", "x:ore2", "x:hammer", "x:ok",
                                                  "x:press", "x:ship1", "x:ship2"}))
        self.assertEqual([s["item"] for s in scan_plan.trace(plan, "x:press")], ["x:a", "x:ore1", "x:press"])
        self.assertEqual(plan["nodes"]["x:press"]["role"], "machine")
        self.assertEqual(plan["nodes"]["x:hammer"]["role"], "tool")
        self.assertEqual(plan["nodes"]["x:ship2"]["role"], "travel")
        self.assertEqual(plan["nodes"]["x:ore2"]["alternatives"], 2)
        self.assertEqual(plan["gaps"], [dict(item="x:ore1", recipe="extract", slot=2, raw=["#x:missing"])])
        self.assertEqual(graph, original)
        graph["routes"]["x:b"] = {}
        self.assertFalse(scan_plan.build(graph)["targets"])

    def test_server_refreshes_plan_before_combining_probe_targets(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp)
            def analyze(args):
                self.assertIn(str(path / ci_server.EXPORT_FILE), args)
                Path(args[args.index("--scan-plan") + 1]).write_text(json.dumps(scan_plan.build(fixture())), "utf8")
            (path / "probe_plan.json").write_text("stale", "utf8")
            targets = {"x:conflict"}
            with patch("recipe_graph.analysis.main", side_effect=analyze), \
                 patch.object(ci_server, "load", return_value={"graph": "graph.json", "audit": "audit.json"}):
                selected = ci_server.plan_targets(path, targets)
            self.assertEqual(targets, set(selected["targets"]) | {"x:conflict"})
            self.assertIn("x:hammer", targets)
            self.assertEqual(selected["groups"], 1)

    @staticmethod
    def server():
        return dict(targets=["x:a"], loot=dict(checked=2, hits=[],
                    index=dict(version=1, checked=2, items={"x:b": ["x:table"]})),
                    structureScan=dict(checked=1, targets=["x:a"], hits=[], index=dict(
                        version=1, checked=1, templates=["x:ruin"], block={"x:b": [0.0]}, inventory={})))

    def test_bound_indexes_cover_runtime_only_items_including_integral_rhino_indexes(self):
        plan = dict(targets=["x:a", "x:b", "x:c"])
        server = self.server()
        scan_plan.supplement(plan, server, True)
        self.assertEqual(server["supplemented"], ["x:b", "x:c"])
        self.assertEqual(server["structureScan"]["hits"], [dict(template="x:ruin", item="x:b", kind="block")])
        self.assertEqual(server["loot"]["hits"], [dict(table="x:table", item="x:b")])
        self.assertNotIn("index", server["loot"])
        graph = dict(health=dict(interactions=dict(server=server), firstProbes=plan["targets"]), routes={}, producers={})
        result = first_copy.collect(graph, {"book": {"quests": {}}})
        self.assertEqual(result["x:b"]["sourceScan"]["status"], "HIT")
        self.assertEqual(result["x:c"]["sourceScan"]["status"], "NO_HIT")
        groups = [dict(kind="dependency", inputs=["x:a", "x:b", "x:c", "@built/x:forge"])]
        info = scan_plan.overview(plan, server, groups, result)
        self.assertEqual(info["cycleStatusCounts"], {"HIT": 1, "NO_HIT": 2})
        self.assertEqual(info["targeted"], 3)
        report = Report(dict(recipes={}, views=dict(graph={}), questReport=dict(firstCopy=result, scanCoverage=info)), 1)
        self.assertEqual(report.query("scan", "no_hit")["items"]["total"], 2)
        self.assertEqual(report.query("scan", "hit")["items"]["rows"][0]["item"], "x:b")
        with self.assertRaises(ValueError):
            report.query("scan", "unknown")

    def test_no_negative_confirmation_from_stale_failed_or_truncated_index(self):
        for condition in ("unbound", "failed", "missing", "count", -1, True, 0.1, 1, "0"):
            server = self.server()
            scan = server["structureScan"]
            if condition == "failed":
                scan["failed"] = ["bad"]
            elif condition == "missing":
                del server["loot"]["index"]
            elif condition == "count":
                scan["checked"] = 2
            else:
                scan["index"]["block"]["x:b"] = [condition]
            plan = dict(targets=["x:b"])
            scan_plan.supplement(plan, server, condition != "unbound")
            self.assertEqual(server["targets"], ["x:a"])
            self.assertEqual(server["loot"]["hits"], [])
            self.assertEqual(scan_plan.overview(plan, server, [])["unscanned"], ["x:b"])

    def test_pair_uses_one_bound_snapshot_and_the_final_members_of_each_graph(self):
        def doc(*members):
            return dict(health={}, runtime={}, questReport=dict(cycleMembers={"group": list(members)}))
        static, live = doc("x:a", "@dim/x:b"), doc("x:a", "x:b")
        server = self.server()
        self.assertFalse(paired_scans(static, live, server, None))
        server["codecSnapshot"] = "bound"
        self.assertFalse(paired_scans(static, live, server, "other"))
        rows = paired_scans(static, live, server, "bound")
        self.assertEqual(rows["static"]["targeted"], 1)
        self.assertEqual(rows["static"]["missing"], [])
        self.assertEqual(rows["runtime"]["missing"], ["x:b"])
        live["runtime"]["probeWarning"] = "重复实测"
        self.assertFalse(paired_scans(static, live, server, "bound"))

    def test_status_requires_positive_evidence_not_just_a_missing_route(self):
        check = dict(structureScan=None, loot=None, selfDrops=0, status="BLOCKED", observations=[],
                     sources=[dict(recipe="r", inactive=True)], containers=[])
        def status():
            return first_copy.source_scan("x:b", check, {})["status"]
        self.assertEqual(status(), "UNSCANNED")
        check["loot"] = []
        self.assertEqual(status(), "INCOMPLETE")
        check["structureScan"] = dict(checked=1, failed=0, error=None, hits=[])
        self.assertEqual(status(), "NO_HIT")
        check["loot"] = [dict(table="x:blocks/b")]
        check["selfDrops"] = 1
        self.assertEqual(status(), "HIT")
        check["confirmedSelfDrops"] = 1
        self.assertEqual(status(), "SELF_ONLY")
        check["observations"] = [dict(observed=True, recipe="other", status="BLOCKED")]
        self.assertEqual(status(), "SELF_ONLY")
        check["observations"][0]["recipe"] = "r"
        self.assertEqual(status(), "BLOCKED")
        check["containers"] = [dict(recipe="chest")]
        self.assertEqual(status(), "CONDITIONAL")

    def test_group_shrink_is_separate_from_reachability(self):
        graph = fixture()
        graph["health"] = dict(upgradeTrials=[dict(recipe="upgrade", verified=True)])
        graph["recipes"]["upgrade"] = dict(inputs=[dict(alts=["x:external"])])
        graph["producers"]["x:b"].append("upgrade")
        control = upgrade_control(graph)
        self.assertIn(["x:a", "x:b"], control["members"])
        qa = dict(cycleMembers={"a": ["x:a", "x:b", "x:c", "x:d"]})
        qb = dict(cycleMembers={"b": ["x:a"]}, upgradeControl=control)
        row, = membership_changes(qa, qb, {"x:c": {}}, {"x:b", "x:c"}, {"upgrade"})
        self.assertEqual(row["removedUnreachable"], ["x:b"])
        self.assertEqual(row["removedReachable"], ["x:c"])
        self.assertEqual(row["removedUnknown"], ["x:d"])
        self.assertFalse(row["reproducedWithoutUpgrades"])
        qa["cycleMembers"]["a"] = ["x:a", "x:b"]
        row, = membership_changes(qa, qb, {}, {"x:b"}, {"upgrade"})
        self.assertTrue(row["reproducedWithoutUpgrades"])
