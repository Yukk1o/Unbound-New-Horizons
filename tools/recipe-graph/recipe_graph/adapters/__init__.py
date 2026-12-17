"""Contracts between the engine and a trusted, explicitly registered pack."""
from dataclasses import dataclass, field
from importlib.util import module_from_spec, spec_from_file_location
import os
from pathlib import Path
import sys
from typing import Callable
from types import ModuleType
import re

from recipe_graph.paths import PROJECT, SETTINGS, TOOL_DIR
from recipe_graph.plugins import trusted


@dataclass(frozen=True)
class Adapter:
    normalize: Callable = lambda kind, body: None
    legacy_recipes: frozenset = frozenset()
    defaults: dict = field(default_factory=dict)
    mirror: re.Pattern | None = None
    fluid_ports: set = field(default_factory=set)
    energy_pools: set = field(default_factory=set)
    rings: set = field(default_factory=set)
    creatures: str | None = None
    probes: dict[str, ModuleType] = field(default_factory=dict)
    compat: Callable | None = None
    describe: Callable | None = None
    restore_snapshot: Callable | None = None
    solidifier: Callable | None = None
    extensions: dict[str, str] = field(default_factory=dict)
    resources: dict[str, re.Pattern] = field(default_factory=dict)
    commands: dict[str, str] = field(default_factory=dict)
    server_digests: dict[str, str] = field(default_factory=dict)


def _registered(name):
    """Load exactly one package without adding the pack root to sys.path."""
    external = os.environ.get("RECIPE_CI_ADAPTER")
    registered = PROJECT.get("adapters", {}).get(name)
    if name in trusted().points["adapters"]:
        if external or registered:
            raise ValueError(f"适配器 {name} 同时来自本地目录和已安装插件")
        package = trusted().load("adapters", name)
        if not isinstance(getattr(package, "RULES", None), Adapter):
            raise TypeError(f"适配器 {name} 必须导出 Adapter 类型的 RULES")
        return package.RULES
    if not external and not registered:
        raise ValueError(f"未知整合包适配器 {name}，请用 RECIPE_CI_ADAPTER 指定受信任的适配器目录")
    root = Path(external) if external else TOOL_DIR / registered
    source = (root / "__init__.py").resolve(strict=True)
    key = __name__ + ".project"
    package = sys.modules.get(key)
    if package is None:
        spec = spec_from_file_location(key, source)
        package = module_from_spec(spec)
        sys.modules[key] = package
        try:
            spec.loader.exec_module(package)
        except BaseException:
            del sys.modules[key]
            raise
    if Path(package.__file__) != source or getattr(package, "PACK_ID", None) != name:
        raise ValueError(f"适配器与配置不匹配，需要 {name}，当前为 {getattr(package, 'PACK_ID', None)}")
    if not isinstance(getattr(package, "RULES", None), Adapter):
        raise TypeError(f"适配器 {name} 必须导出 Adapter 类型的 RULES")
    return package.RULES


def resolve(cfg):
    name = cfg.get("adapter", "generic")
    if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9_-]+", name):
        raise ValueError(f"未知整合包适配器 {name}")
    rules = Adapter() if name == "generic" else _registered(name)
    key = cfg.get("interactionProbe")
    if key is not None and key not in rules.probes:
        raise ValueError(f"适配器 {name} 不支持交互测试 {key}")
    return rules, rules.probes.get(key)


ACTIVE, PROBE = resolve(SETTINGS)
