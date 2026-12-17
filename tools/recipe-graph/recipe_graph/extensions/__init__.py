"""Trusted module registry. Each CLI process analyzes one export."""
from functools import lru_cache
from importlib import import_module
import json
import re

# A mod ID is a lookup key, never a Python import path supplied by the pack.
REGISTRY = {
    "abyssia": "abyssia",
    "ae2": "ae2",
    "cyber_ware_port": "cyberware",
    "enderio": "enderio",
    "excessive_utilities": "excessive_utilities",
    "forestry": "forestry",
    "ltxi": "ltxi",
    "unbound": "unbound",
    "new_horizoncore": "new_horizoncore",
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


def integration(namespace):
    if namespace in INTEGRATIONS:
        return import_module("." + INTEGRATIONS[namespace], __name__)


# Record-only codecs do not contribute to the graph extension manifest.
CODECS = {**REGISTRY, "hilt": "hilt", "moonlight": "moonlight", "farmersdelight": "farmersdelight"}


# Hold raw resources until all nested JARs and their providers have been discovered.
RESOURCES = {
    "supplementaries": re.compile(r"data/supplementaries/worldgen/processor_list/remove_disabled_blocks\.json"),
    "unbound": re.compile(r"assets/unbound/ships\.json"),
    "forestry": re.compile(r"data/forestry/(?:bee_species|taxon|flower_type)/.+\.json"),
    "modernfoundry": re.compile(r"data/[^/]+/tinkering/tool_definitions/.+\.json"),
}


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


@lru_cache(maxsize=None)
def module(name):
    return import_module("." + CODECS[name], __name__)


def for_type(kind):
    # Low-level codecs also work on a single record, without a pack manifest.
    key = (kind or "").partition(":")[0]
    return module(key) if key in CODECS else None


MACHINE_CODECS = ("mbd2",)


def infer_codecs(records):
    names = set()
    for row in records:
        kind = row.get("type", "")
        names.add(kind.partition(":")[0])
        for name in MACHINE_CODECS:
            if name not in names and module(name).matches(kind, row.get("json")):
                names.add(name)
    return dict.fromkeys(names)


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
    return {key: module(key) for key in keys}


def hooks(mods, name):
    for key in select(mods):
        callback = getattr(module(key), name, None)
        if callback:
            yield callback
