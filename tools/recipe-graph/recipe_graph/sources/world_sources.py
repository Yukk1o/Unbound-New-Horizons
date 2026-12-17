"""Versioned worldgen hooks and data-driven NeoForge loot modifiers."""
from recipe_graph.paths import DATA_DIR
from recipe_graph.extensions import for_type, module, select
import json
from pathlib import Path
import tomllib


def ingest(state, path, obj):
    _, namespace, _, name = path.split("/", 3)
    if path == "data/neoforge/loot_modifiers/global_loot_modifiers.json":
        entries = state.setdefault("entries", [])
        if obj.get("replace"):
            entries.clear()
        entries.extend(obj.get("entries", []))
    else:
        state.setdefault("definitions", {})[namespace + ":" + name[:-5]] = obj


def bundled(mods):
    state = {}
    for key in select(mods):
        provider = module(key)
        if hasattr(provider, "LOOT_FILE") and mods[key].get("jar") == provider.ORE_JAR:
            for path, obj in json.loads((DATA_DIR / provider.LOOT_FILE).read_text("utf8")).items():
                ingest(state, path, obj)
    return state


def ore_settings(mods, config):
    rules = {}
    for mod in select(mods):
        provider = module(mod)
        if not hasattr(provider, "ore_settings") or mods[mod].get("jar") != provider.ORE_JAR:
            continue
        filename, section = provider.ORE_CONFIG
        path = config / filename
        if path.is_file():
            raw = tomllib.loads(path.read_text("utf-8-sig"))
            cfg = raw.get(section, {}) if section else raw
        else:
            cfg = json.loads((DATA_DIR / "ore_settings.json").read_text("utf8"))[mod]
        rules.update(provider.ore_settings(cfg))
    return rules


def prepare(l0, kubejs, config):
    from copy import deepcopy
    from recipe_graph.collection.collect import load_json_text
    state = deepcopy(l0.get("worldLoot", {}))
    state["oreSettings"] = ore_settings(l0["mods"], config)
    data = kubejs / "data"
    for path in sorted(data.glob("*/loot_modifiers/**/*.json")):
        ingest(state, "data/" + path.relative_to(data).as_posix(), load_json_text(path.read_text("utf-8-sig")))
    for path in sorted(data.glob("*/loot_table/**/*.json")):
        namespace, _, table = path.relative_to(data).as_posix().split("/", 2)
        if table.startswith(("chests/", "archaeology/")):
            state.setdefault("chestTables", {})[namespace + ":" + table[:-5]] = load_json_text(
                path.read_text("utf-8-sig"))
    for key in select(l0["mods"]):
        provider = module(key)
        if hasattr(provider, "world_rules"):
            provider.world_rules(state, l0, config)
        if hasattr(provider, "world_data"):
            state[key] = provider.world_data(l0, kubejs, config)
    return state


def washing_recipes(events):
    def slot(name, **extra):
        return {"raw": [name], "alts": [name], "count": 1, **extra}

    for event in events:
        if event.get("method") == "water":
            yield {"id": "@wash/" + event["input"], "type": "recipe_graph:water_wash",
                   "inputs": [slot(event["input"]), slot("fluid:minecraft:water", tool=True)],
                   "machineState": "hand", "outputs": [event["output"]], "outputCount": 1,
                   "ok": True, "eventFile": event["file"]}
            continue
        yield {"id": "@wash/" + event["input"], "type": "recipe_graph:cauldron_wash",
               "inputs": [slot(event["input"]), slot("minecraft:water_bucket", tool=True),
                          slot("minecraft:cauldron", machine=True)],
               "machineState": "machine", "outputs": [event["output"]], "ok": True,
               "eventFile": event["file"]}


def modifiers(state, unknown):
    for name in sorted(set(state.get("entries", []))):
        obj = state.get("definitions", {}).get(name, {})
        handler = getattr(for_type(obj.get("type", "")), "block_modifier", None)
        if not handler:
            continue
        parsed = handler(obj)
        if parsed:
            yield name, parsed
        else:
            unknown[name] = "附加掉落条件或组件未解析"
