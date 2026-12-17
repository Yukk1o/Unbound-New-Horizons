import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from recipe_graph.packages.active import Packages
from recipe_graph.packages.cli import catalog, install
from recipe_graph.packages.manifest import LOCK, digest, load_lock, read, validate
from recipe_graph.paths import TOOL_DIR


SAMPLES = TOOL_DIR / "community"
RULES = SAMPLES / "rules/demo-metals/1.0.0/pack.json"
FORGE = SAMPLES / "extensions/demo-forge/1.0.0/pack.json"


class PackageTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.lock = self.root / LOCK

    def write(self, doc):
        path = self.root / "upload.json"
        path.write_text(json.dumps(doc), "utf8")
        return path

    def test_catalog_layout_and_nonexecutable_files(self):
        self.assertTrue({"demo-metals", "demo-forge"} <= {x["id"] for x in catalog(SAMPLES)})
        (self.root / "run.py").write_text("raise Exception", "utf8")
        with self.assertRaisesRegex(ValueError, "只接受"):
            catalog(self.root)
        (self.root / "run.py").unlink()
        shutil.copyfile(RULES, self.root / "pack.json")
        with self.assertRaisesRegex(ValueError, "应放在"):
            catalog(self.root)

    def test_immutable_pins_and_compatible_version_changes(self):
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            install(RULES, self.root, "0" * 64)
        self.assertFalse(self.lock.exists())
        data = read(RULES)
        install(RULES, self.root, expected=digest(data))
        before = self.lock.read_bytes()
        install(self.write(data), self.root)
        self.assertEqual(before, self.lock.read_bytes())
        for delta in ({"description": "modified"}, {"id": "other"}, {"version": "2.0.0"}):
            with self.assertRaises(ValueError):
                install(self.write({**data, **delta}), self.root)
            self.assertEqual(before, self.lock.read_bytes())
        install(self.write({**data, "version": "2.0.0"}), self.root, replace=True)
        self.assertEqual(Packages(self.lock).hashes["packages/demo-metals"]["version"], "2.0.0")
        with self.assertRaisesRegex(ValueError, "重复声明"):
            Packages(self.lock).bind({"demo_forge:stamping": ["other:press"]})
        self.lock.write_text(self.lock.read_text("utf8").replace("2.0.0", "2.0.1"), "utf8")
        with self.assertRaisesRegex(ValueError, "校验失败"):
            load_lock(self.lock)

    def test_only_declared_fields_and_namespaces(self):
        for patch in [{"whitelist": []}, {"schema": True}, {"sources": ["test:free"]}, {"version": "1.0"},
                      {"id": "../../bad"}, {"id": "con"}, {"targets": ["../x"]}, {"aliases": {"t:i": "<script>"}},
                      {"module": "p"}, {"recipe": {"js": "x"}}, {"machinesByType": {"n:t": []}}]:
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                validate({**read(RULES), **patch})
        for patch in [{"mod": "other"}, {"recipes": {}},
                      {"recipes": {"demo_forge:t": {"inputs": [], "outputs": ["test"]}}},
                      {"recipes": {"demo_forge:t": {"inputs": ["a"], "outputs": ["a"]}}}]:
            with self.assertRaises(ValueError):
                validate({**read(FORGE), **patch})
        source = self.write({})
        source.write_text('{"a":1,"a":2}', "utf8")
        with self.assertRaisesRegex(ValueError, "重复"):
            read(source)
        with self.assertRaisesRegex(ValueError, "超过"):
            read(source, 3)

    def test_unsupported_shapes_never_create_roots_or_balances(self):
        install(FORGE, self.root)
        provider = Packages(self.lock).modules["demo_forge"]
        kind = "demo_forge:stamping"
        raw = {"feed": {"tag": "demo:ore", "count": 2}, "product": "demo:ingot"}
        for diff in [{"conditions": []}, {"fuel": "n:coal"}, {"feed": []}, {"feed": {"item": "a:b", "count": False}},
                     {"product": "#bad:tag"}, {"product": {"item": "a:b", "chance": 0.5}}]:
            with self.subTest(diff=diff):
                row, = provider.variants("test", kind, {**raw, **diff}, None, None)
                self.assertFalse(row["outputs"] or row["ok"])
                self.assertFalse(provider.balance(kind, {**raw, **diff}, None))
        from recipe_graph.graph.recipes import parse_slot
        row, = provider.variants("test", kind, raw, parse_slot, list)
        self.assertEqual(row["inputs"][0]["count"], 2)
        self.assertEqual(row["inputs"][0]["raw"], ["#item:demo:ore"])
        seen = []
        self.assertTrue(provider.balance(kind, raw, lambda obj, out=False: seen.append((obj, out))))
        self.assertEqual(seen, [(raw["feed"], False), ("demo:ingot", True)])

    def cli(self, *args, code=0, env=None):
        clean = {k: v for k, v in os.environ.items() if not k.startswith(("RECIPE_CI_", "GITHUB_STEP_SUMMARY", "PYTHONPATH"))}
        result = subprocess.run([sys.executable, TOOL_DIR / "ci.py", *args], cwd=self.root,
                                env={**clean, "PYTHONUTF8": "1", **(env or {})}, timeout=60,
                                capture_output=True, encoding="utf8")
        self.assertEqual(result.returncode, code, result.stderr + result.stdout)
        return result

    def test_quickstart_and_regression_gate(self):
        out = self.root / "demo"
        self.cli("static", "--profile", TOOL_DIR / "examples/minimal/profile.json", "--out", out)
        self.assertFalse(read(out / "gate.json")["blocked"])
        self.assertIn("world", read(out / "recipe_graph.json")["snapshot"]["notScanned"])
        failed = self.root / "broken"
        self.cli("static", "--profile", TOOL_DIR / "examples/failing.json", "--out", failed,
                 "--mode", "incremental", "--baseline", out, code=5)
        verdict = read(failed / "gate.json")
        self.assertEqual(verdict["blocking"]["target"], ["demo:workbench"])
        self.assertTrue(verdict["blocking"]["dependency"])
        self.assertTrue((failed / "index.html").is_file())

    def test_effective_package_and_mod_selection(self):
        for path in [RULES, FORGE]:
            self.cli("packs", "import", path, "--into", self.root, env={"RECIPE_CI_PROFILE": "missing.json"})
        self.assertEqual(len(json.loads(self.cli("packs", "list", self.lock).stdout)), 2)
        base = self.root / "mini"
        shutil.copytree(TOOL_DIR / "examples/minimal", base)
        profile = read(base / "profile.json")
        profile.update(packages="../" + LOCK, mods=["demo_forge"])
        path = base / "profile.json"
        path.write_text(json.dumps(profile), "utf8")
        (base / "base/data/demo/recipe/stamping.json").write_text(json.dumps({
            "type": "demo_forge:stamping", "feed": {"item": "demo:plank", "count": 2},
            "product": {"id": "demo_forge:plate", "count": 3}}), "utf8")
        out = self.root / "report"
        self.cli("static", "--profile", path, "--out", out, code=5)
        graph = read(out / "recipe_graph.json")
        self.assertEqual(graph["health"]["extensions"], ["demo_forge"])
        self.assertIn("packages/demo-forge", graph["health"]["plugins"])
        self.assertIn("demo_forge:plate", graph["health"]["targets"])
        slots = graph["recipes"]["demo:stamping"]["inputs"]
        self.assertEqual(slots[0]["count"], 2)
        self.assertTrue(any(s.get("machine") and s["alts"] == ["demo_forge:press"] for s in slots))
        self.assertIn("示例铁板", (out / "index.html").read_text("utf8"))
        alternate = {**read(RULES), "version": "1.0.1"}
        install(self.write(alternate), self.root, replace=True)
        self.assertIn("锁文件不一致", self.cli("render", "--profile", path, "--out", out, code=1).stderr)
        path.write_text(json.dumps({**profile, "mods": []}), "utf8")
        self.cli("static", "--profile", path, "--out", out, code=5)
        self.assertNotIn("demo:stamping", read(out / "recipe_graph.json")["recipes"])

    def test_bad_datapack_is_not_silently_ignored(self):
        base = self.root / "mini"
        shutil.copytree(TOOL_DIR / "examples/minimal", base)
        path = base / "base/data/demo/recipe/planks.json"
        for doc in ({"type": "demo:test", "neoforge:conditions": []}, {}, []):
            path.write_text(json.dumps(doc), "utf8")
            self.cli("collect", "--profile", base / "profile.json", "--out", self.root / "bad", code=1)
