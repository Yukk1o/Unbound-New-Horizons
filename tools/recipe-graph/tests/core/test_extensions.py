import json
from pathlib import Path
import tempfile
import unittest

from recipe_graph.extensions import load, select, resource_owner
from recipe_graph.sources.source_rules import classify
from recipe_graph.sources.structure_loot import drops


class ExtensionTests(unittest.TestCase):
    def test_manifest_is_authoritative(self):
        self.assertEqual(select({"tconstruct": {}, "untrusted.module": {}}), [])
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / "mods.json"
            path.write_text(json.dumps({"modernfoundry": {}, "other": {}}))
            self.assertEqual(list(load(root, {"extensions": ["modernfoundry"]})), ["modernfoundry"])
            with self.assertRaises(ValueError):
                load(root, {"extensions": ["forestry"]})
            path.write_text("{}")
            self.assertFalse(load(root, {"recipes": [{"type": "forestry:centrifuge"}]}))

    def test_resource_ownership_is_specific(self):
        self.assertEqual(resource_owner("data/forestry/bee_species/common.json"), "forestry")
        self.assertEqual(resource_owner("data/addon/tinkering/tool_definitions/tool.json"), "modernfoundry")
        self.assertIsNone(resource_owner("data/other/bee_species/common.json"))
        self.assertIsNone(resource_owner("data/forestry/bee_species/commonXjson"))

    def test_world_interaction_cannot_be_declared_free(self):
        kind = "excessive_utilities:world_interaction_item"
        rows = [{"id": "test", "type": kind, "inputs": []}]
        result = classify(rows, [{"id": "test", "json": {}}], {kind})
        self.assertEqual(result["counts"], {"blocked": 1})
        self.assertIn("相邻方块", rows[0]["blockedReason"])

    def test_loot_nested_tables_and_conditions(self):
        item = {"name": "test:item", "type": "minecraft:item"}
        ref = {"type": "minecraft:loot_table", "value": "nested"}
        tables = {"root": {"pools": [{"rolls": 1, "entries": [ref]}]},
                  "nested": {"pools": [{"rolls": 1, "entries": [ref, item, dict(item, weight=0),
                      dict(item, conditions=[{"condition": "minecraft:match_tool"}]),
                      dict(item, functions=[{"function": "minecraft:set_count", "count": 0}])]}]}}
        self.assertEqual(list(drops(tables, "root")), [("test:item", ("root", "nested"))])
        tables["root"]["pools"][0]["conditions"] = [{"condition": "minecraft:random_chance", "chance": 0}]
        self.assertFalse(list(drops(tables, "root")))
