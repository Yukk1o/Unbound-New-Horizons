import unittest

from recipe_graph.extensions import mekanismelements as pump
from recipe_graph.graph.mobdrops import build_routes, index_graph
from recipe_graph.sources.mining import load


class SeawaterTests(unittest.TestCase):
    def setUp(self):
        self.data = load()
        self.mod = {"jar": pump.JAR, "sha256": pump.SHA}

    def rows(self):
        state = pump.world_data({"mods": {"mekanismelements": self.mod}}, None, {})
        self.data["worldLoot"] = {"mekanismelements": state}
        return pump.world_recipes(self.data, [], {}, {pump.DIM: {"start": True}})[0]

    def test_pump_gates(self):
        rows = self.rows()
        self.assertEqual(rows[0]["fluidOutputs"], {pump.FLUID: 200})
        self.assertTrue(rows[0]["inputs"][-1]["machine"])
        seeds = {"@dim/" + pump.DIM, "fluid:minecraft:water", pump.PUMP}
        def routes(items):
            return build_routes(rows, index_graph(rows)[1], sorted(items), (), (), ())
        for item in seeds:
            self.assertNotIn(pump.FLUID, routes(seeds - {item}))
        self.assertEqual(routes(seeds)[pump.FLUID][0], 1)

    def test_unverified_pump_or_biome(self):
        self.mod["sha256"] = "changed"
        self.assertFalse(self.rows())
        del self.mod["sha256"]
        self.data["runtime"] = True
        self.assertFalse(self.rows())
        self.mod["sha256"] = pump.SHA
        self.data["tags/worldgen/biome"]["minecraft:is_ocean"] = ["minecraft:warped_forest"]
        self.assertEqual([r["outputs"] for r in self.rows()], [[pump.AIR]])

    def test_compressor_requires_machine(self):
        rows = self.rows()
        consumers = index_graph(rows)[1]
        self.assertNotIn(pump.AIR, build_routes(rows, consumers, [], (), (), ()))
        routes = build_routes(rows, consumers, [pump.COMPRESSOR], (), (), ())
        self.assertEqual(routes[pump.AIR][0], 1)
        self.assertNotIn(pump.FLUID, routes)
