"""Project settings shared by local, Actions and Docker entry points."""
from recipe_graph.paths import DEFAULT, PROFILE_PATH, export_name
from recipe_graph.adapters import resolve
import json
from pathlib import Path
import re


# Register a platform only after validating its data formats, loader and server setup.
PLATFORMS = {"neoforge-1.21.1": ("1.21.1", r"21\.1\.\d+")}


def validate_platform(cfg):
    name = cfg.get("platform", "neoforge-1.21.1")
    if name not in PLATFORMS:
        raise ValueError(f"不支持该平台 {name}")
    minecraft, loader = PLATFORMS[name]
    if cfg["minecraft"] != minecraft or not re.fullmatch(loader, cfg["neoforge"]):
        raise ValueError(f"版本与平台 {name} 不匹配")


def load(path=None):
    path = Path(path or PROFILE_PATH).resolve()
    cfg = json.loads(path.read_text("utf-8-sig"))
    cfg["exportFile"] = export_name(cfg)
    validate_platform(cfg)
    if not re.fullmatch(r"[0-9a-f]{64}", cfg["release"]["sha256"]):
        raise ValueError("发布包 SHA-256 无效")
    if not re.fullmatch(r"https://[^\s]+", cfg["release"]["url"]):
        raise ValueError("发布包 URL 无效")
    resolve(cfg)
    for name in [cfg.get("patches", "patched-mods"), *cfg.get("serverFolders", [])]:
        if not re.fullmatch(r"[\w-]+", name) or name in ("mods", "kubejs", "libraries"):
            raise ValueError("无效的服务端拷贝目录")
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
    parser.add_argument("url", choices=("release", "installer", "export"))
    args = parser.parse_args()
    config = load()
    version = config["neoforge"]
    print({"export": config["exportFile"], "release": config["release"]["url"],
           "installer": f"https://maven.neoforged.net/releases/net/neoforged/neoforge/{version}/neoforge-{version}-installer.jar"
           }[args.url])
