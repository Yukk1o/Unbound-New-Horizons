"""Project settings shared by local, Actions and Docker entry points."""
from recipe_graph.paths import PROFILE_DIR
import json
import os
from pathlib import Path
import re

DEFAULT = PROFILE_DIR / "ci_profile.json"


def load(path=None):
    path = Path(path or os.environ.get("RECIPE_CI_PROFILE", DEFAULT)).resolve()
    cfg = json.loads(path.read_text("utf-8-sig"))
    if cfg["minecraft"] != "1.21.1" or not re.fullmatch(r"21\.1\.\d+", cfg["neoforge"]):
        raise ValueError("当前只支持 Minecraft 1.21.1 和 NeoForge 21.1.x")
    if not re.fullmatch(r"[0-9a-f]{64}", cfg["release"]["sha256"]):
        raise ValueError("发布包 SHA-256 无效")
    if not re.fullmatch(r"https://[^\s]+", cfg["release"]["url"]):
        raise ValueError("发布包 URL 无效")
    if cfg["interactionProbe"] not in ("ubnh", None):
        raise ValueError("未知的服务端交互测试")
    for name in cfg["serverConfigs"]:
        if not re.fullmatch(r"config/[\w./-]+", name) or ".." in Path(name).parts:
            raise ValueError("服务端配置必须位于 config 目录内")
    for key in ("graph", "scenario", "questRules", "audit", "whitelist"):
        if key == "scenario" and cfg[key] is None:
            continue
        cfg[key] = (path.parent / cfg[key]).resolve(strict=True)
    return cfg


def library(cfg):
    return Path("libraries/net/neoforged/neoforge") / cfg["neoforge"]


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", choices=("release", "installer"))
    args = parser.parse_args()
    config = load()
    version = config["neoforge"]
    print({"release": config["release"]["url"],
           "installer": f"https://maven.neoforged.net/releases/net/neoforged/neoforge/{version}/neoforge-{version}-installer.jar"
           }[args.url])
