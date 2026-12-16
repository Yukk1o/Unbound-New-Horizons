"""Exercise a synthetic pack with no access to the default profile's inputs."""
import gzip
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from recipe_graph.adapters import resolve
from recipe_graph.paths import TOOL_DIR, export_name


class ProfileTests(unittest.TestCase):
    def test_no_implicit_pack_rules(self):
        rules, probe = resolve({})
        self.assertIsNone(probe)
        self.assertFalse(rules.energy_pools or rules.defaults or rules.compat or rules.mirror)
        with self.assertRaises(ValueError):
            resolve({"interactionProbe": "missing"})
        with self.assertRaises(ValueError):
            resolve({"adapter": "missing"})
        for name in ["../other.json", "mods.json", "folder/result.json", "x.txt"]:
            with self.assertRaises(ValueError):
                export_name({"exportFile": name})

    def test_separate_render(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "out"
            data = root / "snapshots"
            out.mkdir()
            data.mkdir()
            profile = dict(name="Demo Pack", adapter="generic", minecraft="1.21.1", neoforge="21.1.267",
                           release=dict(url="https://example.invalid/example.zip", sha256="0"*64),
                           snapshots="snapshots", exportFile="sample.json", serverConfigs=[],
                           graph="graph.json", audit="audit.json", machines="workshops.json",
                           questRules="rules.json", scenario=None, whitelist="allow.json")
            tags = {"item": {}, "fluid": {}}
            record = {"id": "demo:part", "type": "demo:grid",
                      "json": {"pattern": ["AAA"], "key": {"A": {"item": "demo:ore"}},
                               "result": {"id": "demo:part"}}}
            files = {
                "custom.json": profile,
                "graph.json": {"targets": ["demo:part"], "checkMachines": True},
                "workshops.json": {"craftingTypes": {"shaped": ["demo:grid"]}},
                "audit.json": {"progression": {}, "yield": {}},
                "rules.json": {"checks": []}, "allow.json": [],
                "snapshots/quests.json": {"quests": {}, "chapters": {}},
                "out/sample.json": {"recipes": [record], "tags": tags, "mobDrops": {"items": {}}},
                "out/tags_final.json": tags,
            }
            for path, obj in files.items():
                (root / path).write_text(json.dumps(obj), "utf8")
            for name, obj in [("spawns", {}), ("names", {"zh_cn": {}, "en_us": {}})]:
                with gzip.open(data / (name + ".json.gz"), "wt") as stream:
                    json.dump(obj, stream)
            result = subprocess.run(
                [sys.executable, TOOL_DIR / "ci.py", "render", "--out", out],
                cwd=root, env=dict(os.environ, RECIPE_CI_PROFILE=str(root / "custom.json"),
                                   PYTHONUTF8="1", GITHUB_STEP_SUMMARY=str(root / "summary.md")),
                capture_output=True, encoding="utf8",
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            graph = json.loads((out / "recipe_graph.json").read_text("utf8"))
            slots = graph["recipes"]["demo:part"]["inputs"]
            self.assertTrue(any(s.get("machine") and "minecraft:crafting_table" in s["alts"] for s in slots))
            self.assertIn('"pack":"Demo Pack"', (out / "index.html").read_text("utf8"))
