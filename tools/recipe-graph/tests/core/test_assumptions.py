import unittest

from recipe_graph.checks.first_copy import review_step, shared_slots
from recipe_graph.graph.assumptions import quest_impact, removed_roots, replay
from recipe_graph.graph.health import startup_report
from recipe_graph.graph.mobdrops import build_routes, index_graph


def recipe(name, output, *slots, state="hand"):
    return dict(id=name, type="demo:process", outputs=[output], machineState=state,
                inputs=[dict(alts=x.split("|")) for x in slots])


class SourceAssumptions(unittest.TestCase):
    def test_preserve_explicit_and_independent_sources(self):
        doc = {"removedOutputs": {k: [{"recipe": "old"}] for k in ("raw", "explicit", "mob", "other")}}
        doc["removedOutputs"]["kept"] = []
        roots = {"raw", "explicit", "kept"}
        removed = removed_roots(doc, roots, {"explicit"})
        self.assertEqual(list(removed), ["raw"])
        rows = [recipe("a", "part", "raw"), recipe("b", "goal", "part"),
                recipe("c", "other", "explicit"), recipe("d", "alternate", "raw|kept")]
        seeds = ({"explicit"}, roots - removed.keys(), set(), {"mob"}, {"mob": ["@dim/other"]})
        routes = build_routes(rows, index_graph(rows)[1], *seeds)
        result = replay(rows, routes, seeds, removed, ["goal"], False)["removedRoots"]
        self.assertEqual(result["lost"], 3)
        self.assertEqual(result["targets"], ["goal"])
        self.assertEqual(result["items"]["goal"]["inputs"], ["part"])
        self.assertEqual(result["items"]["part"]["inputs"], ["raw"])
        self.assertNotIn("mob", routes)
        self.assertIn("alternate", routes)
        self.assertIn("other", routes)
        self.assertNotIn("raw", seeds[1])

    def test_no_new_roots_in_machine_stress_test(self):
        rows = [recipe("a", "part", "raw", state="unknown"), recipe("b", "goal", "part"),
                recipe("c", "alternative", "part"), recipe("d", "alternative", "drop"),
                recipe("e", "@dim/other", "part")]
        seeds = ({"raw"}, set(), set(), {"drop", "remote"}, {"remote": ["@dim/other"]})
        routes = build_routes(rows, index_graph(rows)[1], *seeds)
        result = replay(rows, routes, seeds, {}, ["goal", "other"], True)
        check = result["unknownMachines"]
        self.assertEqual((check["count"], check["lost"], check["delayed"]), (1, 4, 1))
        self.assertEqual(check["items"]["alternative"]["after"], 3)
        self.assertIsNone(check["items"]["remote"]["after"])
        self.assertEqual(routes["goal"][0], 0)
        self.assertFalse(replay(rows, routes, seeds, {}, [], False))
        tasks = [{"item": "#same", "members": ["raw", "goal"]},
                 {"item": "#later", "members": ["goal", "alternative"]},
                 {"item": "goal", "members": ["goal"]}, {}]
        summary = quest_impact(result, {x: {"phase": r[0]} for x, r in routes.items()}, {"q": {"tasks": tasks}})
        affected = summary["unknownMachines"]["tasks"]
        self.assertEqual([(r["item"], r["after"]) for r in affected], [("#later", 3), ("goal", None)])
        self.assertEqual(affected[1]["path"], ["goal", "part"])
        self.assertNotIn("items", summary["unknownMachines"])

    def test_example_edge_can_be_optional_while_slot_is_shared(self):
        rows = [recipe("a", "circuit", "chip", "press", "x|y"),
                recipe("b", "circuit", "chip", "cutter|laser", "y|x"),
                recipe("ignored", "circuit", "dust")]
        for r in rows[:2]:
            r["inputs"][1]["machine"] = True
        graph = dict(recipes={r["id"]: r for r in rows}, routes={},
                     producers={"circuit": [r["id"] for r in rows]})
        step = dict(output="circuit", input="press")
        check = review_step(graph, step, {"ignored"})
        self.assertEqual(check["total"], 2)
        self.assertEqual(check["alternatives"], ["b"])
        self.assertEqual(check["shared"], [["chip"], ["x", "y"]])
        self.assertEqual(check["machines"], ["cutter", "laser", "press"])
        graph["routes"]["laser"] = {}
        self.assertFalse(review_step(graph, step, {"ignored"})["machines"])
        self.assertEqual(shared_slots([]), ([], []))

    def test_trial_lists_real_witnesses_and_excludes_disabled_recipes(self):
        rows = [recipe("a", "part", "chip"), recipe("b", "goal", "part"),
                dict(recipe("fail", "other", "chip"), blockedReason="unknown")]
        trial, = startup_report(*index_graph(rows), {}, {}, ["goal"], ["chip"])["trials"]
        self.assertEqual(trial["gain"], 2)
        self.assertEqual(trial["targets"], ["goal"])
        self.assertEqual(trial["examples"], [dict(item="part", recipe="a"), dict(item="goal", recipe="b")])

    def test_trial_preserves_mob_dimension_gates(self):
        pool = [recipe("travel", "@dim/moon", "ship"), recipe("build", "goal", "dust"),
                recipe("other", "later", "metal")]
        gates = {"dust": ["@dim/moon", "@dim/other"], "metal": ["@dim/other"]}
        trial, = startup_report(*index_graph(pool), {}, {}, ["goal", "later"], ["ship"], gates)["trials"]
        self.assertEqual(trial["targets"], ["goal"])
        self.assertEqual(trial["gain"], 3)
        self.assertIn({"item": "dust", "recipe": None}, trial["examples"])
