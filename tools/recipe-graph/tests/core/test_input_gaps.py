import unittest

from recipe_graph.extensions import modernfoundry
from recipe_graph.graph.input_gaps import explain_inputs
from recipe_graph.graph.mobdrops import normalize_all
from recipe_graph.reporting.diagnose import Report
from recipe_graph.runtime.runtime_graph import live_document


def recipe(ingredient):
    return {"id": "x:make", "type": "modernfoundry:ore_melting",
            "json": {"ingredient": ingredient, "result": {"id": "x:out"}}}


def inspect(row, tags, mods=None, meta=None):
    graph, _, _, coverage = normalize_all([row], tags)
    doc = {"meta": meta or {}, "registeredItems": ["x:raw_tin"]}
    gaps = explain_inputs(coverage, doc, tags, {"modernfoundry": modernfoundry}, mods,
                          {"x:raw_tin": (0, "x:mine", [])})
    assert not graph[0]["inputs"][0]["alts"]
    return gaps["x:make"]["1"]


class InputGapTests(unittest.TestCase):
    def test_registered_item_does_not_grant_a_missing_tag(self):
        row = recipe({"tag": "c:raw_materials/tin"})
        static = {"recipes": [row], "tags": {"item": {}}, "mobDrops": {}}
        runtime = {**static, "registeredItems": ["x:raw_tin"],
                   "meta": {"source": "runtime", "format": 2, "exportedAt": "test"}}
        live = live_document(static, runtime)
        self.assertEqual(live["registeredItems"], runtime["registeredItems"])
        self.assertEqual(inspect(row, static["tags"])["category"], "missing_tag")
        gap = inspect(row, live["tags"], meta=live["meta"])
        self.assertEqual(gap["tags"][0]["source"], "static")
        self.assertEqual(gap["itemHints"], [{"item": "x:raw_tin", "phase": 0, "via": "x:mine"}])

    def test_plural_suggestion_and_absent_mod_need_evidence(self):
        gap = inspect(recipe({"tag": "c:string"}), {"item": {"c:strings": ["minecraft:string"]}})
        self.assertEqual(gap["similarTags"], ["#item:c:strings"])
        row = recipe({"tag": "x:lock"})
        self.assertEqual(inspect(row, {"item": {}})["category"], "missing_tag")
        self.assertEqual(inspect(row, {"item": {}}, mods={})["absentMods"], ["x"])
        self.assertEqual(inspect(row, {"item": {"x:lock": []}}, mods={"x": {}})["category"], "empty_tag")

    def test_nested_difference_keeps_subtracted_tag_and_member_counts(self):
        row = recipe({"type": "neoforge:difference", "base": {"tag": "c:ore"}, "subtracted": {"tag": "c:excluded"}})
        gap = inspect(row, {"item": {"c:ore": ["x:a"], "c:excluded": ["x:a", "x:b"]}}, meta={"source": "runtime"})
        self.assertEqual(gap["category"], "empty_predicate")
        self.assertEqual([(t["tag"], t["count"], t["source"]) for t in gap["tags"]],
                         [("#item:c:excluded", 2, "runtime"), ("#item:c:ore", 1, "runtime")])

    def test_diagnose_links_only_the_affected_slot(self):
        gap = inspect(recipe({"tag": "c:string"}), {"item": {}})
        report = Report({"recipes": {"x:make": ["x:t", [[[], [], 1, None, False, False]], ["out"], {}, {}, 1]},
                         "views": {"graph": {}}, "health": {"inputGaps": {"x:make": {"1": gap}}}})
        self.assertEqual(report.query("summary", None)["inputGaps"]["total"], 1)
        self.assertEqual(report.recipe("x:make")["inputs"][0]["inputGap"], gap)
        self.assertEqual(report.trace("out")["nodes"][0]["candidates"][0]["missing"][0]["inputGap"], gap)
