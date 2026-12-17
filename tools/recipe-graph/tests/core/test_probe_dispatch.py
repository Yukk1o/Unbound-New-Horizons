"""The Python planner and the disposable server must agree on supported probes."""
import json
import subprocess
import unittest
from unittest.mock import patch

from recipe_graph.checks.conflicts import sample, samples
from recipe_graph.checks.conflict_probe import observation
from recipe_graph.server.probes import bind_conflicts, common


class DispatchTests(unittest.TestCase):
    def test_only_supported_pair_is_a_sample(self):
        row = dict(inputs=["ore"], width=0, counts=[1, 1], overlap="exact",
                   recipes=["a", "b"], outputs=[["x", 1], ["y", 1]])
        for domain in ("unknown:crushing", "mekanism:enriching", "minecraft:smelting", "mmcr:press"):
            candidate = dict(row, domain=domain)
            self.assertIsNone(sample(candidate))
            fake = dict(domain=domain, grid=["ore"], width=1, count=1, matches=["a", "b"],
                        selected="a", output=["x", 1])
            self.assertEqual(observation(candidate, [fake])["status"], "UNVERIFIED")
        self.assertIsNone(sample(dict(row, domain="unknown:press", process={})))

    def test_explicitly_disabled_mod_never_dispatches(self):
        records = [dict(id=key, type="mekanism:crushing", json={"input": {"item": "ore"}, "output": key})
                   for key in ("alpha", "beta")]
        self.assertEqual(samples(records, {}, enabled=[]), [])
        self.assertEqual(len(samples(records, {}, enabled=["mekanism"])), 1)
        script = bind_conflicts(common("conflict"), [], {"extensions": ["mmcr"]}, {})
        self.assertIn("cn.howxu.mmcr", script)
        self.assertNotIn("mekanism.common", script)
        self.assertNotIn("com.lowdragmc", script)
        self.assertNotIn("rgMBDSearch", script)

    def test_unknown_domains_never_hit_a_java_matcher(self):
        cases = [dict(domain=d, grid=["ore"], count=1, width=1)
                 for d in ("example:crushing", "mekanism:smelting", "mekanism:crushing")]
        cases.extend(dict(domain=d, materials=["ore"], amounts=[1], energy=0)
                     for d in ("pack:press", "mbd2:", "mmcr:press"))
        script = bind_conflicts(common("conflict"), cases, {"extensions": ["mekanism", "mbd2", "mmcr"]}, {})
        script = script.replace("__CONFLICT_CASES__", json.dumps(cases))
        # Populate the manager only with the lookup stub. A Java call is a test failure.
        script += """
        var Platform = {isLoaded: function(id) {return id==='mbd2'}}
        var javaCalls = 0, Java = {loadClass: function() {javaCalls++}}
        var report = {}
        rgConflicts({overworld:function(){}, getRecipeManager:function(){}}, report)
        if (javaCalls || !report.conflicts.every(c=>c.error && c.error.includes('No '))) process.exit(1)
        """
        result = subprocess.run(["node", "-"], input=script, capture_output=True, encoding="utf8")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_cap_limits_experiments_only(self):
        rows = [dict(domain="minecraft:crafting", inputs=[f"material{i}"], counts=[1, 1],
                     width=1, overlap="exact", outputs=[[f"result{i}", 1], ["other", 1]]) for i in range(514)]
        targets = set()
        with patch("recipe_graph.checks.conflicts.scan", return_value=(rows, {})):
            self.assertEqual(len(samples([], {}, targets=targets)), 512)
        self.assertIn("result513", targets)
