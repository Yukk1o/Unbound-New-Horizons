"""Locations shared by entry points, analysis modules and tests."""
from pathlib import Path

TOOL_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = TOOL_DIR.parents[1]
PROFILE_DIR = TOOL_DIR / "profiles" / "ubnh"
DATA_DIR = TOOL_DIR / "data"
WEB_DIR = TOOL_DIR / "web"
OUT_DIR = TOOL_DIR / "out"
