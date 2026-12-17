"""Discover installed Python distributions without importing their code."""
import argparse
from functools import lru_cache
from importlib import metadata
import json
import os
from pathlib import Path
import re
from types import ModuleType

API = 1
GROUPS = {"extensions": "recipe_graph.extensions", "adapters": "recipe_graph.adapters"}
NAME = re.compile(r"[a-z][a-z0-9_]{0,63}")
MODULE = re.compile(r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*")


def describe(point):
    return {"distribution": point.dist.metadata["Name"], "version": point.dist.version, "entry": point.value}


def discover(group):
    return sorted(metadata.entry_points(group=GROUPS[group]), key=lambda p: (p.name, p.value))


def find(group, name, points):
    if not isinstance(name, str) or not NAME.fullmatch(name) or name == "generic":
        raise ValueError(f"不支持的插件标识 {name!r}")
    matches = [p for p in points if p.name == name]
    if not matches:
        raise ValueError(f"未安装已指定的插件 {group}/{name}")
    if len(matches) != 1:
        raise ValueError(f"插件入口重名 {group}/{name}，请保留唯一的发行包")
    point = matches[0]
    if not MODULE.fullmatch(point.value):
        raise ValueError(f"{group}/{name} 的入口必须指向 Python 模块")
    return point


def _unique(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"插件锁文件包含重复的键 {key}")
        obj[key] = value
    return obj


class Registry:
    """A lock authorizes code execution. Never take its path from a data profile."""
    def __init__(self, path=None):
        self.points = {group: {} for group in GROUPS}
        if path is None:
            return
        doc = json.loads(Path(path).read_text("utf-8-sig"), object_pairs_hook=_unique)
        if (not isinstance(doc, dict) or set(doc) != {"api", *GROUPS}
                or type(doc["api"]) is not int or doc["api"] != API):
            raise ValueError("插件锁文件版本或字段无效")
        for group in GROUPS:
            if not isinstance(doc[group], dict):
                raise ValueError(f"{group} 必须是插件名映射")
            points = discover(group) if doc[group] else []
            for name, locked in doc[group].items():
                point = find(group, name, points)
                actual = describe(point)
                if locked != actual:
                    raise ValueError(f"插件与锁文件不一致 {group}/{name}，期望 {locked}，已安装 {actual}")
                self.points[group][name] = point

    @lru_cache(maxsize=None)
    def load(self, group, name):
        provider = self.points[group][name].load()
        key = "MOD_ID" if group == "extensions" else "PACK_ID"
        if (not isinstance(provider, ModuleType) or getattr(provider, key, None) != name
                or type(getattr(provider, "PLUGIN_API", None)) is not int or provider.PLUGIN_API != API):
            raise ValueError(f"插件 {group}/{name} 必须声明 {key}={name!r} 和 PLUGIN_API={API}")
        return provider

    def manifest(self, enabled, adapter):
        result = {}
        for group, names in (("extensions", enabled), ("adapters", [adapter])):
            for name in sorted(set(names) & self.points[group].keys()):
                result[f"{group}/{name}"] = describe(self.points[group][name])
        return result


@lru_cache(maxsize=1)
def trusted():
    from recipe_graph.paths import PROJECT, TOOL_DIR
    lock = os.environ.get("RECIPE_CI_PLUGINS")
    if not lock and PROJECT.get("plugins"):
        lock = TOOL_DIR / PROJECT["plugins"]
    return Registry(lock or None)


def main(argv=None):
    parser = argparse.ArgumentParser(description="管理已安装的代码插件。发现和校验只读取发行包元数据。")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list", help="列出环境中声明的插件")
    lock = commands.add_parser("lock", help="为显式选定的插件创建锁文件")
    lock.add_argument("--extension", dest="extensions", action="append", default=[])
    lock.add_argument("--adapter", dest="adapters", action="append", default=[])
    lock.add_argument("--out", type=Path, required=True)
    commands.add_parser("check", help="对照安装环境校验锁文件").add_argument("path", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.command == "list":
            doc = {key: [dict(name=p.name, **describe(p)) for p in discover(key)] for key in GROUPS}
        elif args.command == "check":
            registry = Registry(args.path)
            doc = {key: list(points) for key, points in registry.points.items()}
        else:
            if not args.extensions and not args.adapters:
                parser.error("至少指定一个 --extension 或 --adapter")
            doc = {"api": API}
            for key in GROUPS:
                points = discover(key)
                names = sorted(set(getattr(args, key)))
                doc[key] = {name: describe(find(key, name, points)) for name in names}
            with args.out.open("x", encoding="utf8", newline="\n") as output:
                output.write(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
        print(json.dumps(doc, ensure_ascii=False, indent=2))
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
