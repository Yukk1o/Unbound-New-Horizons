import json
from pathlib import Path
import tempfile
import unittest

from recipe_graph.graph.health import bucket_recipes, startup_report
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.graph.recipes import normalize_all
from recipe_graph.graph.mobdrops import parse_source_specs
from recipe_graph.checks.progression import scan_progression
from recipe_graph.adapters.project.solidifier import supplement, SNAPSHOT


class HealthTests(unittest.TestCase):
    def test_rotary_preserves_registry(self):
        x = "m:ethene"
        tags = {"fluid": {"c:ethene": [x]}}
        raw = {"chemical_input": {"chemical": x}, "fluid_output": {"id": x},
               "fluid_input": {"tag": "c:ethene"}, "chemical_output": {"id": x}}
        recipes, *_ = normalize_all([{"id": "r", "type": "mekanism:rotary", "json": raw}], tags)
        self.assertEqual(parse_source_specs(["chemical:" + x, "#fluid:c:ethene", x], tags),
                         {"chem:" + x, "fluid:" + x, x})
        for r in recipes:
            self.assertNotEqual(r["inputs"][0]["alts"], r["outputs"])
        _, consumers = index_graph(recipes)
        self.assertNotIn("fluid:" + x, build_routes(recipes, consumers, {x}, (), (), ()))
        self.assertIn("fluid:" + x, build_routes(recipes, consumers, {"chem:" + x}, (), (), ()))

    def test_bucket_does_not_bootstrap(self):
        recipes = list(bucket_recipes(["m:oil"]))
        _, consumers = index_graph(recipes)
        def run(*sources):
            return build_routes(recipes, consumers, sources, (), (), ())
        self.assertNotIn("m:oil_bucket", run("fluid:m:oil"))
        self.assertNotIn("m:oil_bucket", run("minecraft:bucket", "chem:m:oil"))
        self.assertIn("m:oil_bucket", run("minecraft:bucket", "fluid:m:oil"))
        self.assertIn("minecraft:bucket", run("m:oil_bucket"))
        self.assertEqual(recipes[1]["fluidOutputs"]["fluid:m:oil"], 1000)

    def test_startup_checks_every_producer_and_slot(self):
        a = {"id": "a", "inputs": [{"alts": ["B"]}, {"alts": ["fuel"]}], "outputs": ["A"]}
        b = {"id": "b", "inputs": [{"alts": ["A"]}], "outputs": ["B"]}
        cycles = {"A": [{"input": "A"}, {"input": "B"}]}
        def report(pool, roots):
            return startup_report(*index_graph(pool), roots, cycles, ["B"], [])
        result = report([a, b], set())
        self.assertEqual(result["closedCycles"], ["A"])
        self.assertEqual(result["trials"][0]["targets"], ["B"])
        self.assertFalse(result["trials"][0]["rebuild"])
        self.assertEqual(report([a, b], {"fuel"})["trials"][0]["rebuild"], ["a"])
        self.assertFalse(report([a, b, dict(a, id="alt", inputs=[{"alts": ["ore"]}])], set())["closedCycles"])
        a["inputs"][0]["alts"].append("other")
        self.assertFalse(report([a, b], set())["closedCycles"])

    def test_solidifier_version_and_mold(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            self.assertFalse(supplement(path)[0])
            jar = json.loads(SNAPSHOT.read_text("utf8"))["jar"]
            (path / "mods.json").write_text(json.dumps({"unbound": {"jar": jar}}), "utf8")
            recipes, _ = supplement(path)
            r = next(r for r in recipes if "kubejs:polyethylene_sheet" in r["outputs"])
            self.assertEqual(r["inputs"][0]["count"], 500)
            self.assertTrue(r["inputs"][1]["tool"])
            self.assertEqual(r["inputs"][2]["alts"], ["unbound:fluid_solidifier"])

    def test_reward_only_from_earlier_quest(self):
        book = {k: {"tasks": [{"members": [k], "item": k}], "parents": ps}
                for k, ps in [("start", []), ("gate", ["start"]), ("goal", ["gate"])]}
        g = {"recipes": {"r": {"id": "r", "type": "m:test", "inputs": [{"alts": ["reward"]}],
                               "outputs": ["goal"]}}}
        book["gate"]["rewards"] = [{"item": "reward"}]
        self.assertFalse(scan_progression(g, book, {})[0])
        book["start"]["rewards"] = [{"item": "reward"}]
        self.assertEqual(scan_progression(g, book, {})[0][0]["unproven"], ["reward"])
