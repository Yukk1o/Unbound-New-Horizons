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


class CompatibilityTests(unittest.TestCase):
    def setUp(self):
        self.prefix = "modernfoundry:smeltery/melting/metal/tin/"
        self.tags = {"item": {"c:ores/tin": ["x:tin", "x:tin2"], "c:ore_rates/dense": ["x:gold"],
                              "modernfoundry:non_singular_ore_rates": ["x:gold"]},
                     "fluid": {"c:molten_tin": ["x:tin"]}}
        self.dense = self.melting("ore_dense", {"type": "neoforge:intersection", "children": [
            {"tag": "c:ores/tin"}, {"tag": "c:ore_rates/dense"}]})
        self.ordinary = self.melting("ore_singular", {"type": "neoforge:difference", "base": {"tag": "c:ores/tin"},
                                                     "subtracted": {"tag": "modernfoundry:non_singular_ore_rates"}})
        self.doc = {"meta": {"source": "runtime"}, "registeredItems": ["x:tin", "x:gold", "x:tin2"]}
        self.mods = {"modernfoundry": {}, "storagedrawers": {}}

    def melting(self, suffix, ingredient):
        row = recipe(ingredient)
        row.update(id=self.prefix + suffix, layer="runtime")
        row["json"]["result"] = {"tag": "c:molten_tin", "amount": 90}
        return row

    def gap(self, *records):
        graph, _, _, coverage = normalize_all(records, self.tags)
        self.doc["recipes"] = list(records)
        explain_inputs(coverage, self.doc, self.tags, {"modernfoundry": modernfoundry}, self.mods, {})
        self.assertEqual(len(coverage["unresolvedInputs"]), 1)
        row = coverage["unresolvedInputs"][0]
        self.assertFalse(graph[0]["inputs"][row["slot"] - 1]["alts"])
        self.assertEqual(coverage["inputGapTriage"], {row["triage"]: 1})
        return row

    def test_disjoint_grade_requires_full_ordinary_coverage(self):
        row = self.gap(self.dense, self.ordinary)
        self.assertEqual(row["triage"], "dormant")
        self.assertEqual(row["relatedRecipe"], self.ordinary["id"])
        self.assertEqual(self.gap(self.dense)["triage"], "review")
        self.tags["item"]["modernfoundry:non_singular_ore_rates"].append("x:tin2")
        self.assertEqual(self.gap(self.dense, self.ordinary)["triage"], "review")

    def test_static_and_fallback_tags_cannot_prove_dormancy(self):
        for meta in [{"source": "runtime", "staticTagFallback": ["item"]}, {"source": "static-collect"}]:
            self.doc["meta"] = meta
            self.assertEqual(self.gap(self.dense, self.ordinary)["triage"], "review")

    def test_missing_material_is_only_a_hypothesis_and_registry_match_overrides_it(self):
        raw = self.melting("raw_block", {"tag": "c:storage_blocks/raw_tin"})
        self.assertEqual(self.gap(raw)["triage"], "possible")
        self.assertEqual(self.gap(dict(raw, id="x:custom"))["triage"], "review")
        self.assertEqual(self.gap(dict(raw, file="custom.js"))["triage"], "review")
        self.doc["registeredItems"].append("x:raw_block_tin")
        self.assertEqual(self.gap(raw)["triage"], "review")
        self.doc["registeredItems"] = []
        self.assertEqual(self.gap(raw)["triage"], "review")

    def test_optional_key_requires_exact_recipe_and_absent_integration(self):
        rid = "storagedrawers:personal_key_cofh"
        self.doc["registeredItems"].append(rid)
        row = {"id": rid, "layer": "runtime", "type": "minecraft:crafting_shapeless", "json": {
            "ingredients": [{"item": "storagedrawers:personal_key"}, {"tag": "cofh_core:crafting/locks"}],
            "result": {"id": rid}}}
        self.assertEqual(self.gap(row)["triage"], "dormant")
        self.assertEqual(self.gap(dict(row, id="storagedrawers:custom"))["triage"], "review")
        self.mods["cofh_core"] = {}
        self.assertEqual(self.gap(row)["triage"], "review")
        del self.mods["cofh_core"]
        self.doc["registeredItems"].append("cofh_core:lock")
        self.assertEqual(self.gap(row)["triage"], "review")

    def test_review_precedes_compatibility_in_bounded_query(self):
        gaps = {"a": {"1": {"triage": "dormant"}}, "b": {"1": {"triage": "possible"}},
                "z": {"1": {"triage": "review"}}}
        report = Report({"recipes": {}, "views": {"graph": {}}, "health": {"inputGaps": gaps}}, limit=1)
        page = report.query("summary", None)["inputGaps"]
        self.assertEqual(page["total"], 3)
        self.assertEqual(page["rows"][0]["recipe"], "z")
