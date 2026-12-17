"""Exercise real metadata discovery in fresh processes, without installing code."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from recipe_graph.paths import TOOL_DIR


class PluginTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("RECIPE_CI_")}
        self.env.update(PYTHONPATH=os.pathsep.join(map(str, (self.root, TOOL_DIR))), PYTHONUTF8="1",
                        RECIPE_CI_PROFILE=str(self.root / "profile.json"))
        self.write("profile.json", '{"plugins": "untrusted.json"}')
        self.write("press_extension.py", "from pathlib import Path\nPath('marker').touch()\n" +
                   (TOOL_DIR / "examples/press-plugin/demo_press/__init__.py").read_text("utf8"))
        self.write("demo_adapter.py", "from recipe_graph.adapters import Adapter\n"
                   "PACK_ID='sample'\nPLUGIN_API=1\nRULES=Adapter(energy_pools={'sample:energy'})")
        self.dist("recipe_demo", "demo_press = press_extension")

    def write(self, name, content):
        path = self.root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(content, "utf8")

    def dist(self, name, spec):
        folder = name + "-1.0.dist-info/"
        self.write(folder + "METADATA", f"Metadata-Version: 2.1\nName: {name}\nVersion: 1.0\n")
        self.write(folder + "entry_points.txt", f"[recipe_graph.extensions]\n{spec}\n"
                   "[recipe_graph.adapters]\nsample = demo_adapter\n")

    def call(self, *args, ok=True):
        r = subprocess.run([sys.executable, *args], env=self.env, cwd=self.root,
                           capture_output=True, encoding="utf8", timeout=30)
        self.assertEqual(r.returncode == 0, ok, r.stderr + r.stdout)
        return r.stdout if ok else r.stderr

    def cli(self, *args, ok=True):
        out = self.call(TOOL_DIR / "ci.py", "plugins", *args, ok=ok)
        return json.loads(out) if ok else out

    def lock(self):
        result = self.cli("lock", "--extension", "demo_press", "--adapter", "sample", "--out", "plugins.json")
        self.env["RECIPE_CI_PLUGINS"] = str(self.root / "plugins.json")
        return result

    def test_explicit_lazy_activation(self):
        self.assertIn("demo_press", {p["name"] for p in self.cli("list")["extensions"]})
        self.call("-c", "from recipe_graph.extensions import select; assert not select({'demo_press':{}})")
        self.assertEqual(self.lock()["extensions"]["demo_press"]["version"], "1.0")
        self.assertEqual(self.cli("check", "plugins.json")["adapters"], ["sample"])
        self.call("-c", """from recipe_graph.extensions import activate, for_type, infer_codecs, select
activate(select({'other':{}}))
assert for_type('demo_press:press') is None
from recipe_graph.reporting.display import build
assert 'demo_press:press' not in build({'health':{'extensions':['demo_press']}})['zh_cn']['labels']
assert not infer_codecs([{'type':'demo_press:press'}])""")
        self.write("profile.json", '{"adapter":"sample"}')
        self.call("-c", "from recipe_graph.adapters import ACTIVE; assert 'sample:energy' in ACTIVE.energy_pools")
        self.assertFalse((self.root / "marker").exists())
        self.call("-c", """from recipe_graph.extensions import load, activate
from pathlib import Path
from recipe_graph.graph.recipes import normalize_all
from recipe_graph.checks.yield_check import balances
enabled=load(Path('.'), {'extensions':['demo_press']})
rec={'id':'test:recipe','type':'demo_press:press','json':{'feed':'test:iron','product':'test:plate'}}
r=normalize_all([rec],{},enabled=enabled)[0][0]
assert r['inputs'][0]['alts']==['test:iron'] and r['outputs']==['test:plate'], r
assert balances(rec, {}, enabled=enabled)[1]['test:plate']==1
from recipe_graph.reporting.display import build
view=build({'health':{'extensions':list(enabled),'plugins':activate(enabled)}})
assert view['en_us']['labels']['demo_press:press']=='Demo pressing'
assert set(activate(enabled))=={'adapters/sample','extensions/demo_press'}""")
        self.assertTrue((self.root / "marker").exists())
        self.assertIn("插件与当前锁文件不一致",
                      self.call("-c", "from recipe_graph.extensions import activate; activate(['demo_press'],{})", ok=False))

    def test_bad_environment_does_not_execute_code(self):
        doc = self.lock()
        doc["extensions"]["demo_press"]["version"] = "0.8"
        self.write("plugins.json", json.dumps(doc))
        self.assertIn("不一致", self.cli("check", "plugins.json", ok=False))
        self.write("plugins.json", '{"api":1,"api":1}')
        self.assertIn("重复", self.cli("check", "plugins.json", ok=False))
        self.dist("extra", "demo_press = press_extension")
        self.assertIn("重名", self.cli("lock", "--extension", "demo_press", "--out", "other.json", ok=False))
        self.assertFalse((self.root / "marker").exists())

    def test_wrong_api_or_identity_and_builtin_collisions(self):
        self.lock()
        self.write("press_extension.py", "MOD_ID='wrong'\nPLUGIN_API=9\n")
        self.assertIn("PLUGIN_API", self.call("-c", "from recipe_graph.extensions import load;"
                      "from pathlib import Path; load(Path('.'), {'extensions':['demo_press']})", ok=False))
        self.dist("extra", "ae2 = press_extension")
        self.cli("lock", "--extension", "ae2", "--out", "bad.json")
        self.env["RECIPE_CI_PLUGINS"] = str(self.root / "bad.json")
        self.assertIn("重复注册", self.call("-c", "import recipe_graph.extensions", ok=False))

    def test_managers_ignore_project_and_do_not_activate_adapters(self):
        self.env["RECIPE_CI_PROFILE"] = str(self.root / "missing-profile.json")
        self.assertIn("extensions", self.cli("list"))
        self.dist("wrong", "bad = module:callable")
        self.assertIn("Python 模块", self.cli("lock", "--extension", "bad", "--out", "bad.json", ok=False))
