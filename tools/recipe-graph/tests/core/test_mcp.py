import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

from recipe_graph.paths import TOOL_DIR


@unittest.skipUnless(importlib.util.find_spec("mcp"), "optional MCP SDK")
class McpTests(unittest.IsolatedAsyncioTestCase):
    async def test_stdio(self):
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client
        data = {"recipes": {"demo": ["craft", [], ["target"], {}, {}, 1],
                            "make": ["craft", [[["part"], ["part"], 1, None, False, False]], ["goal"], {}, {}, 1]},
                "views": {"graph": {"target": "demo"}},
                "questReport": {"cycleMembers": {"fixture": ["part", "goal"]}},
                "diagnostics": {"solver": {"roots": [[], [], [], []], "gates": {}, "inactive": []},
                                "phases": {"target": 0}}}
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "index.html").write_text('<script id="reportData" type="application/json">'
                                              '{"gate":{"mode":"strict","blocked":true,"strictBlocks":["fixture"]}}</script>'
                                              '<script id="data" type="application/json">'
                                              + json.dumps(data) + '</script>', "utf8")
            params = StdioServerParameters(command=sys.executable,
                                           args=[str(TOOL_DIR / "ci.py"), "run", "mcp", "--out", tmp])
            async with stdio_client(params) as pipes, ClientSession(*pipes) as client:
                await client.initialize()
                tools = await client.list_tools()
                result = await client.call_tool("diagnose", {"action": "ci"})
                self.assertFalse(result.isError, result.content)
                self.assertEqual(result.structuredContent["result"]["blocking"]["rows"][0]["id"], "fixture")
                self.assertEqual({t.name for t in tools.tools}, {"diagnose", "simulate_impact", "search_startup", "simulate_seeds", "suggest_repairs"})
                result = await client.call_tool("search_startup", {"target": "goal", "pool": "items"})
                self.assertFalse(result.isError, result.content)
                self.assertIsNone(result.structuredContent["result"]["minimum"])
                result = await client.call_tool("simulate_seeds", {"target": "goal", "seeds": ["part"]})
                self.assertEqual(result.structuredContent["result"]["minimal"], [["part"]])
                result = await client.call_tool("suggest_repairs", {"target": "target"})
                self.assertEqual(result.structuredContent["result"]["status"], "already_reachable")
                result = await client.call_tool("simulate_impact", {"changes": [{"op": "disable", "recipe": "demo"}], "target": "goal"})
                self.assertFalse(result.isError, result.content)
                self.assertEqual(result.structuredContent["result"]["lost"]["rows"], ["target"])
                trace = result.structuredContent["result"]["blockerTrace"]
                self.assertEqual(trace["frontier"]["rows"][0]["path"], ["goal", "part"])
                result = await client.call_tool("diagnose", {"action": "item", "key": "target"})
                self.assertTrue(result.structuredContent["result"]["reachable"])
