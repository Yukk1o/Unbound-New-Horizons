import unittest

from recipe_graph.checks.conflicts import scan, sample, samples
from recipe_graph.checks.conflict_probe import observation, analyze as impact


TAGS = {"item": {"c:iron": ["iron", "other"]}, "fluid": {"water": ["water"]}, "chemical": {}}


def recipe(rid, kind, **raw):
    return {"id": rid, "type": kind, "json": dict(raw, type=kind)}


def mmcr(rid, pool="press", amount=100, item="iron"):
    return recipe(rid, "mmcr:machine_recipe", recipe_pool=pool, requirements=[
        {"type": "minecraft:item", "item": {"item": item}, "count": 2},
        {"type": "minecraft:fluid", "fluid": {"fluid": "water"}, "amount": amount},
        {"type": "minecraft:item", "io": "output", "stack": {"id": rid}}])


def mbd(rid, machine="pack:press", mold="die", resource="water"):
    return recipe(rid, machine, priority=0, duration=20, inputs={
        "item": [{"content": {"item": mold}, "chance": 0}, {"content": {"tag": "c:iron"}}],
        "fluid": [{"content": {"fluid": resource, "amount": 100}}],
        "mek_chemical": [{"content": {"chemical": "oxygen", "amount": 5}}]},
        outputs={"item": [{"content": {"item": rid}}], "fluid": [{"content": {"fluid": "waste", "amount": 40}}]})


def cast(rid, mold="die", kind="casting_table"):
    return recipe(rid, "modernfoundry:" + kind, cast={"item": mold},
                  fluid={"tag": "water", "amount": 50}, result=rid)


def analyze(*rows, enabled=("mbd2", "mmcr", "modernfoundry")):
    return scan(rows, TAGS["item"], registries=TAGS, enabled=enabled)


class ProcessTests(unittest.TestCase):
    def test_machine_samples_are_shared_without_inferring_a_blocker(self):
        records = [mmcr(x) for x in "abc"]
        for r in records:
            del r["json"]["requirements"][1]
        rows, _ = analyze(*records)
        cases = samples(records, TAGS["item"], registries=TAGS, enabled=("mmcr",))
        self.assertEqual(len(rows), 3)
        self.assertEqual(cases, [dict(domain="mmcr:press", materials=["iron"], amounts=[2], energy=0)])
        case = dict(cases[0], method="mmcr.search", matches=["a", "b", "c"], first="c")
        graph = {"snapshot": {"source": "runtime"},
                 "health": {"interactions": {"server": {"conflicts": [case]}}}}
        report = impact(graph, {"active": rows, "ignored": []}, {})
        self.assertEqual(report["counts"], {"MATCHED": 3})
        self.assertEqual(report["channels"]["machine"]["excluded"], [])
        self.assertEqual(rows[0]["probe"]["first"], "c")
        for checks in ([], [case, case], [dict(case, matches=["a"])], [dict(case, energy=1)],
                       [dict(case, amounts=[1])], [dict(case, method="mbd2.lookup")],
                       [dict(case, error="failed")], [dict(case, first="d")]):
            self.assertEqual(observation(rows[0], checks)["status"], "UNVERIFIED")

    def test_mbd_lookup_uses_quantities_power_and_type(self):
        a, b = mbd("a"), mbd("b")
        for r in (a, b):
            inputs = r["json"]["inputs"]
            inputs.pop("mek_chemical")
            inputs["item"].pop(0)
            inputs["forge_energy"] = [{"content": 50, "perTick": True}]
        hit, = analyze(a, b)[0]
        case, = samples([a, b], TAGS["item"], registries=TAGS, enabled=("mbd2",))
        self.assertEqual(case["energy"], 50)
        self.assertEqual(dict(zip(case["materials"], case["amounts"])), {"iron": 1, "fluid:water": 100})
        case.update(method="mbd2.lookup", matches=["b", "a"], first="b")
        self.assertEqual(observation(hit, [case])["status"], "MATCHED")
        self.assertEqual(observation(hit, [dict(case, domain="mbd2:other")])["status"], "UNVERIFIED")

    def test_cache_is_not_a_switch_or_a_first_source(self):
        row = {"recipes": ["a", "b"], "domain": "mbd2:test", "inputs": ["iron"], "overlap": "exact",
               "process": {"amounts": [[1, 1]], "roles": [["input", "input"]], "conditions": [{}, {}],
                           "results": [[["x", 1]], [["y", 2]]]}}
        run = dict(id="a", ticks=10, duration=10, status="IDLE", outputs=[["x", 1]])
        alternate = dict(run, id="b", requested="b", outputs=[["y", 2]])
        case = dict(sample(row), matches=["a", "b"], first="a", method="mbd2.lookup",
                    execution=run, trials=[alternate])
        evidence = observation(row, [case])["execution"]
        self.assertEqual(evidence["cache"], ["b"])
        self.assertFalse(evidence["seeded"])
        self.assertEqual(evidence["cold"]["id"], "a")
        alternate["seeded"] = dict(alternate, repeat=alternate.copy())
        switched = observation(row, [case])
        self.assertEqual(switched["status"], "MATCHED")
        self.assertEqual(switched["execution"]["repeat"], ["b"])
        for change in (dict(ticks=9), dict(status="WORKING"), dict(outputs=[["y", 3]]), dict(id="c")):
            alternate["seeded"] = dict(alternate, **change)
            self.assertFalse(observation(row, [case])["execution"]["seeded"])
        case["execution"] = dict(run, outputs=[["x", 2]])
        self.assertNotIn("cold", observation(row, [case])["execution"])

    def test_mmcr_requires_both_commits(self):
        a, b = mmcr("a"), mmcr("b")
        for r in (a, b):
            del r["json"]["requirements"][1]
        hit, = analyze(a, b)[0]
        run = dict(id="a", inputs=True, done=False, outputs=[["a", 1]])
        case = dict(sample(hit), matches=["a", "b"], first="a", method="mmcr.search", execution=run)
        self.assertNotIn("cold", observation(hit, [case])["execution"])
        run["done"] = True
        self.assertEqual(observation(hit, [case])["execution"]["cold"], run)

    def test_probe_scope(self):
        a, b = mmcr("a"), mmcr("b")
        self.assertIsNone(sample(analyze(a, mmcr("c", amount=200))[0][0]))
        self.assertIsNone(sample(analyze(cast("a"), cast("b"))[0][0]))
        self.assertIsNone(sample(analyze(mbd("a"), mbd("b"))[0][0]))
        self.assertEqual(samples([a, b], TAGS["item"]), [])

    def test_mmcr_pool_and_counts(self):
        a, b = mmcr("a"), mmcr("b", amount=200)
        b["json"]["requirements"].reverse()
        rows, stats = analyze(a, b, mmcr("c", pool="other"))
        self.assertEqual(stats["extensions"], {"mmcr": 3})
        hit, = rows
        self.assertEqual(hit["overlap"], "partial")
        self.assertEqual(hit["process"]["amounts"][hit["inputs"].index("fluid:water")], [100, 200])
        self.assertEqual(analyze(a, b, enabled=())[1]["parsed"], 0)
        self.assertEqual(observation(hit, [])["status"], "UNVERIFIED")

    def test_machine_roles_and_multiple_outputs(self):
        a, b = mbd("a"), mbd("b")
        b["json"]["inputs"]["item"][1]["content"] = {"item": "iron"}
        hit, = analyze(a, b)[0]
        self.assertEqual(hit["overlap"], "partial")
        self.assertIn(["catalyst", "catalyst"], hit["process"]["roles"])
        self.assertIn("chem:oxygen", hit["inputs"])
        self.assertIn(("fluid:waste", 40), hit["process"]["results"][0])
        for other in (mbd("c", mold="rod"), mbd("d", machine="other"), mbd("e", resource="oil")):
            self.assertFalse(analyze(a, other)[0])
        a["json"]["data"] = {"htr_tier": 1}
        b["json"]["data"] = {"htr_tier": 2}
        self.assertFalse(analyze(a, b)[0])

    def test_unresolved_conditions_do_not_grant_matches(self):
        a, b, c = mbd("a"), mbd("b"), mmcr("c")
        a["json"]["inputs"]["fluid"][0]["perTick"] = True
        b["json"]["inputs"]["item"][0]["chance"] = 0.4
        c["json"]["requirements"][0]["item"] = {"tag": "unknown"}
        rows, stats = analyze(a, b, c)
        self.assertFalse(rows)
        self.assertEqual(stats["parsed"], 0)
        self.assertEqual(sum(stats["skipped"].values()), 3)

    def test_casting_domains_and_mold_consumption(self):
        a, b = cast("a"), cast("b")
        b["json"]["cast_consumed"] = True
        hit, = analyze(a, b, cast("c", "gear"), cast("d", kind="casting_basin"))[0]
        self.assertIn(["cast", "consumedCast"], hit["process"]["roles"])
        self.assertEqual(hit["overlap"], "partial")

    def test_melting_intersection_and_temperature(self):
        a = recipe("a", "modernfoundry:melting", ingredient={"item": "iron"}, temperature=0,
                   result={"fluid": "a", "amount": 100})
        b = recipe("b", "modernfoundry:ore_melting", temperature=600, rate="metal",
                   ingredient={"type": "neoforge:intersection", "children": [{"tag": "c:iron"}, {"item": "iron"}]},
                   result={"fluid": "b", "amount": 50})
        hit, = analyze(a, b)[0]
        self.assertEqual(hit["process"]["conditions"][1]["temperature"], 600)
        self.assertEqual(hit["inputs"], ["iron"])
        self.assertEqual(hit["overlap"], "partial")

    def test_alloy_catalyst_and_deduplication(self):
        def alloy(key):
            return recipe(key, "modernfoundry:alloy", temperature=500,
                          inputs=[{"fluid": "water", "amount": 100, "catalyst": True},
                                  {"fluid": "lava", "amount": 50}], result={"fluid": key, "amount": 10})
        a, b = alloy("a"), alloy("b")
        hit, = analyze(a, b)[0]
        self.assertIn(["catalyst", "catalyst"], hit["process"]["roles"])
        b["json"]["result"] = a["json"]["result"]
        self.assertFalse(analyze(a, b)[0])
