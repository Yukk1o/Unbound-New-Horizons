"""Keep domain code usable independently of a server, a pack and the HTML viewer."""
import ast
from pathlib import Path
import unittest

from recipe_graph.paths import TOOL_DIR


class LayerTests(unittest.TestCase):
    def test_dependency_direction(self):
        root = TOOL_DIR / "recipe_graph"
        for layer in ("graph", "sources", "extensions", "artifacts", "checks", "runtime", "packages"):
            forbidden = {"analysis", "server", "reporting"}
            if layer not in ("checks", "runtime"):
                forbidden |= {"collection", "checks", "runtime"}
            for file in (root / layer).rglob("*.py"):
                with self.subTest(file=str(file.relative_to(root))):
                    tree = ast.parse(file.read_text("utf-8-sig"))
                    imports = []
                    for node in ast.walk(tree):
                        if isinstance(node, ast.Import):
                            imports.extend(alias.name for alias in node.names)
                        if isinstance(node, ast.ImportFrom) and node.module:
                            imports.extend(node.module + "." + alias.name for alias in node.names)
                    local = {name.split(".")[1] for name in imports if name.startswith("recipe_graph.")}
                    self.assertFalse(local & forbidden, local & forbidden)
                    if file in (root / "graph/routes.py", root / "graph/cycles.py"):
                        self.assertFalse(local, local)

    def test_engine_has_no_pack_identifiers(self):
        paths = [TOOL_DIR / "ci.py"]
        for folder in ("recipe_graph", "web", "js"):
            paths.extend(p for p in (TOOL_DIR / folder).rglob("*")
                         if p.suffix in {".py", ".js", ".mjs", ".css", ".html", ".json"})
        for path in paths:
            with self.subTest(file=str(path.relative_to(TOOL_DIR))):
                self.assertNotRegex(path.read_text("utf-8-sig").lower(),
                                    r"ubnh|new_horizoncore|unboundmm:|unbound:")
