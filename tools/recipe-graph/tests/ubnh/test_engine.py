"""The pack, the offline worker and the GitHub action must use one reviewed engine."""
import hashlib
from importlib.util import module_from_spec, spec_from_file_location
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile


TOOL = Path(__file__).resolve().parents[2]
spec = spec_from_file_location("ubnh_launcher", TOOL / "scope_engine.py")
launcher = module_from_spec(spec)
spec.loader.exec_module(launcher)


class EngineTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.archive = self.folder / "ModpackScope-1.2.3.zip"
        self.cache = self.folder / "cache"
        with ZipFile(self.archive, "w") as bundle:
            bundle.comment = b"a" * 40
            for filename in ("ci.py", "modpackscope.py", "recipe_graph/paths.py"):
                bundle.writestr("ModpackScope-1.2.3/" + filename, "")
        self.pin = dict(version="v1.2.3", revision="a" * 40, sha256=self.digest())

    def digest(self):
        return hashlib.sha256(self.archive.read_bytes()).hexdigest()

    def test_action_uses_pinned_revision(self):
        pin = launcher.PROJECT["engine"]
        workflow = (TOOL.parents[1] / ".github/workflows/recipe-graph.yml").read_text("utf8")
        self.assertIn(f"uses: Yukk1o/ModpackScope@{pin['revision']} # {pin['version']}", workflow)
        self.assertIn("profile: tools/recipe-graph/" + launcher.PROJECT["profile"], workflow)
        self.assertIn("adapter: tools/recipe-graph/" + launcher.PROJECT["adapters"]["ubnh"], workflow)

    def test_offline_archive_and_cache_never_download(self):
        with patch.object(launcher, "urlopen", side_effect=AssertionError("unexpected network")):
            root = launcher.install(self.pin, self.cache, self.folder)
            self.assertEqual(root, launcher.install(self.pin, self.cache))
            self.assertTrue((root / "recipe_graph/paths.py").exists())
            with self.assertRaisesRegex(ValueError, "缓存版本"):
                launcher.install(dict(self.pin, revision="b" * 40), self.cache)

    def test_unexpected_archive_or_revision_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            launcher.install(dict(self.pin, sha256="0" * 64), self.cache, self.archive)
        with self.assertRaisesRegex(ValueError, "提交"):
            launcher.install(dict(self.pin, revision="0" * 40), self.cache, self.archive)
        self.assertFalse(list(self.cache.iterdir()))

    def test_archive_must_be_confined_to_release_folder(self):
        with ZipFile(self.archive, "a") as bundle:
            bundle.writestr("ModpackScope-1.2.3/../outside", "unexpected")
        with self.assertRaisesRegex(ValueError, "发行包路径"):
            launcher.install(dict(self.pin, sha256=self.digest()), self.cache, self.archive)
        self.assertFalse(list(self.cache.iterdir()))

    def test_public_api_fallback_still_checks_archive(self):
        meta = json.dumps({"assets": [{"name": self.archive.name, "id": 5}]}).encode()
        responses = [TimeoutError(), io.BytesIO(meta), io.BytesIO(b"bad")]
        with patch.object(launcher, "urlopen", side_effect=responses) as fetch, patch("sys.stderr", io.StringIO()):
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                launcher.install(self.pin, self.cache)
        self.assertTrue(fetch.call_args.args[0].full_url.endswith("/assets/5"))
        self.assertFalse(list(self.cache.iterdir()))

    def test_engine_cannot_resolve_to_the_launcher(self):
        with self.assertRaisesRegex(ValueError, "引擎目录"):
            launcher.entry(TOOL)
