"""Trusted module registry. Each CLI process analyzes one export."""
from functools import lru_cache
from importlib import import_module
import json
import re

from recipe_graph.adapters import ACTIVE
from recipe_graph.packages.active import active as packages
from recipe_graph.paths import SETTINGS
from recipe_graph.plugins import trusted

# A mod ID is a lookup key, never a Python import path supplied by the pack.
REGISTRY = {
    "abyssia": "abyssia",
    "ae2": "ae2",
    "cyber_ware_port": "cyber_ware_port",
    "enderio": "enderio",
    "excessive_utilities": "excessive_utilities",
    "forestry": "forestry",
    "ltxi": "ltxi",
    "mmcr": "mmcr",
    "mbd2": "mbd2",
    "modernfoundry": "modernfoundry",
    "supplementaries": "supplementaries",
    "biomesoplenty": "biomesoplenty",
    "mekanism": "mekanism",
    "mekanismelements": "mekanismelements",
    "immersiveengineering": "immersiveengineering",
}


# Optional integrations may use a vanilla serializer. Dispatch by recipe ID namespace.
INTEGRATIONS = {"storagedrawers": "storagedrawers"}
CRAFTING_SELECTORS = ("polymorph",)


def integration(namespace):
    if namespace in INTEGRATIONS:
        return import_module("." + INTEGRATIONS[namespace], __name__)


# Record-only codecs do not contribute to the graph extension manifest.
_EXTRA = {"hilt": "hilt", "moonlight": "moonlight", "farmersdelight": "farmersdelight",
          "spaceploitation": "spaceploitation"}
_INSTALLED = trusted().points["extensions"]
_DATA = packages().modules
_EXTERNAL = _INSTALLED.keys() | _DATA.keys()
_active_external = frozenset()
_reserved = _EXTRA.keys() | INTEGRATIONS.keys() | set(CRAFTING_SELECTORS) | {"minecraft", "neoforge", "kubejs", "recipe_graph"}
for providers in (ACTIVE.extensions, _INSTALLED, _DATA):
    if conflict := providers.keys() & (REGISTRY.keys() | _reserved):
        raise ValueError(f"模组扩展重复注册或占用保留名称 {sorted(conflict)}")
    REGISTRY.update(providers)
CODECS = {**REGISTRY, **_EXTRA}


# Hold raw resources until all nested JARs and their providers have been discovered.
RESOURCES = {
    "supplementaries": re.compile(r"data/supplementaries/worldgen/processor_list/remove_disabled_blocks\.json"),
    "forestry": re.compile(r"data/forestry/(?:bee_species|taxon|flower_type)/.+\.json"),
    "modernfoundry": re.compile(r"data/[^/]+/tinkering/tool_definitions/.+\.json"),
}
if not ACTIVE.resources.keys() <= ACTIVE.extensions.keys():
    raise ValueError("整合包专属资源缺少对应的扩展")
RESOURCES.update(ACTIVE.resources)


def inspect_jar_digest(archive, mod):
    import hashlib
    pos = archive.fp.tell()
    try:
        archive.fp.seek(0)
        mod["sha256"] = hashlib.file_digest(archive.fp, "sha256").hexdigest()
    finally:
        archive.fp.seek(pos)


def resource_owner(name):
    return next((key for key, pattern in RESOURCES.items() if pattern.fullmatch(name)), None)


def select(mods):
    return sorted(REGISTRY.keys() & mods.keys())


def manifest(keys):
    return {**trusted().manifest(keys, SETTINGS.get("adapter")), **packages().hashes}


def activate(keys, previous=None):
    """No external provider is activated by a recipe namespace alone."""
    global _active_external
    actual = manifest(keys)
    if previous is not None and actual != previous:
        raise ValueError("采集时的插件与当前锁文件不一致，请重新采集")
    _active_external = frozenset(keys) & _EXTERNAL
    return actual


@lru_cache(maxsize=None)
def module(name):
    if name in _DATA:
        return _DATA[name]
    if name in _INSTALLED:
        return trusted().load("extensions", name)
    if name in ACTIVE.extensions:
        return import_module(ACTIVE.extensions[name])
    return import_module("." + CODECS[name], __name__)


def for_type(kind):
    # Low-level codecs also work on a single record, without a pack manifest.
    key = (kind or "").partition(":")[0]
    if key in _EXTERNAL and key not in _active_external:
        return None
    return module(key) if key in CODECS else None


def conflict_machine(domain):
    key, sep, machine = domain.partition(":")
    if sep and machine and key in REGISTRY:
        return getattr(for_type(domain), "CONFLICT_MACHINE", None)


MACHINE_CODECS = ("mbd2",)


def infer_codecs(records):
    names = set()
    for row in records:
        kind = row.get("type", "")
        names.add(kind.partition(":")[0])
        for name in MACHINE_CODECS:
            if name not in names and module(name).matches(kind, row.get("json")):
                names.add(name)
    return dict.fromkeys(names - _EXTERNAL)


def recipe_codec(kind, raw, enabled=None):
    # Machine serializers may use a pack namespace in place of the mod ID.
    for name in MACHINE_CODECS:
        if enabled is None or name in enabled:
            codec = module(name)
            if codec.matches(kind, raw):
                return codec
    key = kind.partition(":")[0]
    if enabled is not None and key in REGISTRY and key not in enabled:
        return None
    return for_type(kind)


def load(folder, doc):
    path = folder / "mods.json"
    if path.is_file():
        mods = json.loads(path.read_text("utf8"))
    elif "extensions" in doc:
        mods = dict.fromkeys(doc["extensions"])
    else:
        # Legacy standalone exports have no manifest. Infer codecs, never versioned world evidence.
        rows = doc.get("recipes", [])
        mods = infer_codecs(rows.values() if isinstance(rows, dict) else rows)
    keys = select(mods)
    if "extensions" in doc and sorted(doc["extensions"]) != keys:
        raise ValueError("模组清单与配方扩展不一致，请重新采集")
    activate(keys, doc.get("plugins"))
    return {key: module(key) for key in keys}


def hooks(mods, name):
    for key in select(mods):
        callback = getattr(module(key), name, None)
        if callback:
            yield callback


def display_hooks(health):
    """A legacy report can select built-ins, never activate an unrelated entry point."""
    mods = dict.fromkeys(health.get("extensions", []))
    expected = trusted().manifest(mods, SETTINGS.get("adapter"))
    for key in select(mods):
        name = "extensions/" + key
        if name in expected and health.get("plugins", {}).get(name) != expected[name]:
            continue
        if callback := getattr(module(key), "describe", None):
            yield callback
