import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from copy import deepcopy

from recipe_graph.checks.conflicts import scan
from recipe_graph.checks.yield_check import Unsupported, balances, yield_scan
from recipe_graph.graph.machines import attach_machines
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.graph.recipes import normalize_all
from recipe_graph.paths import TOOL_DIR
from recipe_graph.runtime.runtime_graph import live_document


TAGS = {"item": {"x:ores": ["x:iron", "x:gold"], "x:dense": ["x:iron", "x:coal"]}}
DENSE = {"type": "neoforge:intersection", "children": [{"tag": "x:ores"}, {"tag": "x:dense"}]}


def recipe(kind, **raw):
    return {"id": "x:make", "type": kind, "json": {"result": {"id": "x:part"}, **raw}}


def routes(row, *seeds):
    graph = normalize_all([row], TAGS)[0]
    attach_machines(graph, [row], {})
    return build_routes(graph, index_graph(graph)[1], seeds, (), (), ())


class KubeJSTests(unittest.TestCase):
    def test_shaped_requires_table_and_one_material_satisfying_both_tags(self):
        row = recipe("kubejs:shaped", pattern=["aaa"], key={"a": DENSE})
        before = deepcopy(row)
        self.assertNotIn("x:part", routes(row, "x:iron"))
        self.assertNotIn("x:part", routes(row, "x:gold", "x:coal", "minecraft:crafting_table"))
        self.assertIn("x:part", routes(row, "x:iron", "minecraft:crafting_table"))
        self.assertEqual(balances(row, TAGS)[0], {("x:iron",): 3})
        self.assertEqual(row, before)

    def test_shapeless_exclusions_apply_to_conflicts_and_yield(self):
        diff = {"type": "neoforge:difference", "base": {"tag": "x:ores"}, "subtracted": DENSE}
        row = recipe("kubejs:shapeless", ingredients=[[diff, {"item": "x:tin"}]])
        self.assertEqual(balances(row, TAGS)[0], {("x:gold", "x:tin"): 1})
        for item, allowed in [("x:gold", True), ("x:iron", False), ("x:tin", True)]:
            other = recipe("minecraft:crafting_shapeless", ingredients=[{"item": item}], result={"id": "x:other"})
            other["id"] = "x:other"
            self.assertEqual(bool(scan([row, other], TAGS["item"])[0]), allowed)
            self.assertEqual("x:part" in routes(row, item), allowed)

    def test_unverified_actions_do_not_grant_products_or_yields(self):
        row = recipe("kubejs:shapeless", ingredients=[{"item": "x:iron"}], modifyResult="unknown")
        self.assertNotIn("x:part", routes(row, "x:iron"))
        self.assertEqual(scan([row], TAGS["item"])[1]["parsed"], 0)
        self.assertEqual(yield_scan([row], TAGS, {})[1]["skipDetails"], {"x:make": "kubejs.dynamic_crafting"})

    def test_script_actions_survive_registration_and_runtime_id_alignment(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "server_scripts").mkdir()
            (root / "server_scripts/test.js").write_text("""
                ServerEvents.recipes(e => {
                    e.shapeless('x:part', ['x:iron']).keepIngredient('x:iron').id('x:keep')
                    e.shapeless('x:part', ['x:iron']).id('x:changed').modifyResult(() => {})
                    e.shapeless('x:part', ['x:iron']).id('x:plain')
                })
            """, encoding="utf8")
            for key, obj in [("original_recipes", {"recipes": {}}), ("tags_static", TAGS), ("mods", {})]:
                (root / (key + ".json")).write_text(json.dumps(obj), encoding="utf8")
            subprocess.run(["node", TOOL_DIR / "js/harness.mjs", "--out", tmp, "--kubejs", tmp],
                           check=True, capture_output=True)
            rows = json.loads((root / "effective_recipes.json").read_text("utf8"))["recipes"]
        self.assertEqual(rows["x:keep"]["craftActions"], ["keepIngredient"])
        self.assertEqual(rows["x:changed"]["craftActions"], ["modifyResult"])
        self.assertNotIn("craftActions", rows["x:plain"])
        self.assertEqual(rows["x:plain"]["json"], rows["x:keep"]["json"])
        static = {"recipes": [dict(row, id=k) for k, row in rows.items()], "tags": TAGS, "mobDrops": {}}
        runtime = {"meta": {"source": "runtime", "format": 2, "exportedAt": "test"},
                   "recipes": [recipe("kubejs:shapeless", ingredients=[{"item": "x:iron"}])]}
        live = live_document(static, runtime, {"x:make": "x:changed"})["recipes"][0]
        self.assertEqual(live["craftActions"], ["modifyResult"])
        self.assertNotIn("x:part", routes(live, "x:iron"))


class IngredientTests(unittest.TestCase):
    def test_known_empty_branch_can_be_skipped_but_not_an_entire_slot(self):
        empty = {"type": "neoforge:intersection", "children": [DENSE, {"item": "x:gold"}]}
        row = recipe("minecraft:smelting", ingredient=[empty, {"item": "x:tin"}])
        self.assertIn("x:part", routes(row, "x:tin"))
        self.assertEqual(balances(row, TAGS)[0], {("x:tin",): 1})
        for predicate, reason in [(empty, "empty_predicate"), (dict(DENSE, children=[{"tag": "x:none"}]), "missing_tag")]:
            row = recipe("minecraft:smelting", ingredient=predicate)
            self.assertNotIn("x:part", routes(row, "x:iron", "x:gold"))
            self.assertEqual(normalize_all([row], TAGS)[3]["unresolvedInputs"][0]["reason"], reason)
            with self.assertRaises(Unsupported):
                balances(row, TAGS)

    def test_ingredient_alternatives_and_separate_slots(self):
        options = [{"item": "x:iron"}, {"item": "x:tin"}]
        self.assertIn("x:part", routes(recipe("minecraft:stonecutting", ingredient=options), "x:tin"))
        self.assertNotIn("x:part", routes(recipe("kubejs:shapeless", ingredients=options), "x:tin"))

    def test_cast_alternatives_are_reusable_and_material_bound_items_need_evidence(self):
        row = recipe("modernfoundry:casting_table", cast=[{"type": "modernfoundry:material", "item": "x:tool"},
                                                          {"item": "x:dummy"}, {"item": "x:cast"}])
        self.assertNotIn("x:part", routes(row, "x:tool"))
        self.assertIn("x:part", routes(row, "x:dummy"))
        self.assertTrue(normalize_all([row], TAGS)[0][0]["inputs"][0]["tool"])

    def test_cutting_and_fabricating_tools_are_required(self):
        tool = {"type": "neoforge:compound", "fabric:type": "fabric:any", "ingredients": [
            {"type": "farmersdelight:item_ability", "action": "axe_dig"}, {"tag": "x:ores"}]}
        for row in [recipe("farmersdelight:cutting", tool=tool, ingredients=[{"item": "x:a"}]),
                    recipe("ltxi:fabricating", ingredients=[{"item": "x:a"}, dict(DENSE, consume_chance=0)])]:
            self.assertNotIn("x:part", routes(row, "x:a"))
            self.assertIn("x:part", routes(row, "x:a", "x:iron"))
            self.assertEqual(sum(bool(x.get("tool")) for x in normalize_all([row], TAGS)[0][0]["inputs"]), 1)
