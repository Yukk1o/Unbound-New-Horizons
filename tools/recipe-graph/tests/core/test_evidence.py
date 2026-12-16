import unittest

from recipe_graph.graph.evidence import summarize
from recipe_graph.graph.mobdrops import index_graph


class EvidenceTests(unittest.TestCase):
    def test_removed_travel_item(self):
        rows = [{"id": "@travel/test", "inputs": [{"alts": ["rocket"]}], "outputs": ["@dim/test"]}]

        def check():
            return summarize({"removedOutputs": {"rocket": [{"recipe": "old"}]}}, {},
                             {}, *index_graph(rows), {}, {})["removedTravel"]

        self.assertEqual(check()["rocket"]["destinations"], ["@dim/test"])
        rows[0]["inputs"][0]["alts"].append("shuttle")
        self.assertFalse(check())
        rows[0]["inputs"][0]["alts"].pop()
        rows.append({"id": "replacement", "inputs": [], "outputs": ["rocket"]})
        self.assertFalse(check())

    def test_machine_removal_respects_alternatives(self):
        rows = [{"id": "a", "inputs": [{"machine": True, "alts": ["old"]}], "outputs": ["part"]}]
        def check():
            return summarize({"removedOutputs": {"old": [{"recipe": "removed"}]}}, {},
                             {"withoutRecipe": ["old"]}, *index_graph(rows), {}, {})
        self.assertEqual(check()["removedMachines"]["old"]["dependentOutputs"], {"part": ["a"]})
        rows.append({"id": "b", "inputs": [{"alts": ["tool"]}], "outputs": ["part"]})
        self.assertFalse(check()["removedMachines"]["old"]["dependentOutputs"])
        rows.append({"id": "new", "inputs": [{"alts": ["tool"]}], "outputs": ["old"]})
        self.assertFalse(check()["removedMachines"])

    def test_verified_operation_is_not_a_free_resource(self):
        mining = {"extensions": {"mod": {"evidence": {"item": {"status": "VERIFIED"}}}}}
        result = summarize({}, mining, {}, {}, {}, {"root": (0,), "drop": (3,)}, {})
        self.assertEqual(result["statuses"], {"root": "REACHABLE", "drop": "CONDITIONAL", "item": "UNRESOLVED"})
