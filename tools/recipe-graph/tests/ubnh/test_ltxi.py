import unittest

from recipe_graph.extensions import ltxi
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.sources import mining


class LtxiTests(unittest.TestCase):
    dims = ["minecraft:overworld", "minecraft:the_nether", "unbound:moon"]
    berry = "ltxi:vitriol_berries"
    mushroom = "ltxi:gloom_shroom"

    def setUp(self):
        self.data = mining.load()
        self.data["worldLoot"] = {"ltxi": {"supported": True}}

    def scan(self):
        return ltxi.world_recipes(self.data, [], {}, self.dims)

    def test_berry_requires_moon_and_exploration(self):
        rows, _ = self.scan()
        def solve(*dims):
            return build_routes(rows, index_graph(rows)[1], ["@dim/" + d for d in dims], (), (), ())
        self.assertNotIn(self.berry, solve(*self.dims[:2]))
        self.assertEqual(solve(*self.dims)[self.berry][0], 1)
        self.assertEqual(solve(*self.dims[:1])[self.mushroom][0], 1)
        self.assertNotIn("ltxi:spark_fruit", index_graph(rows)[0])
        self.data["neoforge/biome_modifier"]["test:remove"] = {
            "type": "neoforge:remove_features", "features": "kubejs:basin_bilevine",
            "biomes": "new_horizoncore:moon_impact_basin"}
        self.assertNotIn(self.berry, index_graph(self.scan()[0])[0])

    def test_live_requires_positive_and_negative_controls(self):
        self.data["runtime"] = True
        self.assertFalse(self.scan()[0])
        probe = {"biomes": {"kubejs:basin_bilevine": ["new_horizoncore:moon_impact_basin"]},
                 "drops": {"ltxi:bilevine/0": [], "ltxi:bilevine/1": [self.berry]}}
        self.data["interactions"] = {"server": {"ltxi": probe}}
        rows, info = self.scan()
        self.assertEqual(info["evidence"][self.berry]["status"], "VERIFIED")
        self.assertEqual(len(rows), 1)
        probe["drops"]["ltxi:bilevine/0"] = [self.berry]
        self.assertFalse(self.scan()[0])

    def test_patched_server_requires_audited_content(self):
        mod = {"jar": ltxi.JAR, "sha256": "repacked", "contentSha256": ltxi.ACTIVE.server_digests["ltxi"]}
        self.assertTrue(ltxi.world_data({"mods": {"ltxi": mod}}, None, None)["supported"])
        mod["contentSha256"] = "unknown"
        self.assertFalse(ltxi.world_data({"mods": {"ltxi": mod}}, None, None)["supported"])

    def test_changed_data_cannot_grant_source(self):
        self.data["loot_table/blocks"]["ltxi:gloom_shroom"]["pools"] = []
        self.data["worldgen/configured_feature"]["ltxi:bilevine"]["config"]["layers"] = []
        self.assertFalse(self.scan()[0])
        self.assertFalse(ltxi.world_data({"mods": {"ltxi": {"jar": ltxi.JAR, "sha256": "other"}}},
                                         None, None)["supported"])
