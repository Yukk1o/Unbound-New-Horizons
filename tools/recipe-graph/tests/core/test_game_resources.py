"""Exercise the same ZIP/model resolver used by local exports and the browser."""
import base64
import contextlib
import io
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile
import zlib

from recipe_graph.paths import SETTINGS, TOOL_DIR
from recipe_graph.artifacts import offline
from recipe_graph.reporting import game_resources
from recipe_graph.artifacts.offline import read_report
from recipe_graph.reporting.visualize import html_page


def image(rgb):
    def chunk(kind, payload):
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload))

    header = struct.pack(">2I5B", 1, 1, 8, 2, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(b"\0" + rgb))
            + chunk(b"IEND", b""))


def archive(files):
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as jar:
        for name, content in files.items():
            jar.writestr(name, content if isinstance(content, bytes) else json.dumps(content))
    return output.getvalue()


def document():
    return dict(pack="test", recipes={}, drops={"test:machine": ["test:mob"]},
                views={"graph": dict.fromkeys(["test:machine", "test:first", "test:item", "test:loop",
                                               "test:broken", "minecraft:iron_ingot", "fluid:test:water"])},
                names={"zh_cn": {}, "en_us": {}})


class ResourceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.a, self.b = image(b"\x01\xff\0"), image(b"\xff\0\0")

    def write(self, rel, body):
        path = self.root / rel
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(body if isinstance(body, bytes) else json.dumps(body).encode("utf8"))
        return path

    def resolve(self, **kwargs):
        with contextlib.redirect_stdout(io.StringIO()):
            return game_resources.load(document(), roots=[self.root], **kwargs)

    def assert_image(self, result, item, data):
        encoded = result["textures"][result["icons"][item]]
        self.assertEqual(base64.b64decode(encoded), data)

    def test_declared_nested_jar_parent_texture_reference_overrides_and_missing_names(self):
        nested = {
            "assets/test/lang/zh_cn.json": {"item.test.item": "物品", "block.test.machine": "机器",
                                            "entity.test.mob": "生物", "item.test.first": "§a初始"},
            "assets/test/models/item/machine.json": {"parent": "test:block/parent", "textures": {"side": "test:block/panel"}},
            "assets/test/models/block/parent.json": {"textures": {"all": "#side", "side": "test:block/base"}},
            "assets/test/textures/block/panel.png": self.a,
            "assets/test/textures/block/base.png": self.b,
            "assets/test/textures/item/item.png": self.b,
            "assets/test/textures/fluid/water_still.png": self.b,
            "assets/test/models/item/loop.json": {"parent": "test:item/loop", "textures": {"layer0": "#layer0"}},
        }
        child = "META-INF/jarjar/pack.jar"
        self.write("mods/test.jar", archive({
            "META-INF/jarjar/metadata.json": {"jars": [{"path": child}]}, child: archive(nested),
            "META-INF/jars/undeclared.jar": archive({"assets/test/textures/item/loop.png": self.b}),
            "assets/test/lang/en_us.json": {"item.test.item": "Example", "item.test.unused": "Unused"},
        }))
        self.write("kubejs/assets/test/lang/zh_cn.json", {"item.test.item": "覆盖"})
        self.write("kubejs/assets/test/textures/item/item.png", self.a)
        result = self.resolve()
        self.assert_image(result, "test:machine", self.a)
        self.assert_image(result, "test:item", self.a)
        self.assert_image(result, "fluid:test:water", self.b)
        self.assertEqual(result["names"]["zh_cn"], {"test:item": "覆盖", "test:machine": "机器",
                                                     "test:first": "初始", "@test:mob": "生物"})
        self.assertEqual(result["names"]["en_us"], {"test:item": "Example"})
        self.assertNotIn("test:loop", result["icons"])
        self.assertNotIn(str(self.root), json.dumps(result))

    @patch.dict(SETTINGS, minecraft="1.21.1", assetIndex="17")
    def test_version_match_language_index_and_pack_override(self):
        self.write("versions/a/a.jar", archive({"version.json": {"id": "wrong"},
                                                "assets/test/textures/item/first.png": self.a}))
        self.write("versions/b/b.jar", archive({
            "version.json": {"id": SETTINGS["minecraft"]},
            "assets/minecraft/textures/item/iron_ingot.png": self.a,
            "assets/minecraft/lang/en_us.json": {"item.minecraft.iron_ingot": "Iron"},
        }))
        self.write("assets/objects/ab/" + "ab"*20, {"item.minecraft.iron_ingot": "铁锭"})
        index = self.write("assets/indexes/17.json", {"objects": {"minecraft/lang/zh_cn.json": {"hash": "ab"*20}}})
        pack = self.write("example.zip", archive({"assets/minecraft/textures/item/iron_ingot.png": self.b}))
        result = self.resolve(index=index, packs=[pack])
        self.assertEqual(result["stats"]["clients"], 1)
        self.assert_image(result, "minecraft:iron_ingot", self.b)
        self.assertNotIn("test:first", result["icons"])
        self.assertEqual(result["names"]["zh_cn"]["minecraft:iron_ingot"], "铁锭")
        self.assertEqual(result["names"]["en_us"]["minecraft:iron_ingot"], "Iron")
        self.assertEqual(result["issues"]["客户端版本不匹配"], 1)

    def test_fluid_metadata_particle_model_and_numeric_texture_slots(self):
        self.write("assets/test/models/item/item.json", {"textures": {"0": "test:block/panel"}})
        self.write("assets/test/textures/block/panel.png", self.b)
        self.write("assets/test/models/block/fluid/water.json", {"textures": {"particle": "test:block/panel"}})
        self.write("assets/test/lang/zh_cn.json", {"fluid_type.test.water": "清水"})
        model = self.resolve()
        self.assertEqual(model["names"]["zh_cn"]["fluid:test:water"], "清水 · 流体")
        self.assert_image(model, "test:item", self.b)
        self.assert_image(model, "fluid:test:water", self.b)
        self.write("assets/test/hilt/fluid_texture/water.json", {"still": "test:fluid/water/display"})
        self.write("assets/test/textures/fluid/water/display.png", self.a)
        self.assert_image(self.resolve(), "fluid:test:water", self.a)

    def test_unsupported_assets_are_isolated_and_no_unrelated_directories_are_indexed(self):
        self.write("mods/broken.jar", b"not a mod")
        self.write("mods/incomplete.jar", archive({
            "assets/test/textures/item/broken.png": b"not an image",
            "assets/test/models/item/first.json": b"{",
            "assets/test/textures/item/first.png": self.a,
            "assets/test/textures/item/loop.png": b"x" * 600000,
            "assets/test/lang/en_us.json": b"[",
        }))
        self.write("saves/test/assets/test/textures/item/item.png", self.b)
        self.write("resourcepacks/disabled.zip", archive({"assets/test/textures/item/loop.png": self.b}))
        self.write("logs/latest.log", b"not needed")
        sources = game_resources.sources([self.root])
        self.assertEqual(sorted(r["path"] for r in sources), ["mods/broken.jar", "mods/incomplete.jar"])
        result = self.resolve()
        self.assertEqual(list(result["icons"]), ["test:first"])
        self.assertGreaterEqual(len(result["issues"]), 4)

    def test_explicit_packs_follow_selection_order_including_unpacked_folders(self):
        texture = "assets/test/textures/item/first.png"
        lang = "assets/test/lang/zh_cn.json"
        self.write("kubejs/" + texture, self.b)
        self.write("kubejs/" + lang, {"item.test.first": "脚本资源", "item.test.loop": "未覆盖"})
        z = self.write("z.zip", archive({texture: self.b, lang: {"item.test.first": "第一次"}}))
        a = self.write("a.zip", archive({texture: self.a, lang: {"item.test.first": "第二次"}}))
        directory = self.root / "expanded"
        self.write("expanded/" + texture, self.b)
        self.write("expanded/" + lang, {"item.test.first": "展开目录"})
        result = self.resolve(packs=[z, directory, a])
        self.assert_image(result, "test:first", self.a)
        self.assertEqual(result["names"]["zh_cn"], {"test:first": "第二次", "test:loop": "未覆盖"})
        result = self.resolve(packs=[a, directory])
        self.assert_image(result, "test:first", self.b)
        self.assertEqual(result["names"]["zh_cn"]["test:first"], "展开目录")

    def test_local_copy_preserves_graph_and_gate_without_embedding_paths(self):
        marker = "</script><script>throw 1</script>"
        self.write("assets/test/lang/zh_cn.json", {"item.test.first": marker})
        self.write("assets/test/textures/item/first.png", self.b)
        page = self.root / "index.html"
        page.write_text(html_page(document(), {"gate": {"mode": "strict", "blocked": True}}), "utf8")
        before = page.read_bytes()
        command = [sys.executable, "-X", "utf8", TOOL_DIR / "ci.py", "run", "game_resources", page,
                   "--game-dir", self.root]
        subprocess.run(command, check=True, stdout=subprocess.PIPE)
        out = self.root / "index.local.html"
        self.assertEqual(read_report(page), read_report(out))
        self.assertEqual(page.read_bytes(), before)
        raw = out.read_bytes()
        self.assertNotIn(marker.encode(), raw)
        self.assertNotIn(str(self.root).encode(), raw)
        self.assertTrue(json.loads(raw.partition(offline.START)[2].partition(offline.END)[0])["gate"]["blocked"])
        game = json.loads(raw.partition(b'<script id="gameData" type="application/json">')[2].partition(offline.END)[0])
        self.assert_image(game, "test:first", self.b)
        self.assertEqual(game["names"]["zh_cn"]["test:first"], marker)
        result = subprocess.run(command + ["--out", page], capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(page.read_bytes(), before)

    def test_empty_or_invalid_directory_is_not_a_success(self):
        with self.assertRaisesRegex(ValueError, "没有找到游戏资源"):
            self.resolve()
        with self.assertRaisesRegex(ValueError, "不存在"):
            game_resources.sources([self.root / "unknown"])
        with self.assertRaisesRegex(ValueError, "objects"):
            game_resources.sources([], index=self.write("index.json", {}))
