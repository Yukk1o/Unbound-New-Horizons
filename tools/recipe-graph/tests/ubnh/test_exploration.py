import json
import unittest

from recipe_graph.extensions import forestry
from recipe_graph.graph.mobdrops import build_routes, index_graph
from recipe_graph.paths import PROFILE_DIR
from recipe_graph.sources import mining


class ExplorationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dimensions = json.loads((PROFILE_DIR / "audit_config.json").read_text("utf8"))["progression"]["dimensions"]

    def test_chests_archaeology_and_vault(self):
        data = mining.load()
        data["structureLoot"] = ["minecraft:*_smithing_template", "minecraft:disc_fragment_5"]
        recipes, meta = mining.build(data, self.dimensions, {})
        rows = [r for r in recipes if "/loot/" in r["id"]]
        producers, consumers = index_graph(rows)
        self.assertTrue(all(r["id"].startswith("@salvage/") for r in rows))
        self.assertNotIn("minecraft:bolt_armor_trim_smithing_template", producers)
        self.assertNotIn("minecraft:iron_ingot", producers)
        routes = build_routes(rows, consumers, meta["starts"], (), (), ())
        self.assertEqual(routes["minecraft:disc_fragment_5"][0], 1)
        host = "minecraft:host_armor_trim_smithing_template"
        self.assertNotIn(host, routes)
        self.assertIn(host, build_routes(rows, consumers, meta["starts"] + ["minecraft:brush"], (), (), ()))
        self.assertNotIn("minecraft:netherite_upgrade_smithing_template", routes)
        data["worldLoot"] = {"chestTables": {"minecraft:chests/ancient_city": {}}}
        self.assertFalse(any("minecraft:disc_fragment_5" in r["outputs"]
                             for r in mining.build(data, self.dimensions, {})[0]))

    def test_hive_and_bee_breeding(self):
        data = mining.load()
        cfg = {"sha256": forestry.SHA, "rate": 1}
        data["worldLoot"] = {"forestry": cfg}
        tags = {"item": {"forestry:scoops": ["forestry:scoop"], "minecraft:flowers": ["minecraft:poppy"]},
                "block": {"forestry:flowers/vanilla": ["minecraft:poppy"]}}
        raw = {"first": "forestry:meadows", "second": "forestry:forest",
               "result": "forestry:common", "chance": 0.15}
        records = [{"id": "bee", "type": "forestry:bee_mutation", "json": raw}]

        def solve(*seeds):
            rows, _ = forestry.world_recipes(data, records, tags, self.dimensions)
            return build_routes(rows, index_graph(rows)[1], ["@dim/minecraft:overworld", *seeds], (), (), ())

        scoop = "forestry:scoop"
        self.assertNotIn("forestry:honey_comb", solve())
        self.assertIn("forestry:honey_comb", solve(scoop))
        self.assertNotIn("forestry:mysterious_comb", solve(scoop))
        self.assertIn("forestry:mysterious_comb", solve(scoop, "@dim/minecraft:the_end"))
        parents = [scoop, "forestry:apiary", "minecraft:poppy"]
        for i in range(3):
            self.assertNotIn("@bee/forestry:common", solve(*(parents[:i] + parents[i+1:])))
        self.assertIn("@bee/forestry:common", solve(*parents))
        raw["conditions"] = [{"type": "forestry:cave"}]
        self.assertNotIn("@bee/forestry:common", solve(*parents))
        cfg["rate"] = 0
        self.assertNotIn("forestry:honey_comb", solve(*parents))
        cfg.update(rate=1, sha256="different")
        self.assertNotIn("forestry:honey_comb", solve(*parents))
