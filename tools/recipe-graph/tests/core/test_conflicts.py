import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from recipe_graph.checks.cycle_gate import enforce

from recipe_graph.checks.progression import classify
from recipe_graph.checks.conflicts import identity, scan, SHAPED, SHAPELESS, SMITH


def item(x):
    return {"item": x}


def record(key, kind, /, **fields):
    return {"id": key, "type": kind, "json": {"result": {"id": key}, **fields}}


def shaped(key, pattern):
    return record(key, SHAPED, pattern=pattern, key={"a": item("a"), "b": item("b")})


def mix(key, *inputs):
    return record(key, SHAPELESS, ingredients=list(inputs))


class ConflictTests(unittest.TestCase):
    def hits(self, *rows):
        return scan(rows, {"ab": ["b", "a"], "bc": ["c", "b"]})[0]

    def test_runtime_alias_reverses_sort_order_without_changing_exception(self):
        first = mix("a", item("x"))
        second = mix("b", item("x"))
        rows = self.hits(first, second)
        classify(rows, [], identity_key=lambda row, base: identity(row, base, {}))
        aliases = {"z": "a"}
        first["id"] = "z"
        live, _ = scan([first, second], {}, aliases)
        active, ignored = classify(live, [{"id": rows[0]["id"]}],
                                   identity_key=lambda row, base: identity(row, base, aliases))
        self.assertFalse(active)
        self.assertEqual(ignored[0]["recipes"], ["z", "b"])

    def test_mirror_trim_and_holes(self):
        a = shaped("a", ["   ", " ab", " a "])
        b = shaped("b", ["ba", " a"])
        hit, = self.hits(b, a)
        self.assertEqual(hit["overlap"], "exact")
        self.assertEqual(hit["inputs"], ["a", "b", "a", None])
        self.assertEqual(self.hits(a, b), [hit])
        self.assertFalse(self.hits(a, shaped("c", ["ab", " b"])))
        self.assertFalse(self.hits(a, shaped("d", ["aba"])))

    def test_mixed_and_repeated_slots(self):
        a = shaped("a", ["a a", " b "])
        b = mix("b", item("b"), item("a"), item("a"))
        hit, = self.hits(a, b)
        self.assertEqual(hit["overlap"], "partial")
        self.assertEqual(hit["width"], 3)
        self.assertEqual(hit["inputs"], ["a", None, "a", None, "b", None])
        self.assertFalse(self.hits(a, mix("c", item("a"), item("b"))))

    def test_reassign_tag_and_preserve_multiplicity(self):
        a = mix("a", {"tag": "ab"}, item("a"))
        b = mix("b", item("a"), item("b"))
        self.assertEqual(self.hits(a, b)[0]["inputs"], ["b", "a"])
        self.assertFalse(self.hits(a, mix("c", item("b"), item("b"))))
        self.assertEqual(self.hits(mix("d", {"tag": "ab"}), mix("e", {"tag": "bc"}))[0]["inputs"], ["b"])

    def test_alternatives_and_exclusions(self):
        diff = {"type": "neoforge:difference", "base": {"tag": "ab"}, "subtracted": item("a")}
        self.assertFalse(self.hits(mix("a", diff), mix("b", item("a"))))
        self.assertTrue(self.hits(mix("a", diff), mix("b", [item("b"), item("c")])))
        for value in ({"tag": "unknown"}, {"type": "custom", "item": "a"}, []):
            self.assertFalse(self.hits(mix("a", value), mix("b", item("a"))))

    def test_machine_and_quantities(self):
        def mek(key, kind, count):
            return record(key, "mekanism:" + kind, input={"item": "a", "count": count}, output={"id": "out"})
        a = mek("a", "crushing", 1)
        self.assertFalse(self.hits(a, mek("b", "enriching", 1)))
        self.assertFalse(self.hits(a, mek("b", "crushing", 1)))
        hit, = self.hits(a, mek("b", "crushing", 2))
        self.assertEqual(hit["counts"], [1, 2])
        self.assertEqual(hit["overlap"], "partial")
        a, b = mix("a", item("x")), mix("b", item("x"))
        b["json"]["result"] = {"id": "a", "count": 2}
        self.assertEqual(self.hits(a, b)[0]["outputs"], [["a", 1], ["a", 2]])

    @patch("recipe_graph.checks.cycle_gate.PROBE", None)
    def test_gate_independent_of_cycles(self):
        stats = {"parsed": 2, "total": 2, "exact": 1, "partial": 0}
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
            folder = Path(tmp)
            for blocking, code in (([], 0), (["conflict-id"], 5)):
                stats["blocking"] = blocking
                report = {"active": [], "ignored": [], "conflicts": stats}
                (folder / "cycle_report.json").write_text(json.dumps(report), "utf8")
                self.assertEqual(enforce([folder], None), code)

    def test_station_roles_and_explicit_selection(self):
        a = record("a", SMITH, base=item("a"), addition=item("b"), template=item("t"))
        b = record("b", SMITH, base=item("b"), addition=item("a"), template=item("t"))
        self.assertFalse(self.hits(a, b))
        self.assertFalse(self.hits(*(record(k, "minecraft:stonecutting", ingredient=item("a")) for k in "ab")))
        self.assertTrue(self.hits(*(record(k, "minecraft:smelting", ingredient=item("a")) for k in "ab")))
