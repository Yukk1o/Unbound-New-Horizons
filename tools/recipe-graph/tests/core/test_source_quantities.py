import unittest
from unittest.mock import patch

from recipe_graph.collection.collect import build_mob_drops
from recipe_graph.sources.loot_counts import block_quantity, mob_counts
from recipe_graph.checks.inventory import simulate_inventory
from recipe_graph.graph.recipes import normalize_all


def table(item, count, conditions=None):
    entry = {"type": "minecraft:item", "name": item,
             "functions": [{"function": "minecraft:set_count", "count": count}]}
    return {"pools": [{"rolls": 1, "conditions": conditions or [], "entries": [entry]}]}


class SourceQuantityTests(unittest.TestCase):
    def test_drop_range_is_not_a_guarantee(self):
        condition = {"condition": "minecraft:entity_properties", "predicate": {"nbt": "{metal:1b}"}}
        raw = table("shard", {"type": "minecraft:uniform", "min": 0, "max": 2}, [condition])
        counts = {"slime": mob_counts(raw)}
        path = {"shard": {"recipe": None, "inputs": ["@dim/home"], "mobs": ["slime"], "dimension": "home"}}
        result = simulate_inventory([{"members": ["shard"], "count": 6}], path, {}, drop_counts=counts)
        self.assertEqual(result["external"], {"shard": 6})
        self.assertEqual(result["status"], "conditional")
        self.assertEqual(result["drops"]["shard"]["entries"], [{"min": 0, "max": 2, "conditions": [condition]}])
        self.assertFalse(result["batches"])
        self.assertEqual(simulate_inventory([{"members": ["shard"]}], path, {})["unknown"], ["shard"])

    def test_replaced_table_never_inherits_quantity(self):
        snapshot = self.enterContext(patch("recipe_graph.sources.loot_counts.SNAPSHOT"))
        snapshot.read_text.return_value = '{"entities":{"minecraft:cave_spider":{"minecraft:string":[{"min":0}]}}}'
        key = "minecraft:entities/cave_spider"
        counts = {}
        build_mob_drops({key: {"json": table("minecraft:string", 8)}},
                        {key: {"json": table("minecraft:string", {"type": "unknown"})}}, counts=counts)
        self.assertEqual(counts["minecraft:cave_spider"], {})
        build_mob_drops({}, {}, counts=counts)
        self.assertEqual(counts["minecraft:cave_spider"]["minecraft:string"][0]["min"], 0)

    def test_salvage_keeps_tool_and_rounds_up_blocks(self):
        raw = table("crystal", 4.0)
        self.assertEqual(block_quantity(raw, "crystal"), 4)
        raw["pools"][0]["rolls"] = 2
        self.assertIsNone(block_quantity(raw, "crystal"))
        self.assertFalse(mob_counts(raw))
        recipe = {"type": "recipe_graph:salvage", "inputs": [{"alts": ["pick"], "tool": True}],
                  "outputs": ["crystal"], "blockYield": 4, "mining": {"block": "cluster", "dimension": "home"}}
        path = {"crystal": {"recipe": "break", "inputs": ["pick"]}}
        result = simulate_inventory([{"members": ["crystal"], "count": 9}], path, {"break": recipe})
        self.assertEqual(result["salvage"]["crystal"]["blocks"], 3)
        self.assertEqual(result["external"], {"crystal": 9, "pick": 1})
        del recipe["blockYield"]
        self.assertEqual(simulate_inventory([{"members": ["crystal"]}], path, {"break": recipe})["status"], "unknown")

    def test_material_alternatives_and_conflicting_rate(self):
        part = {"id": "part", "type": "modernfoundry:part_builder", "json": {
            "pattern_item": {"item": "m:pattern"}, "result": {"item": "modernfoundry:pick_head"}, "cost": 2}}
        stats = {"m:metal": {"craftable": True, "stats": ["modernfoundry:head"]}}
        def material(name, value, needed):
            return {"id": name, "type": "modernfoundry:material", "json": {"material": "m:metal",
                    "ingredient": {"tag": name}, "value": value, "needed": needed}}
        records = [part, material("m:nuggets", 1, 9), material("m:blocks", 9, 1)]
        tags = {"item": {"m:nuggets": ["m:nugget"], "m:blocks": ["m:block"]}}
        def normalize():
            return normalize_all(records, tags, stats_by_material=stats)[0][0]
        row = normalize()
        self.assertEqual(row["inputs"][1]["countByInput"], {"m:nugget": 18, "m:block": 1})
        path = {"modernfoundry:pick_head": {"recipe": "part", "inputs": ["m:pattern", "m:nugget"]}}
        goal = [{"members": ["modernfoundry:pick_head"], "count": 2}]
        result = simulate_inventory(goal, path, {"part": row}, {"m:nugget": 30})
        self.assertEqual(result["shortage"], {"m:nugget": 6})
        tags["item"]["m:blocks"].append("m:nugget")
        self.assertEqual(simulate_inventory(goal, path, {"part": normalize()})["unknown"], ["part"])

    def test_cast_uses_fluid_rate_and_preserves_only_reusable_mold(self):
        part = {"id": "cast", "type": "modernfoundry:table_casting_material", "json": {
                "cast": {"item": "m:cast"}, "result": "modernfoundry:pick_head", "item_cost": 2}}
        fluid = {"id": "metal", "type": "modernfoundry:material_fluid", "json": {
                 "fluid": {"amount": 90, "tag": "m:molten"}, "output": "m:iron"}}
        stats = {"m:iron": {"stats": ["modernfoundry:head"]}}
        path = {"modernfoundry:pick_head": {"recipe": "cast", "inputs": ["m:cast", "fluid:m:iron"]}}
        for consumed, molds in ((True, 3), (False, 1)):
            part["json"]["cast_consumed"] = consumed
            row = normalize_all([part, fluid], {"fluid": {"m:molten": ["m:iron"]}}, stats_by_material=stats)[0][0]
            result = simulate_inventory([{"members": list(path), "count": 3}], path, {"cast": row})
            self.assertEqual(result["external"], {"fluid:m:iron": 540, "m:cast": molds})

    def test_tag_output_is_one_conditional_stack(self):
        recipe = {"id": "melt", "type": "modernfoundry:melting", "json": {
                  "ingredient": {"item": "m:dust"}, "result": {"tag": "m:metal", "amount": 90}}}
        row = normalize_all([recipe], {"fluid": {"m:metal": ["m:metal", "m:flowing"]}})[0][0]
        path = {"fluid:m:metal": {"recipe": "melt", "inputs": ["m:dust"]}}
        result = simulate_inventory([{"members": list(path), "count": 120}], path, {"melt": row}, {"m:dust": 2})
        self.assertEqual(result["remaining"], {"fluid:m:metal": 60})
        self.assertEqual(result["status"], "conditional")
