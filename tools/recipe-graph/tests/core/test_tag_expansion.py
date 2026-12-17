import unittest

from recipe_graph.collection.collect import expand_tags


class TagExpansion(unittest.TestCase):
    def test_shared_branches_and_ordered_edits(self):
        resolved, issues = expand_tags({"item": {
            "a": ["#b", "#c", {"remove": "#d"}, "#d"],
            "b": ["#d", "x:b"], "c": ["#d", "x:c"],
            "d": ["x:old", {"replace": True}, "x:d"],
        }})
        self.assertEqual(issues, [])
        self.assertEqual(resolved["item"]["a"], ["x:b", "x:c", "x:d"])

    def test_root_diagnostics_and_kind_isolation(self):
        resolved, issues = expand_tags({"item": {
            "a": ["#b", "#missing"], "b": ["#c"], "c": ["#b", "#missing", "x:c"],
            "z": ["#z"],
        }, "fluid": {"a": ["#b"], "b": ["x:f"]}})
        self.assertEqual(resolved["item"]["a"], ["x:c"])
        self.assertEqual(resolved["fluid"]["a"], ["x:f"])
        self.assertEqual(issues, [
            {"kind": "item", "from": "a", "ref": "b", "reason": "cycle"},
            {"kind": "item", "from": "a", "ref": "missing", "reason": "missing"},
            {"kind": "item", "from": "z", "ref": "z", "reason": "cycle"},
        ])
