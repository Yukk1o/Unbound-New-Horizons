"""命令行回归测试，独立于本地 out 和整合包。"""
from recipe_graph.paths import TOOL_DIR
import json
import subprocess
import sys
import tempfile
import unittest

from recipe_graph.graph.simulate import simulate
from recipe_graph.reporting.visualize import build
from recipe_graph.collection.resource_names import lookup, catalog
from recipe_graph.collection.quests import parse, task, load_book
from recipe_graph.checks.quest_check import audit
from recipe_graph.collection.collect import declared_mods, missing_mods, vanilla_recipes
from pathlib import Path


def recipe(name, result, *inputs):
    return {"id": name, "type": "minecraft:crafting_shapeless",
            "json": {"ingredients": inputs, "result": {"id": result}}}


class CheckDrops(unittest.TestCase):
    def check_report(self, recipes, code=0, rules=(), tags=None, extra=()):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            doc = {"recipes": recipes, "tags": tags or {},
                   "mobDrops": {"items": {"test:head": ["test:mob"]}}}
            config = {"targets": ["test:goal"], "ignoreMobDrops": rules}
            for name, data in (("input", doc), ("config", config)):
                (root / name).write_text(json.dumps(data), encoding="utf8")
            cmd = [sys.executable, str(TOOL_DIR / "ci.py"), "run", "mobdrops",
                   "--input", "input", "--config", "config", "--out", ".", "--strict", *extra]
            proc = subprocess.run(cmd, cwd=root, capture_output=True)
            self.assertEqual(proc.returncode, code, proc.stderr + proc.stdout)
            self.outputs = {name: json.loads((root / f"{name}.json").read_text(encoding="utf8"))
                            for name in ("recipe_graph", "normalization_coverage", "unreachable", "pending_roots")}
            return json.loads((root / "mob_drops_report.json").read_text(encoding="utf8"))["targets"][0]

    def test_slots_and_indexes(self):
        self.check_report([recipe("a", "test:goal", ["x", "y"], "x", "#empty")],
                          tags={"item": {"empty": []}})
        graph = self.outputs["recipe_graph"]
        self.assertEqual(graph["consumers"]["x"], [["a", 0], ["a", 1]])
        self.assertEqual(graph["producers"]["test:goal"], ["a"])
        self.assertEqual(self.outputs["unreachable"]["produced"]["test:goal"][0]["missingSlots"], [2])
        self.assertEqual(self.outputs["pending_roots"], [])

    def test_coverage(self):
        self.check_report([{"id": "a", "json": None}, {"id": "b", "json": {"custom": 1}},
                           recipe("c", "#missing"), recipe("d", "test:goal", "x")])
        coverage = self.outputs["normalization_coverage"]
        self.assertEqual(coverage["issuesByReason"], {"INVALID_JSON": 1, "NO_OUTPUT": 1, "EMPTY_OUTPUT_TAG": 1})
        self.assertEqual(coverage["recognizedRecords"], 1)
        self.assertEqual(self.outputs["pending_roots"][0]["resource"], "x")

    def test_mod_shapes(self):
        row = self.check_report([
            {"id": "a", "type": "forestry:centrifuge",
             "json": {"input": {"item": "comb"}, "products": [{"item": "cell", "chance": 0.2}]}},
            {"id": "b", "type": "ae2:storage_cell_disassembly",
             "json": {"cell": "cell", "cell_disassembly_items": [{"id": "test:goal"}]}}])
        self.assertEqual(row["roots"], ["comb"])

    def test_vanilla_table_and_recycling(self):
        source = vanilla_recipes()
        records = [{"id": rid, **source[rid]} for rid in ("minecraft:crafting_table", "minecraft:oak_planks")]
        records += [{"id": "recycle", "type": "cyber_ware_port:engineering", "json": {
            "input": {"item": "test:upgrade"},
            "outputs": [{"chance": 0.8, "stack": {"id": "minecraft:crafting_table"}}]}}]
        records += [recipe("upgrade", "test:upgrade", "minecraft:crafting_table"),
                    recipe("crafter", "test:goal", "minecraft:crafting_table")]
        row = self.check_report(records, tags={"item": {
            "minecraft:oak_logs": ["minecraft:oak_log"], "minecraft:planks": ["minecraft:oak_planks"]}})
        graph = self.outputs["recipe_graph"]
        table = "minecraft:crafting_table"
        self.assertTrue(row["lenient_ok"])
        self.assertEqual(graph["routes"][table]["recipe"], table)
        self.assertEqual(graph["recipes"][table]["inputs"][0]["count"], 4)
        self.assertEqual(graph["recipes"]["recycle"]["outputChances"][table], 0.8)

    def test_alternative_route(self):
        row = self.check_report([recipe("a", "test:goal", "test:head"),
                                 recipe("b", "test:goal", "#test:missing"),
                                 recipe("c", "test:goal", "test:part"),
                                 recipe("d", "test:part", "test:ore")])
        self.assertEqual(row["roots"], ["test:ore"])
        self.assertFalse(row["unresolved_tags"])

    def test_array_alternatives(self):
        row = self.check_report([recipe("a", "test:goal", ["test:head", "test:ore"])])
        self.assertEqual(row["roots"], ["test:ore"])

    def test_cycle_with_drop_seed(self):
        row = self.check_report([recipe("a", "test:goal", "test:head"),
                                 recipe("b", "test:head", "test:goal")], 2)
        self.assertEqual(row["pending_items"], ["test:head"])

    def test_wildcard_ignore(self):
        row = self.check_report([recipe("a", "test:goal", "test:head")],
                                rules=[{"item": "test:*ead", "mob": "test:*"}])
        self.assertEqual(row["ignored_items"], ["test:head"])

    def test_empty_tag_and_cycle(self):
        row = self.check_report([recipe("a", "test:goal", "#test:empty", "test:goal")],
                                3, tags={"item": {"test:empty": []}}, extra=["--fail-unreachable"])
        self.assertEqual({b["reason"] for b in row["blockers"]}, {"CYCLE", "TAG_UNRESOLVED"})
        self.assertTrue(all(b["path"] == ["a"] for b in row["blockers"]))

    def test_long_chain(self):
        chain = ["test:goal", *map(str, range(20)), "test:head"]
        row = self.check_report([recipe(a, a, b) for a, b in zip(chain, chain[1:])], 2)
        self.assertEqual(row["mob_deps"][0]["via"], ["19"])


class SimulationTests(unittest.TestCase):
    def setUp(self):
        self.cfg = {"targets": ["iron"], "earlySources": [], "earlyMobs": ["golem"],
                    "earlyTypes": ["mine", "craft"], "machinesByType": {"mine": ["miner"]},
                    "disableDrops": [{"mob": "golem", "item": "iron"}]}
        self.graph = {"mobSources": {"iron": ["golem"]}, "recipes": {
            "extract": {"id": "extract", "inputs": [], "outputs": ["iron"], "type": "mine"},
            "build": {"id": "build", "inputs": [{"alts": ["iron"]}], "outputs": ["miner"], "type": "craft"},
        }}

    def test_offline_export(self):
        self.graph["routes"] = {}
        self.graph["mobSources"]["</script>"] = ["golem"]
        self.graph["recipes"]["build"]["inputs"][0]["raw"] = ["iron"]
        html = build(self.graph, self.cfg)
        raw = html.split('type="application/json">', 1)[1].split("</script>", 1)[0]
        data = json.loads(raw)
        self.assertIn("</script>", data["drops"])
        self.assertIn("iron", data["views"]["earlybefore"])
        self.assertNotIn("iron", data["views"]["earlyafter"])
        self.assertEqual(data["gates"]["extract"][0]["alts"], ["miner"])
        self.assertIn('"views":{"graph":{}}', build(self.graph))

    def test_machine_cannot_bootstrap_itself(self):
        result = simulate(self.graph, self.cfg)
        self.assertEqual(result["stages"]["full"]["lost"], ["iron", "miner"])
        self.assertEqual(result["delayed"], [])
        self.assertEqual(self.graph["recipes"]["extract"]["inputs"], [])

    def test_late_alternative(self):
        self.graph["mobSources"]["iron"].append("zombie")
        result = simulate(self.graph, self.cfg)
        self.assertEqual(result["delayed"], ["iron", "miner"])
        self.assertEqual(result["stages"]["full"]["lost"], [])

    def test_other_drop_preserved(self):
        self.graph["mobSources"]["flower"] = ["golem"]
        self.cfg["targets"].append("flower")
        self.cfg["earlySources"] = ["miner"]
        result = simulate(self.graph, self.cfg)
        targets = result["stages"]["early"]["targets"]
        self.assertTrue(targets["flower"]["after"])
        self.assertTrue(targets["iron"]["withoutMobs"])
        self.assertEqual(targets["iron"]["afterRoute"]["iron"]["inputs"], ["miner"])

    def test_unmatched_rule(self):
        self.cfg["disableDrops"][0]["item"] = "missing"
        with self.assertRaises(ValueError):
            simulate(self.graph, self.cfg)


class QuestTests(unittest.TestCase):
    def test_chapter_coordinates(self):
        with tempfile.TemporaryDirectory() as tmp:
            chapter = Path(tmp) / "chapters" / "one.snbt"
            chapter.parent.mkdir()
            chapter.write_text('{id:"one" order_index:3 quests:[{id:"a" x:-3.5d y:1.25f}]}', encoding="utf8")
            book = load_book(Path(tmp))
            self.assertEqual(book["order"]["one"], 3)
            self.assertEqual(book["quests"]["a"]["x"], -3.5)
            self.assertEqual(book["quests"]["a"]["y"], 1.25)

    def test_snbt(self):
        doc = parse('{tasks: [{type: "item" count: 10L item: {id: "mod:x"}}] dependencies: ["a" "b"]}')
        self.assertEqual(doc["dependencies"], ["a", "b"])
        self.assertEqual(task(doc["tasks"][0])["count"], 10)
        tag = task({"type": "item", "item": {"id": "ftbfiltersystem:smart_filter",
                    "components": {"ftbfiltersystem:filter": "item_tag(c:ingots/steel)"}}})
        self.assertEqual(tag["item"], "#c:ingots/steel")
        self.assertEqual(task({"type": "item", "item": {"id": "ftbfiltersystem:smart_filter",
                          "components": {"ftbfiltersystem:filter": "ftbfiltersystem:item_tag(c:sheetmetals)"}}})["item"],
                         "#c:sheetmetals")

    def test_optional_dependency(self):
        ids = set(declared_mods('[[mods]]\nmodId="a"\n[[dependencies.a]]\nmodId="create"'))
        self.assertEqual(ids, {"a"})
        self.assertEqual(missing_mods({"neoforge:conditions": [
            {"type": "neoforge:mod_loaded", "modid": "create"}]}, ids), ["create"])

    def test_optional_item_and_version(self):
        conditions = [{"type": "neoforge:item_exists", "item": "tools:hammer"},
                      {"type": "mekanism:mod_version_loaded", "modid": "woods", "version": "2.4.0"},
                      {"type": "neoforge:not", "value": {"type": "neoforge:item_exists", "item": "other:x"}}]
        self.assertEqual(missing_mods({"neoforge:conditions": conditions}, set()), ["tools", "woods"])
        self.assertEqual(missing_mods({"neoforge:conditions": conditions}, {"tools", "woods"}), [])

    def test_drop_requires_reachable_world(self):
        from recipe_graph.graph.routes import build_routes, drop_gates, index_graph
        from recipe_graph.sources.spawns import load_spawns
        self.assertIn("unbound:mercury", load_spawns()["evidence"]["unbound:mirror_beetle"])
        dims = {"beetle": ["mercury"], "other": ["earth"]}
        travel = {"id": "travel", "inputs": [{"alts": ["rocket"]}], "outputs": ["@dim/mercury"]}
        _, consumers = index_graph([travel])
        def solve(drops):
            return build_routes([travel], consumers, {"@dim/earth"}, set(), set(), drops, drop_gates(drops, dims))
        self.assertNotIn("glass", solve({"glass": ["beetle"]}))
        self.assertIn("glass", solve({"glass": ["beetle", "other"]}))
        self.assertNotIn("glass", solve({"glass": ["beetle"], "rocket": ["beetle"]}))
        routes = solve({"glass": ["beetle"], "rocket": ["other"]})
        self.assertEqual(routes["glass"], (3, None, ["@dim/mercury"]))

    def test_gate_cycle_and_alternative(self):
        book = {"quests": {"a": {"parents": [], "tasks": [{"item": "brick"}]},
                            "b": {"parents": ["a"], "tasks": [{"item": "steel"}]}}}
        graph = {"recipes": {}, "routes": {}, "producers": {}, "mobSources": {}}
        for source, out in [("brick", "steel"), ("steel", "nugget"), ("nugget", "steel"),
                            ("ore", "brick"), ("ore", "other")]:
            graph["recipes"][source+out] = {"id": source+out, "type": "smelt",
                "inputs": [{"alts": [source]}], "outputs": [out]}
        result = audit(graph, {"steel": ["steel", "other"]}, book, {"checks": [
            {"name": "test", "quest": "b", "types": ["smelt"], "sources": ["ore"], "alsoCheck": ["#steel"]}]})
        hits = result["scenarios"][0]["hits"]
        self.assertEqual([x["item"] for x in hits], ["other"])
        self.assertFalse(hits[0]["exact"])

    def test_quest_relations(self):
        book = {"quests": {"a": {"parents": ["b", "missing"], "tasks": []},
                            "b": {"parents": ["a"], "tasks": []}}}
        self.assertEqual(len(audit({}, {}, book, {"checks": []})["issues"]), 3)


class TranslationTests(unittest.TestCase):
    def test_catalog(self):
        data = lookup(catalog(), {"minecraft:iron_ingot", "modernfoundry:steel_shard",
                                  "unbound:lunar_rocket", "unbound:ship_core", "test:unknown"})
        self.assertEqual(data["zh_cn"]["minecraft:iron_ingot"], "铁锭")
        self.assertEqual(data["en_us"]["minecraft:iron_ingot"], "Iron Ingot")
        self.assertEqual(data["zh_cn"]["modernfoundry:steel_shard"], "钢碎片")
        self.assertEqual(data["zh_cn"]["unbound:ship_core"], "飞船核心")
        self.assertNotIn("test:unknown", data["zh_cn"])

    def test_override_and_variants(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "minecraft/lang/zh_cn.json"
            file.parent.mkdir(parents=True)
            file.write_text('{"item.minecraft.iron_ingot":"测试"}', encoding="utf8")
            from recipe_graph.extensions import forestry, enderio
            providers = {"forestry": forestry, "enderio": enderio}
            rows = lookup(catalog(assets=Path(tmp), providers=providers),
                          {"minecraft:iron_ingot", "enderio:clear_glass_a", "forestry:balsa_fireproof_log"},
                          providers=providers)
            self.assertEqual(rows["zh_cn"]["minecraft:iron_ingot"], "测试")
            self.assertIn("抗燃", rows["zh_cn"]["forestry:balsa_fireproof_log"])
            self.assertIn("纯净玻璃", rows["zh_cn"]["enderio:clear_glass_a"])


if __name__ == "__main__":
    unittest.main()
