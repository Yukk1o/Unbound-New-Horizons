import gzip
import json
import unittest

from recipe_graph.checks.first_copy import access_path
from recipe_graph.collection.collect import DEFAULT_L0
from recipe_graph.extensions import abyssia, supplementaries
from recipe_graph.adapters.project.extensions import unbound
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.sources import containers, mining, world_sources
from recipe_graph.sources.spawns import biome_index


class StructureAccessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.l0 = json.loads(gzip.decompress(DEFAULT_L0.read_bytes()))
        cls.data = mining.load()
        state = cls.data["worldLoot"] = dict(cls.l0["worldLoot"])
        state["unbound"] = unbound.world_data(cls.l0, None, None)
        abyssia.world_rules(state, cls.l0, None)
        supplementaries.world_rules(state, cls.l0, None)

    def test_abyssia_normal_preset_wins_over_climate_tags(self):
        membership = abyssia.base_biomes(self.data)
        worlds, _, _ = biome_index(dict(self.data, baseBiomes=membership))
        self.assertIn("minecraft:overworld", worlds["abyssia:deep_fissure"])
        self.assertIn("minecraft:overworld", worlds["minecraft:plains"])
        self.assertNotIn("minecraft:overworld", worlds["biomesoplenty:volcanic_plains"])
        stale = dict(self.data["worldLoot"], abyssia=dict(supported=False))
        self.assertFalse(abyssia.base_biomes(dict(self.data, worldLoot=stale)))
        replaced = dict(self.data["worldLoot"])
        world_sources.ingest_preset(replaced, {"dimensions": {}})
        self.assertFalse(abyssia.base_biomes(dict(self.data, worldLoot=replaced)))

    def test_thalassia_climate_is_excluded_from_stronghold_generation(self):
        _, expand, _ = biome_index(self.data)
        excluded = expand("#unbound:thalassia")
        self.assertIn("unbound:thalassia_ocean", excluded)
        self.assertLessEqual(excluded, expand("#minecraft:is_overworld"))
        biomes = expand(self.data["worldgen/structure"]["minecraft:stronghold"]["biomes"])
        self.assertFalse(biomes & excluded)
        self.assertIn("minecraft:plains", biomes)

    def test_rocket_cannot_substitute_for_one_space_ship(self):
        rules = unbound.travel_rules(self.data)
        rules["minecraft:overworld"] = dict(start=True)
        rules["minecraft:the_end"] = dict(requires=["a:portal"])
        self.assertEqual(len(rules["unbound:solar_system"]["requiresAny"][0]), 10)
        recipes, info = mining.build(self.data, rules, {})
        recipes = [r for r in recipes if r["id"].startswith("@travel/")]
        def solve(*items):
            return build_routes(recipes, index_graph(recipes)[1], [*info["starts"], *items], (), (), ())
        route = solve("unbound:deep_space_rocket", "unbound:ship_moth")
        self.assertNotIn("@dim/unbound:thalassia", route)
        self.assertNotIn("@dim/unbound:pluto", route)
        for ship in ("unbound:ship_swift", "unbound:ship_hornet"):
            route = solve(ship)
            self.assertIn("@dim/unbound:pluto", route)
            self.assertIn("@dim/unbound:thalassia", route)
        access = access_path("unbound:thalassia", rules, route)
        self.assertEqual([r["dimension"] for r in access], ["unbound:thalassia", "unbound:thalassia_system",
                                                             "unbound:solar_system", "minecraft:overworld"])
        rift = ["a:portal", "unbound:rift_thread", "unbound:rift_shuttle", "unbound:module_eyelid"]
        self.assertIn("@dim/unbound:eye", solve(*rift))
        for i in range(len(rift)):
            self.assertNotIn("@dim/unbound:eye", solve(*rift[:i], *rift[i+1:]))
        self.assertFalse(unbound.travel_rules(dict(self.data, worldLoot={"unbound": {"supported": True}})))

    def test_galleon_processor_and_exclusion_are_version_checked(self):
        key, dim = "supplementaries:galleon", "minecraft:overworld"
        obj = self.data["worldgen/structure"][key]
        bindings = {(dim, key): ({key + "/galleon"}, set())}
        def ships(data):
            return containers.resolve(data, bindings, {dim: dict(start=True)}, {"supplementaries:globe"})[0]
        recipe, = ships(self.data)
        self.assertEqual(recipe["inputs"][0]["alts"], ["@dim/minecraft:overworld"])
        self.assertIn("supplementaries:loot/galleon/chest", recipe["id"])
        self.assertFalse(containers.direct_templates(self.data, obj, "minecraft:barrel"))
        self.assertFalse(ships(dict(self.data, worldLoot=dict(self.data["worldLoot"], supplementaries={}))))
        self.assertFalse(ships({**self.data, "worldgen/processor_list": {supplementaries.PROCESSOR: {}}}))

    def test_nonstandard_chest_table_can_be_overridden(self):
        state = {}
        key = "a:loot/ship"
        world_sources.ingest_table(state, key, {"type": "minecraft:chest"})
        self.assertIn(key, state["chestTables"])
        world_sources.ingest_table(state, key, {"type": "minecraft:block"})
        self.assertNotIn(key, state["chestTables"])
