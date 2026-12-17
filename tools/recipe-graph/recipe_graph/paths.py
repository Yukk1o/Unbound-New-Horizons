"""Locations shared by entry points, analysis modules and tests."""
import json
import os
from pathlib import Path
import re

TOOL_DIR = Path(__file__).resolve().parents[1]
DEFAULT = TOOL_DIR / "profiles" / "ubnh" / "ci_profile.json"
PROFILE_PATH = Path(os.environ.get("RECIPE_CI_PROFILE", DEFAULT)).resolve()
PROFILE_DIR = PROFILE_PATH.parent


def export_name(cfg):
    name = cfg.get("exportFile", "recipes.json")
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9_-]+\.json", name):
        raise ValueError("exportFile 必须为单个 JSON 文件名")
    if name in {"interaction_probe.json", "probe_plan.json", "mods.json", "tags_final.json", "runtime_diff.json",
                "recipe_graph.json", "graph_diff.json", "ci_baseline.json", "ci_trend.json", "cycle_report.json", "quest_report.json", "audit_report.json"}:
        raise ValueError("exportFile 与检查产物重名")
    return name


# Each CLI process owns one profile. Never fall back to another pack's project or snapshots.
SETTINGS = json.loads(PROFILE_PATH.read_text("utf-8-sig"))
REPO_ROOT = (PROFILE_DIR / SETTINGS.get("projectRoot", ".")).resolve()
DATA_DIR = (PROFILE_DIR / SETTINGS.get("snapshots", "data")).resolve()
EXPORT_FILE = export_name(SETTINGS)


def rule_path(key):
    value = SETTINGS.get(key)
    return PROFILE_DIR / value if value else None


MACHINES = rule_path("machines") or PROFILE_DIR / "machines.json"
WEB_DIR = TOOL_DIR / "web"
OUT_DIR = TOOL_DIR / "out"
