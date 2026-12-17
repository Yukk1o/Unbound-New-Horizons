import unittest

from recipe_graph.graph.machines import attach_machines
from recipe_graph.extensions.enderio import attach_fire
from recipe_graph.graph.routes import build_routes, index_graph
from recipe_graph.graph.recipes import normalize_all
from recipe_graph.runtime.runtime_graph import live_document
from recipe_graph.graph.simulate import prepare
from recipe_graph.sources.source_rules import classify
from recipe_graph.extensions.modernfoundry import part_ids
from recipe_graph.extensions import immersiveengineering, mmcr
from recipe_graph.graph.structures import attach
from recipe_graph.checks.yield_check import balances, Unsupported

PROVIDERS = {"immersiveengineering": immersiveengineering, "mmcr": mmcr}


def record(kind, **fields):
    return {"id": "test:x", "type": kind, "json": fields}


def graph(entry, parts=None):
    rows, *_ = normalize_all([entry], {}, parts)
    attach(rows, [entry], PROVIDERS)
    attach_machines(rows, [entry])
    classify(rows, [entry], set())
    return rows


class SourceRulesTests(unittest.TestCase):
    def test_part_builder_requires_matching_material_and_pattern(self):
        part = record("modernfoundry:part_builder", pattern="modernfoundry:pick_head",
                      result={"item": "modernfoundry:pick_head"}, cost=2)
        wood = dict(record("modernfoundry:material", material="m:wood",
                           ingredient={"item": "minecraft:oak_planks"}), id="m:wood")
        stats = {"m:wood": {"craftable": True, "stats": ["modernfoundry:head"]}}
        rows, *_ = normalize_all([part, wood], {}, stats_by_material=stats)
        self.assertEqual([s["raw"] for s in rows[0]["inputs"]],
                         [["#item:modernfoundry:patterns/default"], ["minecraft:oak_planks"]])
        self.assertEqual(rows[0]["materialCost"], 2)
        stats["m:wood"]["craftable"] = False
        self.assertIn("blockedReason", normalize_all([part, wood], {}, stats_by_material=stats)[0][0])

    def test_sand_pattern_uses_sand(self):
        part = record("modernfoundry:item_part_builder", pattern="modernfoundry:pick_head",
                      pattern_item={"tag": "c:sands/red"}, result={"item": "m:cast", "count": 4})
        row = normalize_all([part], {})[0][0]
        self.assertEqual([s["raw"] for s in row["inputs"]], [["#item:c:sands/red"]])
        self.assertEqual(row["outputCount"], 4)

    def test_cast_needs_non_composite_fluid(self):
        part = record("modernfoundry:table_casting_material", cast={"item": "m:cast"},
                      result="modernfoundry:pick_head", item_cost=2)
        iron = dict(record("modernfoundry:material_fluid", output="m:iron",
                           fluid={"tag": "c:molten_iron", "amount": 90}), id="m:iron")
        stats = {"m:iron": {"stats": ["modernfoundry:head"]}}
        rows, *_ = normalize_all([part, iron], {}, stats_by_material=stats)
        self.assertEqual([s["raw"] for s in rows[0]["inputs"]], [["m:cast"], ["#fluid:c:molten_iron"]])
        iron["json"]["input"] = "m:other"
        self.assertIn("blockedReason", normalize_all([part, iron], {}, stats_by_material=stats)[0][0])

    def test_vat_needs_both_reagents(self):
        vat = record("enderio:vat_fermenting", left_reagent="enderio:blaze_powder",
                     right_reagent="c:dusts/redstone", input={"fluid": "m:base", "amount": 1000},
                     output={"id": "m:result", "amount": 1000})
        self.assertEqual([s["raw"] for s in graph(vat)[0]["inputs"] if not s.get("machine")],
                         [["fluid:m:base"], ["#item:enderio:blaze_powder"], ["#item:c:dusts/redstone"]])

    def test_mmcr_implicit_direction_and_fluid_amount(self):
        fluid = {"type": "minecraft:fluid", "fluid": {"type": "neoforge:single", "fluid": "x:water"}, "amount": 500}
        out = {"type": "minecraft:item", "io": "output", "stack": {"id": "x:out"}, "chance": .5}
        row = record("mmcr:machine_recipe", requirements=[fluid, out], recipe_pool="unboundmm:assembly_foundry")
        inputs, outputs, uncertain = balances(row, {})
        self.assertEqual(inputs, {("fluid:x:water",): 500})
        self.assertEqual(outputs, {"x:out": .5})
        self.assertTrue(uncertain)
        step = graph(row)[0]
        self.assertIn(["@port/fluid_input_hatch"], [s["raw"] for s in step["inputs"]])
        self.assertEqual(step["outputChances"], {"x:out": .5})
        fluid["io"] = "invalid"
        with self.assertRaises(Unsupported):
            balances(row, {})

    def test_material_template_is_visible_but_not_proof(self):
        kind = "modernfoundry:crafting_shaped_materials"
        row = record(kind, pattern=["mm"], key={"m": {"type": "modernfoundry:material_value",
                                                      "material": {"stat_type": "x:core"}}}, result={"item": "x:shield"})
        raw = record(kind)
        static = dict(recipes=[row], tags={}, mobDrops={})
        live = dict(meta=dict(source="runtime", format=2, exportedAt="now"), recipes=[raw])
        doc = live_document(static, live)
        self.assertEqual(doc["meta"]["materialTemplates"], ["test:x"])
        self.assertEqual(raw["json"], {})
        step = graph(doc["recipes"][0])[0]
        self.assertEqual(step["outputs"], ["x:shield"])
        self.assertEqual(step["materialParts"][0]["count"], 2)
        self.assertIn("blockedReason", step)
        raw["json"] = {"result": {"id": "x:other"}}
        self.assertFalse(live_document(static, live)["meta"]["materialTemplates"])
        raw.update(type="x:other", json={})
        self.assertFalse(live_document(static, live)["meta"]["materialTemplates"])

    def test_tool_parts_and_override(self):
        parts = part_ids({"modules": [{"type": "modernfoundry:part_stats",
                                       "parts": ["x:a", {"item": "x:a", "scale": .5}, "x:c"]}]})
        row = record("modernfoundry:tool_building", result="x:tool")
        step = graph(row, {"x:tool": parts})[0]
        self.assertEqual([s["raw"][0] for s in step["inputs"][:-1]], ["x:a", "x:a", "x:c"])
        self.assertTrue(step["inputs"][-1]["machine"])
        self.assertIn("blockedReason", graph(row)[0])
        row["json"].update(parts_override=[], extra_requirements=[{"item": "x:arrow"}])
        self.assertEqual(graph(row, {"x:tool": parts})[0]["inputs"][0]["raw"], ["x:arrow"])

    def test_casting_machine_cannot_supply_unknown_materials(self):
        row = record("modernfoundry:table_casting_composite", result="x:part", item_cost=2)
        steps = graph(row)
        producers, consumers = index_graph(steps)
        self.assertIn("x:part", producers)
        routes = build_routes(steps, consumers, {"modernfoundry:seared_table"}, (), (), ())
        self.assertNotIn("x:part", routes)
        pool, _, skipped = prepare({"recipes": {"test:x": steps[0]}}, {})
        self.assertEqual((pool, skipped), ([], ["test:x"]))

    def test_void_miner_requires_structure_and_known_requirements(self):
        row = record("mmcr:machine_recipe", recipe_pool="unboundmm:void_miner", requirements=[
            {"type": "neoforge:energy", "fe_per_tick": 180},
            {"type": "minecraft:item", "io": "output", "stack": {"id": "x:ore"}}])
        step = graph(row)[0]
        self.assertNotIn("blockedReason", step)
        _, consumers = index_graph([step])
        for seed, enabled in [("mmcr:void_miner_controller", False), ("@built/unboundmm:void_miner", True)]:
            self.assertEqual("x:ore" in build_routes([step], consumers, {seed}, (), (), ()), enabled)
        row["json"]["requirements"].append({"type": "x:unknown"})
        self.assertIn("blockedReason", graph(row)[0])

    def test_fire_requires_dimension_surface_and_ignition(self):
        row = record("enderio:fire_crafting", dimensions=["minecraft:overworld"],
                     base_blocks=["minecraft:bedrock"], results=[
                         {"result": {"id": "x:grain"}, "chance": .8, "min_count": 1, "max_count": 3}])
        steps = normalize_all([row], {})[0]
        sites = {"minecraft:overworld": ["minecraft:bedrock"], "minecraft:the_nether": ["minecraft:bedrock"]}
        fire = attach_fire(steps, [row], sites)
        self.assertEqual(fire["test:x"]["results"]["x:grain"], {"chance": .8, "min": 1, "max": 3})
        self.assertEqual(steps[0]["outputChances"]["x:grain"], .8)
        attach_machines(steps, [row])
        classify(steps, [row], set())
        self.assertEqual(steps[0]["machineState"], "hand")
        _, consumers = index_graph(steps)
        def can(*roots):
            return "x:grain" in build_routes(steps, consumers, roots, (), (), ())
        dim = "@dim/minecraft:overworld"
        self.assertFalse(can(dim, "minecraft:bedrock"))
        self.assertFalse(can("@dim/minecraft:the_nether", "minecraft:flint_and_steel"))
        for trigger in ("minecraft:flint_and_steel", "minecraft:fire_charge", "enderio:fire_water_bucket"):
            self.assertTrue(can(dim, trigger))
        self.assertIn("blockedReason", graph(row)[0])

    def test_electrolysis_one_slot(self):
        row = record("unbound:electrolysis", items=["x:a", "x:b"], result="x:dust", chance=.3)
        step = graph(row)[0]
        self.assertEqual(step["inputs"][0]["alts"], ["x:a", "x:b"])
        self.assertTrue(step["inputs"][1]["machine"])
        self.assertEqual(step["outputChances"], {"x:dust": .3})
