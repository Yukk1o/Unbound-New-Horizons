"""Exercise the public entry point without relying on the checkout as cwd."""
import subprocess
import sys
import tempfile
import unittest

import ci
from recipe_graph.paths import TOOL_DIR


class CommandTests(unittest.TestCase):
    def test_command_help(self):
        with tempfile.TemporaryDirectory() as cwd:
            for name in ci.COMMANDS:
                with self.subTest(command=name):
                    result = subprocess.run(
                        [sys.executable, TOOL_DIR / "ci.py", "run", name, "--help"],
                        cwd=cwd, capture_output=True,
                    )
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertIn(b"--help", result.stdout)

    def test_unknown_command(self):
        result = subprocess.run(
            [sys.executable, TOOL_DIR / "ci.py", "run", "unregistered"],
            capture_output=True,
        )
        self.assertEqual(result.returncode, 2)
