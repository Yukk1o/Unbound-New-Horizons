from copy import deepcopy
import unittest

from recipe_graph.adapters.project.probe import prepare_cases
from recipe_graph.checks.first_copy import collect
from recipe_graph.adapters.project.extensions import new_horizoncore as press
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.graph.machines import attach_machines


FLUID = "immersiveengineering:creosote"


def trial(name, mold, state, count=8, amount=500, power=1024):
    start = [[press.POWDER, count], [mold, 1] if mold else []]
    return dict(name=name, mold=mold, powder=press.POWDER, count=count, fluid=FLUID, rate=power,
                rejectsCoke=True, rejectsWater=True, amount=amount, filled=amount, fluidId=FLUID,
                start=start, end=[*start, []], remaining=amount, ticks=200, progress=0, duration=0,
                used=0, stored=60000 if power else 0, received=60000 if power else 0, capacity=60000,
                canExtract=False, simulatedExtract=0, state=state)


class ElectrodeTests(unittest.TestCase):
    def setUp(self):
        self.jar = dict(sha256=press.JAR_SHA256)
        self.tags = {"fluid": {press.TAG: [FLUID]}}
        self.trials = [trial("full", x, 2) for x in press.MOLDS] + [
            trial("no_mold", "", 4), trial("short_powder", press.MOLDS[0], 3, count=7),
            trial("short_fluid", press.MOLDS[0], 3, amount=499), trial("no_power", press.MOLDS[0], 2, power=0)]
        self.server = dict(codecSnapshot="digest", electrodePress=dict(block=press.BLOCK, trials=self.trials))
        self.live = dict(meta=dict(source="runtime", probeSnapshot="digest"), interactions=dict(server=self.server),
                         registeredItems=[press.OUTPUT, press.POWDER, press.BLOCK, *press.MOLDS])

    def test_blocked_in_both_graphs_even_with_all_inputs(self):
        for doc in ({}, self.live):
            rows, evidence = press.machine_sources(self.jar, doc, self.tags)
            self.assertEqual(evidence[press.OUTPUT]["status"], "BLOCKED")
            self.assertIs(evidence[press.OUTPUT]["observed"], bool(doc))
            row, = rows
            self.assertEqual(row["inputs"][1]["alts"], ["fluid:" + FLUID])
            self.assertTrue(row["inputs"][2]["tool"])
            self.assertEqual(row["inputs"][2]["alts"], press.MOLDS)
            self.assertEqual(row["outputCount"], 2)
            attach_machines(rows, [], {})
            self.assertEqual(row["machineState"], "machine")
            producers, consumers = index_graph(rows)
            self.assertIn(press.OUTPUT, producers)
            self.assertFalse(consumers)
            supplied = {x for s in row["inputs"] for x in s["alts"]}
            self.assertNotIn(press.OUTPUT, build_routes(rows, consumers, supplied, (), (), ()))
            self.assertIn(press.OUTPUT, build_routes(rows, consumers, supplied, (), (), [press.OUTPUT]))

    def test_unbound_or_incomplete_observation_never_confirms(self):
        def check(doc, jar=None, tags=None):
            rows, evidence = press.machine_sources(jar or self.jar, doc, self.tags if tags is None else tags)
            self.assertEqual(evidence[press.OUTPUT]["status"], "UNSUPPORTED")
            self.assertTrue(rows[0]["blockedReason"])
        check({}, jar=dict(sha256="other"))
        check(self.live, tags={})
        check(self.live, tags={"fluid": {press.TAG: [FLUID, "other:oil"]}})
        check(dict(self.live, registeredItems=[]))
        check(dict(self.live, meta=dict(self.live["meta"], staticTagFallback=["fluid"])))
        check(dict(self.live, meta=dict(self.live["meta"], probeSnapshot="stale")))
        check(dict(self.live, interactions=dict(server=dict(self.server, electrodePressError="aborted"))))
        for key, value in [("canExtract", True), ("stored", 0), ("used", 100),
                           ("state", 4), ("ticks", 0), ("end", [[], [], [press.OUTPUT, 2]])]:
            copy = deepcopy(self.live)
            copy["interactions"]["server"]["electrodePress"]["trials"][0][key] = value
            check(copy)
        self.trials[0] = self.trials[1]
        check(self.live)
        self.trials.pop()
        check(self.live)

    def test_blocked_operation_does_not_override_another_source(self):
        rows, evidence = press.machine_sources(self.jar, self.live, self.tags)
        graph = dict(recipes={press.RECIPE: rows[0]}, producers={press.OUTPUT: [press.RECIPE]},
                     solver=dict(inactive=[press.RECIPE]), routes={},
                     health=dict(firstProbes=[press.OUTPUT], evidence=dict(observations={press.OUTPUT: [evidence[press.OUTPUT]]})))
        quests = {"book": {"quests": {}}}
        self.assertEqual(collect(graph, quests)[press.OUTPUT]["status"], "BLOCKED")
        graph["routes"][press.OUTPUT] = dict(phase=3)
        self.assertEqual(collect(graph, quests)[press.OUTPUT]["status"], "ESCAPABLE")

    def test_prepare_targets_and_creosote_tag(self):
        targets = {"original"}
        cases = prepare_cases("/*RG_PRESS_FLUIDS*/[]", dict(tags=self.tags, removedOutputs={"old": []}), targets)
        self.assertIn(FLUID, cases)
        self.assertTrue({"original", "old", press.OUTPUT}.issubset(targets))
        self.assertFalse(any(x.startswith(("chem:", "fluid:", "@")) for x in targets))
