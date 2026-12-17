"""Test data boundaries, the actual offline name resolver and legacy profile support."""
import gzip
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from recipe_graph.adapters import Adapter
from recipe_graph.collection import collect
from recipe_graph.extensions import modernfoundry
from recipe_graph.paths import WEB_DIR
from recipe_graph.reporting import display


class DisplayTests(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.file = Path(work.name, "display.json")
        self.file.write_text("{}", "utf8")
        self.data = dict(
            names={"zh_cn": {"test:part": "零件"}, "en_us": {"test:part": "Part"}},
            recipes={"test:burn": ["enderio:fire_crafting", [], ["test:output"]]},
            views={"graph": dict.fromkeys(["@blueprint/test:part", "@bee/test:part", "@material/test:part/test:part",
                                           "@surface/test:world/test:part", "@dim/test:world", "@ability/mine/test:part"])},
            mining={"dimensions": {"test:world": "测试维度"}, "extensions": {
                "forestry": dict(stock=["x"], counts={"recipe_graph:apiary": 2}, missingParents=1, skipped={})}},
            health={"extensions": []})

    def build(self, *mods):
        self.data["health"]["extensions"] = list(mods)
        with patch.object(display, "ACTIVE", Adapter()):
            return display.build(self.data, overrides=self.file)

    def test_data_alone_never_activates_mod_labels_or_gameplay_notes(self):
        plain = self.build()
        self.assertNotIn("note", plain["zh_cn"]["processes"]["recipe_graph:water_wash"])
        self.assertNotIn("enderio:fire_crafting", plain["en_us"]["labels"])
        self.assertNotIn("@blueprint/test:part", plain["zh_cn"]["labels"])
        self.assertEqual(plain["zh_cn"]["summary"], [])
        active = self.build("forestry", "enderio", "modernfoundry", "cyber_ware_port", "ae2")
        for lang in display.LANGUAGES:
            self.assertTrue(active[lang]["processes"]["recipe_graph:cyber_scan"]["note"])
            self.assertTrue(active[lang]["labels"]["recipe_graph:condenser"])
            self.assertIn("2", active[lang]["summary"][0]["text"])
        self.assertEqual(self.build(), plain)

    def test_per_field_overrides_and_optional_languages(self):
        self.file.write_text(json.dumps({"zh_cn": {"recipe_graph:cyber_scan": {"note": "", "tool": "设备"}},
                                         "en_us": {"recipe_graph:build": {"tool": "Pack tool"}}}), "utf8")
        view = self.build("cyber_ware_port")
        self.assertEqual(view["zh_cn"]["processes"]["recipe_graph:cyber_scan"]["note"], "")
        self.assertTrue(view["en_us"]["processes"]["recipe_graph:cyber_scan"]["note"])
        build = view["en_us"]["processes"]["recipe_graph:build"]
        self.assertEqual(build, {"tool": "Pack tool", "input": "Building material"})
        for bad in ({"en_us": {"type": {"note": 4}}}, {"zh_cn": {"type": {"js": "code"}}}, {"typo": {}}):
            self.file.write_text(json.dumps(bad), "utf8")
            with self.assertRaises(ValueError):
                self.build()

    def test_language_fallback_alias_precedence_and_live_resources(self):
        view = self.build("forestry", "enderio", "modernfoundry", "cyber_ware_port")
        self.file.write_text(json.dumps({"recipe_graph:mine": "采石", "test:part": {"zh_cn": "组件"},
                                         "enderio:fire_crafting": {"zh_cn": "火祭", "en_us": "Ritual"}}), "utf8")
        self.data["aliases"] = display.read_aliases(self.file)
        code = (WEB_DIR / "names.js").read_text("utf8") + """
const assert=require('node:assert/strict')
const [data,display]=JSON.parse(require('fs').readFileSync(0,'utf8'))
const api=resourceNames(data,display)
const name=(id,lang='zh_cn')=>api.resolve(id,lang)
assert.equal(name('recipe_graph:mine'),'采石')
assert.equal(name('recipe_graph:mine','en_us'),'Mine a natural block')
assert.equal(name('enderio:fire_crafting'),'火祭')
assert.equal(name('enderio:fire_crafting','en_us'),'Ritual')
assert.equal(name('@blueprint/test:part'),'组件蓝图')
assert.equal(name('@blueprint/test:part','en_us'),'Part blueprint')
assert.equal(name('@blueprint/test:part','id'),'@blueprint/test:part')
assert.equal(name('@surface/test:world/test:part'),'组件表面 · 测试维度')
assert.equal(name('@material/test:part/test:part','en_us'),'Part · Part')
assert.equal(name('@ability/mine/test:part','en_us'),'Mining tier unverified · Part')
assert(api.terms('@bee/test:part').includes('bee species · part'))
api.setAssets({en_us:{'test:part':'Local part'}})
assert.equal(name('@blueprint/test:part','en_us'),'Local part blueprint')
api.setAssets(null)
assert.equal(name('@blueprint/test:part','en_us'),'Part blueprint')
assert.equal(name('test:unknown_id','en_us'),'unknown id')
"""
        script = self.file.with_suffix(".cjs")
        script.write_text(code, "utf8")
        subprocess.run(["node", script], check=True, input=json.dumps([self.data, view]).encode())

    def test_default_l0_does_not_imply_a_pack(self):
        snap = dict(format=3, recipes={}, mods={"modernfoundry": {}}, tags={})
        self.file.write_bytes(gzip.compress(json.dumps(snap).encode()))
        with patch.object(collect, "DEFAULT_L0", self.file), patch("recipe_graph.adapters.ACTIVE", Adapter()):
            l0, *_ = collect.load_l0_snapshot(self.file)
        self.assertEqual(l0["toolParts"], {})
        path = self.file.parent / "test/tinkering/tool_definitions/sub/axe.json"
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({"modules": [{"type": "modernfoundry:part_stats", "parts": ["test:head"]}]}))
        self.assertEqual(modernfoundry.tool_parts(l0, self.file.parent, json.loads), {"test:sub/axe": ["test:head"]})

    def test_viewer_uses_display_metadata(self):
        for name in ("viewer.html", "inline.js", "evidence.js", "names.js"):
            with self.subTest(name=name):
                self.assertNotRegex((WEB_DIR / name).read_text("utf8"),
                                    r"cyber_ware_port:|enderio:fire_crafting|ae2:singularity|\.forestry\b|"
                                    r"recipe_graph:(?:water_wash|condenser|cyber_scan|bee_mutation)|@(?:bee|blueprint|material)/")
