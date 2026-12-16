import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from ci_server import install_mods, run
from runtime_diff import compare, report


def recipe(key, value=1, **extra):
    return dict(id=key, type="a:mix", json={"count": value}, **extra)


def snapshot(*recipes):
    return dict(meta=dict(exportedAt="2026-12-16T00:00:00Z", format=2, source="runtime", recipeCount=len(recipes),
                          encodedCount=len(recipes)), recipes=recipes, tags={"item": {"a:x": ["a:y"]}})


def jar(mid):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("META-INF/neoforge.mods.toml", f'[[mods]]\nmodId="{mid}"')
    return buf.getvalue()


class RuntimeTests(unittest.TestCase):
    def test_diff(self):
        a = snapshot(recipe("changed"), recipe("same"), recipe("gone", 3), recipe("auto", auto_id=True),
                     recipe("auto2", auto_id=True), recipe("bad"))
        a["tags"]["item"]["a:x"] = ["a:z"]
        b = snapshot(recipe("changed", 2), recipe("same"), recipe("generated"), recipe("new", 4),
                     {"id": "bad", "fallback": {}})
        diff = compare(a, b)
        self.assertEqual(diff["unchanged"], 1)
        self.assertEqual(diff["changed"][0]["fields"], ["count"])
        self.assertEqual(diff["unverified"], ["bad"])
        self.assertEqual(diff["runtimeOnly"], ["new"])
        self.assertEqual(diff["staticOnly"], ["auto2", "gone"])
        self.assertEqual(diff["tags"]["item"]["a:x"]["added"], ["a:y"])
        self.assertEqual(diff["skippedTags"], ["fluid", "chemical"])

    def test_missing_or_incomplete(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            doc = snapshot(recipe("one"))
            report(doc, root, root)
            output = root / "runtime_diff.json"
            self.assertEqual(json.loads(output.read_text("utf8"))["status"], "missing")
            doc["meta"]["holderCount"] = 2
            raw = root / "input.json"
            raw.write_text(json.dumps(doc))
            report(doc, root, root, raw)
            self.assertEqual(json.loads(output.read_text("utf8"))["status"], "invalid")

    def test_replacement_by_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "patched.jar").write_bytes(jar("replace_me"))
            with zipfile.ZipFile(io.BytesIO(), "w") as z:
                z.writestr("overrides/mods/original.jar", jar("replace_me"))
                z.writestr("overrides/mods/client.jar", jar("sodium"))
                z.writestr("overrides/mods/keep.jar", jar("retained"))
                install_mods(z, root, root / "mods")
            self.assertEqual(sorted(x.name for x in (root / "mods").iterdir()), ["keep.jar", "patched.jar"])

    def test_server_lifecycle(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {}, clear=True), patch("ci_server.subprocess.Popen") as popen:
            base = Path(tmp)
            with self.assertRaises(SystemExit):
                run(base)
            popen.assert_not_called()
            os.environ["MINECRAFT_EULA"] = "true"
            proc = popen.return_value
            proc.returncode = 0
            def running():
                dest = base / "kubejs/exported/ubnh_recipes.json"
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(json.dumps(snapshot(recipe("x"))))
                return None
            proc.poll.side_effect = running
            run(base)
            proc.communicate.assert_called_once_with("stop\n", timeout=90)
            with self.assertRaises(ValueError):
                run(base)
