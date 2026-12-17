from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import tempfile
import unittest

from recipe_graph.adapters.project.probe import install_probe
from recipe_graph.checks.cycle_gate import enforce
from recipe_graph.adapters.project.probe import classify_click, summarize, verified_washing, water_states, failure


def click(item, level):
    block = "Block{minecraft:water_cauldron}[level=%s]" % level
    return dict(input=item, level=level, before=block, after=block,
                inventory=[{"item": item, "count": 2}], canceled=item != "minecraft:stick")


class InteractionTests(unittest.TestCase):
    def test_pack_probe_inputs_and_washing_text(self):
        from recipe_graph.adapters.project.probe import first_crafts
        from recipe_graph.reporting.display import build
        row, = first_crafts(dict(crafts=[dict(target="machine", circuit="chip", sensor="minecraft:air")]))
        self.assertEqual("kubejs:advanced_sensor", row["omit"])
        labels = build({})
        self.assertIn("污浊粉", labels["zh_cn"]["processes"]["recipe_graph:water_wash"]["note"])
        self.assertIn("water", labels["en_us"]["processes"]["recipe_graph:water_wash"]["note"])

    def test_install_copies_literal_cases(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            scripts = base / "kubejs/server_scripts"
            scripts.mkdir(parents=True)
            src = scripts / "unbound_ore_chain.js"
            original = "const CAULDRON_WASH = {\n // ignore\n 'm:a': 'm:b',\n}"
            src.write_text(original)
            install_probe(base)
            self.assertEqual(src.read_text(), original)
            self.assertIn('{"m:a": "m:b"}', (scripts / "zzzz_interaction_probe.js").read_text("utf8"))
            with self.assertRaises(FileExistsError):
                install_probe(base)

    def test_water_requires_both_sizes_and_controls(self):
        events = [dict(method="water", input="m:a", output="m:b")]
        rows = [dict(input=x, count=n, wet=w, alive=True, unchanged=True, inWater=w,
                     output="m:b" if w and x == "m:a" else x, remaining=n)
                for x in ("m:a", "minecraft:stick") for n, w in ((1, True), (7, True), (7, False))]
        probe = dict(washing={"m:a": "m:b"}, water=rows)
        self.assertEqual(verified_washing(events, probe), events)
        self.assertEqual(water_states(probe), {"washed": 2})
        with self.assertRaises(ValueError):
            verified_washing([], probe)
        for bad in [rows[:-1], rows + rows[:1], [*rows[:-1], dict(rows[-1], alive=False)],
                    [dict(rows[2], output="m:b"), *rows[:2], *rows[3:]]]:
            with self.assertRaises(ValueError):
                water_states(dict(probe, water=bad))
        rows[1]["remaining"] = 1
        self.assertEqual(verified_washing(events, probe), [])
        self.assertTrue(failure(dict(cases=2, states=water_states(probe))))

    def test_click_observation(self):
        row = click("m:dirty", 1)
        self.assertEqual(classify_click(row, "m:dust"), "interrupted")
        row["after"] = "Block{minecraft:cauldron}"
        self.assertEqual(classify_click(row, "m:dust"), "unexpected")
        row["inventory"] = [{"item": x, "count": 1} for x in ("m:dirty", "m:dust")]
        self.assertEqual(classify_click(row, "m:dust"), "washed")

    def test_controls_and_sources(self):
        p = dict(washing={"m:a": "m:b"}, errors=[], targets=["m:x"], crafts=[{}]*5,
                 loot=dict(checked=1, diamondEntries=1, tags=[dict(tag="m:t", table="test")]),
                 clicks=[click(x, n) for x in ("minecraft:stick", "m:a") for n in (1, 2, 3)])
        result = summarize(p, {"m:t": ["m:x"]}, {"q": {"rewards": [{"item": "m:x"}]}})
        self.assertEqual(result["states"], {"interrupted": 3})
        self.assertEqual(result["tagHits"][0]["table"], "test")
        self.assertEqual(result["rewards"][0]["quest"], "q")
        p["clicks"][0]["canceled"] = True
        with self.assertRaises(ValueError):
            summarize(p, {}, {})
        p["clicks"].pop(0)
        with self.assertRaises(ValueError):
            summarize(p, {}, {})

    def test_confirmed_failure_blocks_even_without_cycles(self):
        with tempfile.TemporaryDirectory() as tmp, redirect_stdout(io.StringIO()):
            folder = Path(tmp)
            p = dict(result=dict(states={"interrupted": 3}, cases=3, tagHits=[], unknownTags=[], rewards=[]),
                     crafts=[], targets=[], loot=dict(checked=1, failed=[], hits=[]))
            for state, code in [("interrupted", 5), ("washed", 0)]:
                p["result"]["states"] = {state: 3}
                report = dict(active=[], ignored=[], interactions={"server": p})
                (folder / "cycle_report.json").write_text(json.dumps(report))
                self.assertEqual(enforce([folder], None), code)
