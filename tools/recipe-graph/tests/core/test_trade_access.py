import unittest

from recipe_graph.checks.progression import scan_progression
from recipe_graph.checks.trade_access import check_offer, TRADER


class TradeAccessTests(unittest.TestCase):
    def setUp(self):
        self.offer = {"merchant": "pack:researcher", "tier": 3, "costs": [["emerald", 5], ["dust", 1]],
                      "variants": ["plains"], "result": ["goal", 4], "xp": 20, "uses": 8}
        self.low = dict(self.offer, tier=1, xp=5, costs=[["emerald", 2]], result=["tool", 1])
        self.mid = dict(self.low, tier=2, xp=15, costs=[["dust", 1]])
        self.scan = {"offers": [self.low, self.mid, self.offer], "thresholds": [0, 10, 70, 150, 250],
                     "stations": {"pack:researcher": ["station"]}}
        self.villages = [{"variant": "plains", "dimension": "world"}]
        self.routes = {"emerald", "station", "dust", "@dim/world"}

    def check(self):
        return check_offer(self.scan, self.offer, self.villages, self.routes)

    def test_upgrade_costs_and_both_payments(self):
        row = self.check()
        self.assertEqual(row["issues"], [])
        self.assertEqual(row["costs"], {"emerald": 9, "dust": 5})
        self.assertEqual([s["times"] for s in row["leveling"]], [2, 4])
        self.routes.remove("dust")
        self.assertEqual(self.check()["missing"], ["dust"])

    def test_no_mixing_villagers_or_locked_dimension(self):
        self.low["variants"] = ["desert"]
        self.assertTrue(self.check()["issues"])
        self.low["variants"] = ["plains"]
        self.low["xp"] = 0
        self.assertTrue(self.check()["issues"])
        self.routes.remove("@dim/world")
        self.assertNotIn("village", self.check())
        self.routes.remove("station")
        self.assertIsNone(self.check()["station"])

    def test_wandering_trader_pool_is_not_a_level(self):
        self.offer.update(merchant=TRADER, tier=2, variants=[])
        self.routes.add("@dim/minecraft:overworld")
        self.scan.update(mobSpawning=True, traderSpawning=False)
        self.assertTrue(self.check()["issues"])
        self.scan["traderSpawning"] = True
        self.assertEqual(self.check()["issues"], [])
        self.assertEqual(self.check()["leveling"], [])

    def test_missing_probe_metadata_does_not_grant_access(self):
        self.scan.pop("thresholds")
        self.scan.pop("stations")
        self.assertEqual(len(self.check()["issues"]), 2)

    def test_max_level_uses_previous_unlocked_trade(self):
        self.offer["tier"] = 5
        row = self.check()
        self.assertFalse(row["issues"])
        self.assertGreaterEqual(row["leveling"][-1]["xp"], 250)
        self.assertTrue(all(step["offer"]["tier"] <= step["level"] for step in row["leveling"]))

    def test_solve_without_gate_target_and_ancestor_assumptions(self):
        book = {k: {"tasks": [{"members": [k], "item": k}], "parents": ps}
                for k, ps in [("station", []), ("gate", ["station"]), ("goal", ["gate"])]}
        graph = {"health": {"interactions": {"server": {"trades": self.scan}}},
                 "mining": {"villages": self.villages},
                 "recipes": {k: {"id": k, "type": "minecraft:crafting_shaped",
                                 "inputs": [{"alts": [x]}], "outputs": [y]}
                             for k, x, y in [("normal", "gate", "goal"), ("recycle", "goal", "station"),
                                             ("locked", "gate", "station")]}}
        cfg = {"sources": ["emerald", "dust"], "dimensions": {"world": {"start": True, "mobs": []}}}
        def status():
            return scan_progression(graph, book, cfg)[1]["tradeChecks"][0]["status"]
        self.assertEqual(status(), "blocked")
        graph["recipes"]["locked"]["inputs"][0]["alts"] = ["dust"]
        self.assertEqual(status(), "candidate")
        graph["recipes"]["normal"]["inputs"][0]["alts"].append("dust")
        self.assertEqual(status(), "independent")
        del graph["recipes"]["normal"]
        self.assertEqual(status(), "independent")
