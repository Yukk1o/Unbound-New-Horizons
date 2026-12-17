import unittest

from recipe_graph.checks.progression import scan_progression
from recipe_graph.checks.trade_access import check_offer, opening_stock, purchase_stock, purchase_proofs, TRADER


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

    def test_spent_purchase_is_not_available_for_crafting(self):
        sample = {"payments": [], "sales": [{"cost": ["coin", 2], "result": ["part", 5]},
                                             {"cost": ["part", 4], "result": ["machine", 1]}]}
        self.assertEqual(purchase_stock(sample), ({"coin": 2}, {"part": 1, "machine": 1}))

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

    def test_credit_only_after_actual_payment(self):
        spend = {"cost": ["gem", 2], "result": ["tool", 1]}
        sell = {"cost": ["ore", 4], "result": ["gem", 5]}
        self.assertEqual(opening_stock([spend, sell, spend]), {"gem": 2, "ore": 4})
        self.assertEqual(opening_stock([sell, spend, spend]), {"ore": 4})

    def test_purchase_counts_and_no_borrowing_from_other_variants(self):
        self.offer["costs"] = [["emerald", 5]]
        sale = {"cost": ["emerald", 5], "result": ["goal", 4]}
        witness = {"seed": 123, "payments": [], "stages": [1, 2], "sales": [sale] * 3}
        trial = {"merchant": "pack:researcher", "variant": "plains", "tested": 2,
                 "targets": {"goal": {"matches": 1, "witness": witness}}}
        self.scan["trials"] = [trial]
        def proofs(n):
            return purchase_proofs(self.scan, self.check(), n, self.villages, dict.fromkeys(self.routes))
        self.assertEqual(proofs(5)[0]["stock"], {"emerald": 10})
        self.assertFalse(proofs(13))
        trial["variant"] = "desert"
        self.assertFalse(proofs(4))
        trial["variant"] = "plains"
        trial["error"] = "incomplete"
        self.assertFalse(proofs(4))

    def test_buying_one_objective_does_not_complete_the_quest(self):
        self.offer.update(tier=1, costs=[["emerald", 5]])
        witness = {"seed": 7, "payments": [], "stages": [],
                   "sales": [{"cost": ["emerald", 5], "result": ["goal", 4]}]}
        self.scan["trials"] = [{"merchant": "pack:researcher", "variant": "plains", "tested": 1,
                                "steps": [], "reached": [], "targets": {"goal": {"matches": 1, "witness": witness}}}]
        book = {"pre": {"tasks": [{"item": "gate", "members": ["gate"]}], "parents": []},
                "later": {"parents": ["pre"], "tasks": [{"item": i, "members": [i]} for i in ("goal", "gate")]}}
        graph = {"health": {"interactions": {"server": {"trades": self.scan}}},
                 "mining": {"villages": self.villages},
                 "recipes": {"r": {"id": "r", "type": "pack:craft", "inputs": [{"alts": ["gate"]}],
                                   "outputs": ["goal"]}}}
        cfg = {"sources": ["emerald", "station"], "dimensions": {"world": {"start": True, "mobs": []}}}
        _, stats = scan_progression(graph, book, cfg)
        row = stats["tradeChecks"][0]
        self.assertEqual(row["status"], "partial")
        self.assertEqual(row["afterPurchases"]["missing"], ["gate"])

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

    def test_indirect_trade_requires_independent_stock_and_new_output(self):
        self.offer.update(tier=1, costs=[["emerald", 5]])
        sale = {"cost": ["emerald", 5], "result": ["goal", 4]}
        trial = {"merchant": "pack:researcher", "variant": "plains", "tested": 1,
                 "steps": [], "reached": [], "targets": {},
                 "bundle": {"seed": 9, "payments": [], "sales": [sale]}}
        self.scan["trials"] = [trial]
        book = {x: {"parents": parents, "tasks": [{"item": x, "members": [x]}]}
                for x, parents in [("gate", []), ("tool", ["gate"]), ("machine", ["tool"])]}
        graph = {"health": {"interactions": {"server": {"trades": self.scan}}},
                 "mining": {"villages": self.villages},
                 "recipes": {k: {"id": k, "type": "minecraft:crafting_shaped",
                                  "inputs": [{"alts": [x]}], "outputs": [y]}
                             for k, x, y in [("normal", "gate", "goal"), ("assemble", "goal", "machine")]}}
        cfg = {"sources": ["emerald", "station", "gate"], "dimensions": {"world": {"start": True, "mobs": []}}}

        def run():
            return scan_progression(graph, book, cfg)[1]["indirectTrades"]

        row, = run()
        self.assertEqual((row["parent"], row["quest"], row["used"]), ("gate", "machine", ["goal"]))
        self.assertEqual(row["path"]["machine"]["recipe"], "assemble")
        cfg["sources"].append("machine")
        self.assertFalse(run())
        cfg["sources"].pop()
        sale["cost"][0] = "machine"
        self.assertFalse(run())
        sale["cost"][0] = "emerald"
        trial["bundle"]["sales"].append({"cost": ["emerald", 1], "result": ["gate", 1]})
        self.assertFalse(run())

    def test_do_not_pool_separate_merchant_samples(self):
        def sale(item):
            return {"cost": ["emerald", 1], "result": [item, 1]}
        self.scan["trials"] = [dict(merchant="pack:researcher", variant="plains", tested=1,
                                    steps=[], reached=[], targets={},
                                    bundle=dict(seed=i, payments=[], sales=[sale(x)]))
                               for i, x in enumerate(("a", "b"))]
        book = {x: {"parents": ps, "tasks": [{"item": x, "members": [x]}]}
                for x, ps in [("gate", []), ("machine", ["gate"])]}
        recipe = {"id": "build", "type": "minecraft:crafting_shaped", "outputs": ["machine"],
                  "inputs": [{"alts": ["a"]}, {"alts": ["b"]}]}
        graph = {"health": {"interactions": {"server": {"trades": self.scan}}},
                 "mining": {"villages": self.villages}, "recipes": {"build": recipe}}
        cfg = {"sources": ["emerald", "station"], "dimensions": {"world": {"start": True, "mobs": []}}}
        self.assertFalse(scan_progression(graph, book, cfg)[1]["indirectTrades"])
        self.scan["trials"][0]["bundle"]["sales"].append(sale("b"))
        row, = scan_progression(graph, book, cfg)[1]["indirectTrades"]
        self.assertEqual(row["used"], ["a", "b"])
        recipe["outputCount"] = 1
        recipe["inputs"][0]["count"] = 3
        row, = scan_progression(graph, book, cfg)[1]["indirectTrades"]
        self.assertEqual(row["questCoverage"]["inventory"]["shortage"], {"a": 2})
