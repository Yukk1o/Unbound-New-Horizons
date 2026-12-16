"""Only registered, in-tree adapters may extend an analysis process."""
from dataclasses import dataclass, field
from typing import Callable
from types import ModuleType
import re

from recipe_graph.paths import SETTINGS


@dataclass(frozen=True)
class Adapter:
    normalize: Callable = lambda kind, body: None
    legacy_recipes: frozenset = frozenset()
    defaults: dict = field(default_factory=dict)
    mirror: re.Pattern | None = None
    fluid_ports: set = field(default_factory=set)
    energy_pools: set = field(default_factory=set)
    assembly_types: set = field(default_factory=set)
    electrolysis: set = field(default_factory=set)
    coking: set = field(default_factory=set)
    rings: set = field(default_factory=set)
    creatures: str | None = None
    probes: dict[str, ModuleType] = field(default_factory=dict)
    compat: Callable | None = None
    solidifier: Callable | None = None


def resolve(cfg):
    name = cfg.get("adapter", "generic")
    if name == "ubnh":
        from .ubnh import RULES as rules
    elif name == "generic":
        rules = Adapter()
    else:
        raise ValueError(f"未知整合包适配器 {name}")
    key = cfg.get("interactionProbe")
    if key is not None and key not in rules.probes:
        raise ValueError(f"适配器 {name} 不支持交互测试 {key}")
    return rules, rules.probes.get(key)


ACTIVE, PROBE = resolve(SETTINGS)
