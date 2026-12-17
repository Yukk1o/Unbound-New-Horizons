import unittest
from fractions import Fraction

from recipe_graph.checks.yield_check import balances, Unsupported
from recipe_graph.extensions import for_type, select


def account(typ, **raw):
    return balances({"type": typ, "json": raw, "layer": "runtime"}, {})


class BalanceExtensions(unittest.TestCase):
    def test_shared_layouts(self):
        shaped = dict(pattern=["A A"], key={"A": "x:a"}, result="x:b")
        simple = dict(ingredients=["x:a", "x:a"], result="x:b")
        for typ, raw in [
            ("mekanism:mek_data", shaped), ("immersiveengineering:shaped_fluid", shaped),
            ("immersiveengineering:shapeless_fluid", simple), ("ltxi:fabricating", simple),
            ("ltxi:grinding", dict(ingredients=simple["ingredients"], item_results=["x:b"])),
            ("enderio:alloy_smelting", dict(inputs=simple["ingredients"], output="x:b")),
            ("farmersdelight:cutting", dict(ingredients=simple["ingredients"], result=["x:b"])),
        ]:
            with self.subTest(typ=typ):
                self.assertEqual(account(typ, **raw), ({("x:a",): 2}, {"x:b": 1}, False))
        for typ in ("forestry:carpenter", "forestry:fabricator"):
            self.assertEqual(account(typ, recipe=shaped, box="x:c", liquid={"fluid": "x:f", "amount": 5})[0],
                             {("x:a",): 2, ("x:c",): 1, ("fluid:x:f",): 5})

    def test_byproducts_and_fluids(self):
        for typ in ("immersiveengineering:fermenter", "immersiveengineering:squeezer"):
            self.assertEqual(account(typ, input="x:a", result="x:b", fluid={"fluid": "x:f", "amount": 5})[1],
                             {"x:b": 1, "fluid:x:f": 5})
        extra = {"id": "x:c", "chance": 0.25}
        for typ, raw in [
            ("mekanism:sawing", dict(main_output="x:b", secondary_output="x:c", secondary_chance=0.25)),
            ("immersiveengineering:crusher", dict(result="x:b", secondaries=[extra])),
            ("enderio:sag_milling", dict(outputs=["x:b", extra])),
        ]:
            with self.subTest(typ=typ):
                self.assertEqual(account(typ, input="x:a", **raw),
                                 ({("x:a",): 1}, {"x:b": 1, "x:c": Fraction(1, 4)}, True))

    def test_chemical_consumption(self):
        for typ in ("mekanism:crushing", "mekanism:enriching"):
            self.assertEqual(account(typ, input="x:a", output="x:b"), ({("x:a",): 1}, {"x:b": 1}, False))
        raw = dict(item_input="x:a", output="x:b", chemical_input={"chemical": "x:c", "amount": 7})
        with self.assertRaises(Unsupported):
            account("mekanism:metallurgic_infusing", **raw)
        for typ in ("mekanism:metallurgic_infusing", "mekanismelements:infinity_ore_reprocessing"):
            self.assertEqual(account(typ, per_tick_usage=False, **raw)[0], {("x:a",): 1, ("chem:x:c",): 7})

    def test_unknown_shapes_do_not_fall_back(self):
        self.assertEqual(select({"moonlight": {}, "farmersdelight": {}}), [])
        self.assertIsNotNone(for_type("moonlight:block_type_swap"))
        for typ, raw in [
            ("ltxi:grinding", dict(fluid_input="x:f")), ("forestry:fabricator", dict(result="x:b")),
            ("mmcr:machine_recipe", dict(requirements=[{"type": "minecraft:item", "per_tick": True}])),
            ("mekanism:other", {}), ("farmersdelight:other", {}), ("unknown:grinding", {}),
            ("minecraft:crafting_shapeless", dict(ingredients=[{"type": "moonlight:other", "id": "x:a"}])),
        ]:
            with self.subTest(typ=typ), self.assertRaises(Unsupported):
                account(typ, **raw)
