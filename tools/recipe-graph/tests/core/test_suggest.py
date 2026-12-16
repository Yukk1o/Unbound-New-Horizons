import unittest
from unittest.mock import patch

from recipe_graph.graph.impact import impact
from recipe_graph.graph.suggest import suggest
from recipe_graph.reporting.diagnose import Report


def recipe(out, *inputs):
    return ["craft", [[[x], [x], 1, None, x == "machine", False] for x in inputs], [out], {}, {}, 1]


def rule(old, new, pattern="*"):
    return {"type": "craft", "output": pattern, "from": old, "to": new, "machine": old == "machine"}


class SuggestTests(unittest.TestCase):
    def setUp(self):
        self.data = {
            "recipes": {"a": recipe("a", "goal"), "b": recipe("b", "machine"),
                        "m": recipe("machine", "goal"), "g": recipe("goal", "a", "b"),
                        "disabled": recipe("goal", "machine"), "unrelated": recipe("other", "goal")},
            "views": {"graph": {"seed": None}},
            "health": {"repairRules": [rule("goal", "seed", "a"), rule("machine", "seed")]},
            "diagnostics": {"solver": {"roots": [["seed"], [], [], []], "gates": {}, "inactive": ["disabled"]},
                            "phases": {"seed": 0}, "origins": {"a": {"file": "example.js"}}},
        }

    def test_minimal_replay_and_scope(self):
        report = Report(self.data)
        self.assertEqual(suggest(report, "goal", max_changes=1)["status"], "no_plan_in_search")
        found = suggest(report, "goal")
        self.assertEqual(found["search"]["candidateCount"], 2)
        self.assertEqual(found["search"]["tested"], 3)
        self.assertFalse(found["search"]["truncated"])
        plan = found["plans"]["rows"][0]
        self.assertEqual(plan["evidence"][0]["origin"]["file"], "example.js")
        self.assertEqual(impact(report, plan["changes"])["gained"]["total"], plan["impact"]["gained"])
        self.assertNotIn("goal", report.routes)
        self.assertEqual(suggest(report, "seed")["status"], "already_reachable")
        with self.assertRaises(KeyError):
            suggest(report, "unknown")

    def test_rank_by_changed_quest_conditions(self):
        self.data["recipes"] = {"first": recipe("a", "x"), "second": recipe("b", "x"),
                                "one": recipe("goal", "a"), "two": recipe("goal", "b")}
        self.data["questReport"] = {"book": {"quests": {"Q": {"tasks": [{"item": "a"}]}}}}
        report = Report(self.data)
        rules = [rule("x", "seed")]
        result = suggest(report, "goal", rules)
        self.assertEqual(result["plans"]["total"], 2)
        self.assertEqual(result["plans"]["rows"][0]["changes"][0]["recipe"], "second")
        with patch("recipe_graph.graph.suggest.SEARCH_LIMIT", 1):
            self.assertTrue(suggest(report, "goal", rules)["search"]["truncated"])

    def test_disallows_wrong_role_and_unavailable_or_ambiguous_replacements(self):
        report = Report(self.data)
        self.assertEqual(suggest(report, "b", [dict(rule("machine", "seed"), machine=False)])["plans"]["total"], 0)
        self.assertEqual(suggest(report, "b", [rule("machine", "absent")])["search"]["unavailableOrAmbiguous"],
                         ["absent"])
        self.data["recipes"]["b"] = recipe("b", "machine", "machine")
        self.assertEqual(suggest(Report(self.data), "b")["plans"]["total"], 0)
        with self.assertRaises(ValueError):
            suggest(report, "b", [{"op": "disable"}])

    def test_tag_slot_and_dimension_gated_drop(self):
        self.data["recipes"] = {"gate": recipe("@dim/end", "x"), "goal": recipe("goal", "drop"),
                                "other": recipe("ignored", "seed")}
        self.data["recipes"]["other"][1][0][1] = ["#item:basic"]
        self.data["views"]["graph"]["ignored"] = "other"
        info = self.data["diagnostics"]
        info["phases"]["ignored"] = 0
        info["solver"]["roots"][3] = ["drop"]
        info["solver"]["gates"] = {"drop": ["@dim/end"]}
        plan = suggest(Report(self.data), "goal", [rule("x", "#item:basic")])["plans"]["rows"][0]
        self.assertTrue(plan["targets"]["goal"]["after"])
