import unittest

from recipe_graph.adapters.project.extensions import unbound
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.sources.mining import build, load


class SaturnEvents(unittest.TestCase):
    def test_event_needs_travel_and_mining(self):
        cfg = {unbound.SATURN: {"requires": ["test:rocket"]}}
        data = load()
        data["worldLoot"] = {"unbound": {"supported": True, "hashed": True}}
        data["eventBlocks"] = list(unbound.world_blocks(data, cfg))
        rows, _ = build(data, cfg, {})
        consumers = index_graph(rows)[1]

        def solve(*items):
            return build_routes(rows, consumers, items, (), (), ())

        pick = "minecraft:diamond_pickaxe"
        amber = "unbound:tholin_amber"
        self.assertNotIn(amber, solve(pick))
        self.assertNotIn(amber, solve("test:rocket"))
        routes = solve("test:rocket", pick)
        self.assertEqual(routes[amber][0], 1)
        self.assertIn("unbound:helium_pearl", routes)
        self.assertNotIn(amber + "_ore", routes)

    def test_unknown_version_or_missing_dimension(self):
        cfg = {unbound.SATURN: {}}
        mod = {"jar": unbound.JAR, "sha256": "other"}

        def sources(dimensions):
            state = unbound.world_data({"mods": {"unbound": mod}}, None, None)
            return list(unbound.world_blocks({"worldLoot": {"unbound": state}, "runtime": True}, dimensions))

        self.assertFalse(sources(cfg))
        del mod["sha256"]
        self.assertFalse(sources(cfg))
        mod["sha256"] = unbound.SHA
        self.assertFalse(sources({}))
        self.assertEqual(len(sources(cfg)), 2)
