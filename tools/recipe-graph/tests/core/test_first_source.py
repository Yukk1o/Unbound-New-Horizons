import unittest

from recipe_graph.checks import first_source
from recipe_graph.checks.conflict_probe import source_checks
from recipe_graph.checks.conflicts import samples, SHAPELESS
from recipe_graph.sources.mining import placement_evidence


class FirstSourceTests(unittest.TestCase):
    def setUp(self):
        self.row = {"id": "pair", "recipes": ["win", "lose"], "outputs": [["x", 1], ["y", 1]],
                    "domain": "minecraft:crafting", "overlap": "exact",
                    "probe": {"status": "CONFIRMED", "selected": "win", "other": "lose"},
                    "crafter": {"status": "CONFIRMED", "selected": "win"}}
        self.graph = {"solver": {"inactive": []}, "routes": {"y": {}},
                      "recipes": {"lose": {"inputs": [{"alts": ["ore"]}]}},
                      "producers": {"y": ["lose"]}}
        self.trial = {"lost": ["y", "downstream"], "quests": [{"quest": "q", "items": ["y"]}]}
        self.evidence = {"tables": 12, "loot": [], "rewards": []}
        self.trades = {"complete": True, "offers": [
            {"merchant": merchant, "tier": 1, "costs": [["y", 2]], "result": ["emerald", 1]}
            for merchant in ("pack:smith", "minecraft:wandering_trader")]}

    def assess(self):
        losers = first_source.candidates([self.row])
        return first_source.assess(self.graph, losers, self.trial, {"y": self.evidence})["items"]

    def test_only_direct_outputs_and_distinct_quests(self):
        found = self.assess()
        self.assertEqual(list(found), ["y"])
        self.assertEqual(found["y"]["status"], "high")
        self.assertEqual(found["y"]["quests"], ["q"])
        self.trial["lost"] = []
        self.assertEqual(self.assess()["y"]["status"], "retained")

    def test_missing_evidence_or_possible_sources_are_not_high(self):
        for evidence in ({}, {"tables": 1, "loot": ["chest"]}, {"tables": 1, "rewards": ["q"]},
                         {"tables": 1, "failedTables": 1}, {"tables": 1, "unknownTags": 1},
                         {"tables": 1, "actions": [{"after": "air", "drops": ["y"]}]}):
            self.evidence = evidence
            self.assertEqual(self.assess()["y"]["status"], "review")
        self.evidence = {"tables": 1}
        self.graph["producers"]["y"].append("alternative")
        self.assertEqual(self.assess()["y"]["status"], "review")
        self.graph["solver"]["inactive"] = ["alternative"]
        self.assertEqual(self.assess()["y"]["status"], "high")
        self.graph["recipes"]["lose"]["inputs"][0]["alts"].append("second")
        self.assertEqual(self.assess()["y"]["status"], "review")

    def test_block_drop_requires_placement_and_unique_ownership(self):
        table = "pack:custom"
        owner = {"blocks": [{"block": "y", "item": "y"}], "parents": []}
        loot = {"checked": 12, "hits": [{"item": "y", "table": table}], "owners": {table: owner}}
        server = {"targets": ["y"], "result": {"tagHits": [], "rewards": []}, "loot": loot,
                  "trades": self.trades}
        world = {"y": {"locations": [], "references": []}}

        def status(placements=world):
            self.evidence = source_checks("y", server, placements)
            return self.assess()["y"]["status"]

        self.assertEqual(status(), "high")
        self.assertTrue(self.evidence["selfDrops"][table]["excluded"])
        self.assertEqual(status(None), "review")
        self.assertEqual(status({"y": {"locations": [{"dimension": "moon"}], "references": []}}), "review")
        self.assertEqual(status({"y": {"locations": [], "references": ["structure/ruin"]}}), "review")
        server["result"]["tagHits"].append({"item": "y", "table": "pack:chest"})
        self.assertEqual(status(), "review")
        self.assertEqual(self.evidence["loot"], ["pack:chest"])
        server["result"]["tagHits"].clear()
        owner["parents"].append("pack:chest")
        self.assertEqual(status(), "review")
        owner["parents"].clear()
        owner["blocks"].append({"block": "ore", "item": "ore"})
        self.assertEqual(status(), "review")
        owner["blocks"].pop(0)
        self.assertEqual(status(), "review")
        loot.pop("owners")
        self.assertEqual(status(), "review")

    def test_trade_results_and_incomplete_scans(self):
        server = {"targets": ["y"], "result": {"tagHits": [], "rewards": []}, "loot": {"checked": 1}}

        def status():
            self.evidence = source_checks("y", server)
            return self.assess()["y"]["status"]

        self.assertEqual(status(), "review")
        server["trades"] = self.trades
        self.assertEqual(status(), "high")
        self.trades["failed"] = 1
        self.assertEqual(status(), "review")
        self.trades["failed"] = 0
        trader = self.trades["offers"].pop()
        self.assertEqual(status(), "review")
        self.trades["offers"].append(trader)
        for seller in self.trades["offers"]:
            offer = dict(seller, costs=[["emerald", 1], ["y", 1]], result=["y", 2])
            self.trades["offers"].append(offer)
            self.assertEqual(status(), "high")
            offer["costs"][1] = ["book", 1]
            self.assertEqual(status(), "review")
            self.assertEqual(self.evidence["trades"], [offer])
            self.assertIn("book", self.evidence["tradeNotes"][0])
            self.trades["offers"].pop()

    def test_world_references_are_separate_from_modeled_locations(self):
        owners = {"pack:table": {"blocks": [{"block": "y", "item": "y"}]}}
        data = {"interactions": {"server": {"loot": {"owners": owners}}},
                "loot_table/blocks": {"y": {}}, "structure": {"ruin": {"blocks": ["y"]}}}
        self.assertEqual(placement_evidence(data, {}), {})
        data["worldgen/configured_feature"] = {"tree": {"state": {"Name": "y"}}}
        world = placement_evidence(data, {})["y"]
        self.assertEqual(world["references"], ["structure/ruin", "worldgen/configured_feature/tree"])
        self.assertEqual(world["locations"], [])
        world = placement_evidence(data, {("moon", "y", "ore"): ["vein"]})["y"]
        self.assertEqual(world["locations"], [{"dimension": "moon", "kind": "ore", "sources": ["vein"]}])

    def test_first_probe_scans_even_without_block_loot(self):
        data = {'firstProbes': ['pack:machine', '@built/pack:machine', 'fluid:pack:oil'],
                'structure': {'ruin': {'blocks': ['pack:machine']}}, 'worldgen/configured_feature': {'ore': {}}}
        self.assertEqual(placement_evidence(data, {}), {
            'pack:machine': {'locations': [], 'references': ['structure/ruin']}})

    def test_template_pool_comment_preserves_strings(self):
        from recipe_graph.sources.mining import add
        data = {}
        add(data, 'data/example/worldgen/template_pool/sign.json',
            b'{\n // docs\n "name":"example:road//sign", "elements":[] }')
        self.assertEqual(data['worldgen/template_pool']['example:sign']['name'], 'example:road//sign')

    def test_growth_substrate_is_not_generated(self):
        owners = {"pack:custom": {"blocks": [{"block": "y", "item": "y"}]}}
        config = {"block": "moss", "can_be_placed_on": "y", "cant_be_placed_on": "#pack:glass"}
        data = {"interactions": {"server": {"loot": {"owners": owners}}},
                "loot_table/blocks": {"y": {}}, "structure": {"ruin": {"blocks": ["stone"]}},
                "tags/block": {"pack:glass": ["#pack:colored"], "pack:colored": ["y"]},
                "worldgen/configured_feature": {"growth": {"config": config}}}
        self.assertEqual(placement_evidence(data, {})["y"]["references"], [])
        config["block"] = "#pack:glass"
        self.assertEqual(placement_evidence(data, {})["y"]["references"],
                         ["worldgen/configured_feature/growth"])

    def test_other_wins_and_partial_overlap(self):
        self.row["crafter"] = {"status": "UNVERIFIED"}
        self.assertEqual(self.assess()["y"]["status"], "review")
        self.row["crafter"] = {"status": "CONFIRMED", "selected": "lose"}
        self.assertFalse(self.assess())
        self.row["overlap"] = "partial"
        self.assertFalse(self.assess())

    def test_machine_requires_execution_reverse_and_access(self):
        test = {"mode": "ticks", "cold": {"id": "win", "outputs": [["x", 1]]}}
        self.row.update(domain="mbd2:demo", probe={"status": "MATCHED", "execution": test})
        self.row.pop("crafter")
        self.assertEqual(self.assess()["y"]["status"], "review")
        test["reversed"] = test["cold"]
        test["outputAccess"] = {"y": {"guiInput": False, "insertingSides": 0}}
        self.assertEqual(self.assess()["y"]["status"], "high")
        test["outputAccess"]["y"]["insertingSides"] = 1
        self.assertEqual(self.assess()["y"]["status"], "review")
        test["reversed"] = {"id": "lose", "outputs": [["y", 1]]}
        self.assertFalse(self.assess())

    def test_scan_collects_both_outputs_without_duplicating_sample(self):
        records = [{"id": key, "type": SHAPELESS, "json": {"ingredients": [{"item": "ore"}],
                    "result": {"id": key}}} for key in "abc"]
        targets = set()
        self.assertEqual(len(samples(records, {}, targets=targets)), 1)
        self.assertEqual(targets, set("abc"))
