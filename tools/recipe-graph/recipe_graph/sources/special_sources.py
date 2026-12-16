"""Attach observed paths only for the verified provider versions."""
from recipe_graph.paths import DATA_DIR
from recipe_graph.extensions import module, select
import json

DATA = DATA_DIR / "special_sources.json"


def attach(folder, doc, recipes, records, mobs, tags=None):
    ref = json.loads(DATA.read_text("utf8"))
    mods = json.loads((folder / "mods.json").read_text("utf8")) if (folder / "mods.json").exists() else {}
    runtime = doc.get("meta", {}).get("source") == "runtime"
    evidence = doc.get("interactions", {}).get("server", {}).get("special", {}) if runtime else ref
    info = {"origin": "本次服务端实测" if runtime else "同版本实测快照",
            "parents": {}, "crafts": [], "unmatched": [], "drops": {}}

    def matches(mod):
        return mods.get(mod, {}).get("jar") == ref["jars"][mod]

    providers = [module(key) for key in select(mods) if key in ref["jars"] and matches(key)]
    for provider in providers:
        if hasattr(provider, "prepare_recipes"):
            provider.prepare_recipes(recipes, records)
    if not evidence or evidence.get("errors"):
        info["unavailable"] = True
        return info
    for provider in providers:
        if hasattr(provider, "observed"):
            provider.observed(doc, recipes, records, mobs, tags, ref, evidence, info)
    return info


def inherit_dimensions(evidence, parents):
    for mob, parent in parents.items():
        if parent in evidence:
            evidence[mob] = {**evidence.get(mob, {}), **evidence[parent]}
