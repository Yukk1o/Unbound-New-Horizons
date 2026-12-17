import copy
import gzip
import unittest
from unittest.mock import patch

from recipe_graph.checks.first_copy import access_path
from recipe_graph.checks.progression import world_rules, world_edges
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.sources import containers, mining
from recipe_graph.sources.spawns import biome_index, ingest, merge_world_tag
from recipe_graph.sources.structure_loot import drops


def table(*entries):
    return dict(pools=[dict(rolls=1, entries=list(entries))])


def world():
    tables = {
        "p:chests/a": table(dict(type="minecraft:loot_table", value="p:chests/b")),
        "p:chests/b": table(dict(type="minecraft:tag", name="p:supplies", weight=2,
                                conditions=[dict(condition="minecraft:random_chance", chance=.1)])),
    }
    boxes = {"p:hut": [dict(block="minecraft:barrel", table="p:chests/a")]}
    return {
        "worldgen/structure": {"p:tower": dict(type="minecraft:jigsaw", start_pool="p:start")},
        "worldgen/structure_set": {"p:set": dict(placement=dict(type="minecraft:random_spread"),
                                                  structures=[dict(structure="p:tower", weight=1)])},
        "worldgen/template_pool": {"p:start": dict(elements=[dict(weight=1, element=dict(location="p:hut",
                                   element_type="minecraft:single_pool_element", processors="minecraft:empty"))])},
        "worldLoot": dict(chestTables=tables, chestTemplates=boxes),
        "itemTags": {"p:supplies": ["p:glass"]},
        "runtime": True, "boundProbe": True,
        "interactions": {"server": dict(targets=["p:glass"],
                          loot=dict(checked=2, containerTables=copy.deepcopy(tables)),
                          structureScan=dict(targets=["p:glass"], checked=1, containers=copy.deepcopy(boxes),
                                             bindings={"p:tower": dict(sets=["p:set"], dimensions=["p:moon"])}))},
    }


class ContainerTests(unittest.TestCase):
    def setUp(self):
        vanilla = self.enterContext(patch.object(containers, "CACHE"))
        vanilla.read_bytes.return_value = gzip.compress(b'{"tables": {}}')
        self.dims = {"p:moon": dict(requires=["@dim/p:space"]), "p:space": dict(
            requires=["@dim/p:home"], requiresAny=[["p:ship_a", "p:ship_b"]]), "p:home": dict(start=True)}
        self.bindings = {("p:moon", "p:tower"): ({"p:hut"}, set())}

    def resolve(self, data):
        return containers.resolve(data, self.bindings, self.dims, {"p:glass"})

    def test_positive_nested_roll_with_alternatives_requires_travel(self):
        rows, hits = self.resolve(world())
        self.assertEqual(len(rows), 1)
        hit, = hits["p:glass"]
        self.assertEqual(hit["chain"], ["p:chests/a", "p:chests/b"])
        self.assertTrue(hit["verified"])
        self.assertEqual(rows[0]["inputs"][0]["alts"], ["@dim/p:moon"])
        gates = world_rules({}, dict(dimensions={k: dict(v, mobs=[]) for k, v in self.dims.items()}))
        roots, edges = world_edges({}, gates)
        recipes = rows + edges
        for seed in [None, "p:ship_a", "p:ship_b"]:
            enabled = roots | ({seed} if seed else set())
            routes = build_routes(recipes, index_graph(recipes)[1], enabled, (), (), ())
            self.assertEqual("p:glass" in routes, bool(seed))
            if seed:
                self.assertGreater(routes["p:glass"][0], 0)
            path = access_path("p:moon", self.dims, routes)
            self.assertEqual([v["dimension"] for v in path], ["p:moon", "p:space", "p:home"])
            self.assertEqual(path[1]["alternatives"][0]["satisfied"], bool(seed))
        self.dims["p:home"] = dict(requires=["@dim/p:moon"])
        self.assertEqual(len(access_path("p:moon", self.dims, {})), 3)

    def test_missing_live_proof_never_adds_a_route(self):
        for change in ("stale", "locked", "failed", "no_table", "wrong_dimension", "wrong_set",
                       "no_containers", "not_scanned", "world_error", "no_weight", "processor", "condition"):
            data = world()
            live = data["interactions"]["server"]
            scan = live["structureScan"]
            if change == "stale":
                data["boundProbe"] = False
            if change == "locked":
                scan["containers"]["p:hut"][0]["restricted"] = True
            if change == "failed":
                live["loot"]["failed"] = ["p:broken"]
            if change == "no_table":
                del live["loot"]["containerTables"]["p:chests/b"]
            if change == "wrong_dimension":
                scan["bindings"]["p:tower"]["dimensions"] = ["p:home"]
            if change == "wrong_set":
                scan["bindings"]["p:tower"]["sets"] = ["p:unused"]
            if change == "no_containers":
                scan["containers"].clear()
            if change == "not_scanned":
                scan["targets"].clear()
            if change == "world_error":
                scan["worldError"] = "partial"
            if change == "no_weight":
                data["worldgen/structure_set"]["p:set"]["structures"][0]["weight"] = 0
            if change == "processor":
                data["worldgen/template_pool"]["p:start"]["elements"][0]["element"]["processors"] = "p:replace"
            if change == "condition":
                data["worldgen/structure"]["p:tower"]["neoforge:conditions"] = [dict(type="x:unknown")]
            rows, hits = self.resolve(data)
            self.assertFalse(rows, change)
            self.assertIn("pending", hits["p:glass"][0], change)
        self.dims.clear()
        self.assertIn("进入条件", self.resolve(world())[1]["p:glass"][0]["pending"])

    def test_invalid_weights_functions_loops_and_chance(self):
        entry = dict(type="minecraft:item", name="p:glass")
        loop = dict(type="minecraft:loot_table", value="p:t")
        for bad in (dict(weight=0), dict(weight=True), dict(conditions=[dict(condition="minecraft:random_chance",
                                                                              chance=0)]),
                    dict(conditions=[dict(condition="x:requires_key")]), dict(conditions=[None]),
                    dict(weight={"type": "minecraft:uniform", "max": 1}), dict(functions=None),
                    dict(functions=[dict(function="minecraft:set_count", count=0)])):
            self.assertFalse(list(drops({"p:t": table(loop, dict(entry, **bad))}, "p:t")))
        for rolls in [0, dict(type="minecraft:uniform", min=2, max=1), dict(type="minecraft:uniform", max=0)]:
            doc = table(entry)
            doc["pools"][0]["rolls"] = rolls
            self.assertFalse(list(drops({"p:t": doc}, "p:t")))
        for frequency in [0, -1, 1.1, True, None, {}]:
            data = world()
            data["worldgen/structure_set"]["p:set"]["placement"]["frequency"] = frequency
            self.assertFalse(containers.active_sets(data))

    def test_world_tags_exclude_nested_members_before_later_additions(self):
        data = {}
        def put(tag, **spec):
            ingest(data, f"data/p/tags/worldgen/biome/{tag}.json", spec)
        put("allowed", values=["#p:all"])
        put("allowed", remove=[dict(id="#p:excluded", required=False), "p:shore"])
        put("all", values=["p:hill", "p:forest", "p:shore", "p:plains"])
        put("excluded", values=["p:hill", "p:forest"])
        put("allowed", values=["p:hill", dict(id="#p:missing", required=False)])
        _, expand, _ = biome_index(data)
        self.assertEqual(expand("#p:allowed"), {"p:hill", "p:plains"})
        tags = data["tags/worldgen/biome"]
        self.assertEqual(mining.expand_block_tag(tags, "p:allowed"), {"p:hill", "p:plains"})
        merge_world_tag(tags, "p:allowed", dict(replace=True, values=["p:forest"]))
        self.assertEqual(expand("#p:allowed"), {"p:forest"})
        put("allowed", remove=["#p:unknown"])
        with self.assertRaises(ValueError):
            expand("#p:allowed")

    def test_shipwreck_marker_requires_plain_chest_at_correct_coordinate(self):
        marker = dict(state=1, pos=[1, 5, 2], nbt=dict(id="minecraft:structure_block",
                                                     mode="DATA", metadata="supply_chest"))
        chest = dict(state=0, pos=[1, 4, 2], nbt=dict(id="minecraft:chest", Items=[]))
        root = dict(palette=[dict(Name="minecraft:chest"), dict(Name="minecraft:structure_block")],
                    blocks=[marker, chest])
        key = "minecraft:shipwreck/with_mast"
        self.assertEqual(containers.template_boxes(root, key)[0]["table"], "minecraft:chests/shipwreck_supply")
        self.assertFalse(containers.template_boxes(root, "x:shipwreck/with_mast"))
        chest["nbt"]["Lock"] = "locked"
        self.assertTrue(containers.template_boxes(root, key)[0]["restricted"])
        chest["pos"][1] = 3
        self.assertFalse(containers.template_boxes(root, key))
        chest["pos"][1] = 4
        marker["state"] = 0
        self.assertFalse(containers.template_boxes(root, key))

    def test_climate_tag_is_not_generator_membership(self):
        data = {"tags/worldgen/biome": {"minecraft:is_overworld": ["p:alien", "minecraft:plains"]},
                "dimension": {"p:moon": dict(type="minecraft:fixed", biome="p:alien")}}
        self.assertEqual(biome_index(data)[0]["p:alien"], {"p:moon"})
        self.assertEqual(biome_index(data)[0]["minecraft:plains"], {"minecraft:overworld"})
        data["baseBiomes"] = {"minecraft:overworld": ["p:alien"]}
        dims, _, _ = biome_index(data)
        self.assertEqual(dims["p:alien"], {"p:moon", "minecraft:overworld"})
        self.assertFalse(dims.get("minecraft:plains"))
