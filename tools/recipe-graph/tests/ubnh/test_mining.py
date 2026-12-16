from recipe_graph.paths import PROFILE_DIR
import json
import unittest

from recipe_graph.sources.mining import build, load, vegetation_states
from recipe_graph.graph.mobdrops import build_routes, index_graph
from recipe_graph.checks.progression import scan_progression


class MiningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cfg = json.loads((PROFILE_DIR / 'audit_config.json').read_text('utf8'))['progression']
        terrain = json.loads((PROFILE_DIR / 'config.json').read_text('utf8'))['terrain']
        cls.recipes, cls.meta = build(load(), cfg['dimensions'], terrain)
        cls.producers, cls.consumers = index_graph(cls.recipes)

    def solve(self, *seeds):
        return build_routes(self.recipes, self.consumers, self.meta['starts'] + list(seeds), (), (), ())

    def test_self_drop_world_placement_evidence(self):
        data = load()
        items = ("minecraft:sandstone", "excessive_utilities:edged_glass", "mekanism:block_charcoal")
        owners = {item: {"blocks": [{"block": item, "item": item}], "parents": []} for item in items}
        data["interactions"] = {"server": {"loot": {"owners": owners}}}
        cfg = json.loads((PROFILE_DIR / "audit_config.json").read_text("utf8"))["progression"]
        terrain = json.loads((PROFILE_DIR / "config.json").read_text("utf8"))["terrain"]
        _, meta = build(data, cfg["dimensions"], terrain)
        placements = meta["placements"]
        self.assertTrue(any(loc["kind"] == "salvage" and loc["dimension"] == "minecraft:overworld"
                            for loc in placements["minecraft:sandstone"]["locations"]))
        for item in items[1:]:
            self.assertEqual(placements[item], {"locations": [], "references": []}, item)

    def test_natural_flowers_and_moss_vegetation(self):
        routes = self.solve()
        for name, feature in (("lilac", "forest_flowers"), ("orange_tulip", "flower_flower_forest"),
                              ("azalea", "lush_caves_vegetation"), ("sunflower", "patch_sunflower")):
            rid = "@mine/minecraft:overworld/plant/minecraft:" + name
            self.assertIn("minecraft:" + name, routes)
            self.assertIn("minecraft:" + feature, self.meta["sources"][rid]["sources"])
        rose = self.meta["sources"]["@mine/minecraft:overworld/plant/minecraft:wither_rose"]
        self.assertIn("biomesoplenty:flower_ominous_woods", rose["sources"])
        self.assertNotIn("minecraft:torchflower", routes)
        self.assertNotIn("minecraft:azalea", build_routes(
            self.recipes, self.consumers, [], (), (), ()))

    def test_coastal_plants_and_nether_vegetation(self):
        routes = self.solve()
        for name in ("kelp", "sugar_cane"):
            self.assertIn("minecraft:" + name, routes)
        nether = self.solve("@dim/minecraft:the_nether")
        for color in ("crimson", "warped"):
            for plant in ("roots", "fungus"):
                item = "minecraft:" + color + "_" + plant
                self.assertNotIn(item, routes)
                self.assertIn(item, nether)

    def test_removed_or_modified_plants(self):
        data = load()
        data["worldgen/configured_feature"]["minecraft:patch_sugar_cane"]["config"]["tries"] = 0
        data["neoforge/biome_modifier"]["test:remove"] = {
            "type": "neoforge:remove_features", "biomes": list(data["features"]),
            "features": ["minecraft:kelp_cold", "minecraft:kelp_warm"]}
        data["loot_table/blocks"]["minecraft:crimson_fungus"] = {}
        rows, meta = build(data, {"minecraft:overworld": {"start": True}}, {})
        outputs = {item for row in rows for item in row["outputs"]}
        self.assertFalse(outputs & {"minecraft:kelp", "minecraft:sugar_cane", "minecraft:crimson_fungus"})
        self.assertIn("minecraft:patch_sugar_cane", meta["unresolved"])

    def test_inactive_vegetation(self):
        provider = {"type": "minecraft:weighted_state_provider",
                    "entries": [{"data": {"Name": "test"}, "weight": 0}]}
        child = {"type": "minecraft:simple_block", "config": {"to_place": provider}}
        cfg = {"vegetation_feature": {"feature": "nested"}, "vegetation_chance": 1}
        feature = {"type": "minecraft:vegetation_patch", "config": cfg}
        def states():
            return list(vegetation_states(feature, {"nested": child}))
        self.assertEqual(states(), [])
        provider["entries"][0]["weight"] = 1
        self.assertEqual(states(), [{"Name": "test"}])
        cfg["vegetation_chance"] = 0
        self.assertEqual(states(), [])

    def test_pickaxe_and_silk(self):
        wood = self.solve('minecraft:wooden_pickaxe')
        self.assertIn('minecraft:cobblestone', wood)
        self.assertNotIn('minecraft:raw_iron', wood)
        stone = self.solve('minecraft:stone_pickaxe')
        self.assertIn('minecraft:raw_iron', stone)
        self.assertNotIn('minecraft:iron_ore', stone)
        self.assertIn('minecraft:iron_ore', self.solve('minecraft:stone_pickaxe', '@ability/silk_touch'))

    def test_moon_ore_requires_travel_and_tool(self):
        item = 'ltxi:raw_niobium'
        sources = {r['mining']['dimension'] for r in self.producers[item]}
        self.assertEqual(sources, {'unbound:moon'})
        self.assertNotIn(item, self.solve('minecraft:diamond_pickaxe'))
        self.assertNotIn(item, self.solve('minecraft:iron_pickaxe', 'unbound:lunar_rocket'))
        self.assertIn(item, self.solve('minecraft:diamond_pickaxe', 'unbound:lunar_rocket'))

    def test_structure_fallback_and_tool(self):
        self.assertNotIn('minecraft:blast_furnace', self.solve())
        phase, rid, _ = self.solve('minecraft:wooden_pickaxe')['minecraft:blast_furnace']
        self.assertEqual(phase, 1)
        self.assertIn('minecraft:village_plains', self.meta['sources'][rid]['sources'])
        self.assertNotIn('minecraft:spawner', self.producers)

    def test_salvage_only_generates_review(self):
        book = {'gate': {'tasks': [{'members': ['gate']}], 'parents': []},
                'goal': {'tasks': [{'members': ['minecraft:crafting_table']}], 'parents': ['gate']}}
        graph = {'recipes': {r['id']: r for r in self.recipes}}
        rows, _ = scan_progression(graph, book, {'dimensions': {'minecraft:overworld': {'start': True, 'mobs': []}}})
        self.assertTrue(rows)
        self.assertIn('依赖遗迹生成与拆取', rows[0]['reviewReasons'])
