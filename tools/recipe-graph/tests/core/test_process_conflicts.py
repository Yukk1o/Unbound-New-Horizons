import unittest

from recipe_graph.checks.conflicts import scan
from recipe_graph.checks.conflict_probe import observation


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
