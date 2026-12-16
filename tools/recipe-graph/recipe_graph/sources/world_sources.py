"""Versioned worldgen hooks and data-driven NeoForge loot modifiers."""
from recipe_graph.paths import DATA_DIR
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
    if mods.get("immersiveengineering", {}).get("jar") == "ImmersiveEngineering-1.21.1-12.4.2-194.jar":
        path = DATA_DIR / "ie_loot.json"
        for key, obj in json.loads(path.read_text("utf8")).items():
            ingest(state, key, obj)
    return state


def ore_settings(mods, config):
    snapshot = json.loads((DATA_DIR / "ore_settings.json").read_text("utf8"))
    rules = {}
    for mod, jar, filename in (
        ("immersiveengineering", "ImmersiveEngineering-1.21.1-12.4.2-194.jar", "immersiveengineering-server.toml"),
        ("mekanism", "Mekanism-1.21.1-10.7.19.85.jar", "Mekanism/world.toml"),
    ):
        if mods.get(mod, {}).get("jar") != jar:
            continue
        path = config / filename
        cfg = snapshot[mod]
        if path.is_file():
            raw = tomllib.loads(path.read_text("utf-8-sig"))
            cfg = raw.get("ores", {}) if mod == "immersiveengineering" else raw
        for name, spec in cfg.items():
            if not isinstance(spec, dict):
                continue
            if mod == "immersiveengineering":
                rules[mod + ":" + name] = (spec.get("vein_size", 0) > 0 and spec.get("attempts_per_chunk", 0) > 0
                                            and spec.get("min_y", 1) <= spec.get("max_y", 0))
            else:
                for variant, vein in spec.items():
                    if isinstance(vein, dict):
                        rules["ore_" + name + "_" + variant] = bool(
                            spec.get("shouldGenerate") and vein.get("shouldGenerate")
                            and vein.get("perChunk", 0) > 0 and vein.get("maxVeinSize", 0) > 0)
    return rules


def prepare(l0, kubejs, config):
    from copy import deepcopy
    from recipe_graph.collection.collect import load_json_text
    state = deepcopy(l0.get("worldLoot", {}))
    state["oreSettings"] = ore_settings(l0["mods"], config)
    # BOPSurfaceRuleData uses black sand on volcanic plains even though
    # the standalone black sand disk is not placed in any biome.
    if l0["mods"].get("biomesoplenty", {}).get("jar", "").endswith("BiomesOPlenty-neoforge-1.21.1-21.1.0.14.jar"):
        state["surfaces"] = {"biomesoplenty:volcanic_plains": ["biomesoplenty:black_sand"]}
    data = kubejs / "data"
    for path in sorted(data.glob("*/loot_modifiers/**/*.json")):
        ingest(state, "data/" + path.relative_to(data).as_posix(), load_json_text(path.read_text("utf-8-sig")))
    # AE2 19.2.20 MeteoritePlacer.placeChest places a Mysterious Cube.
    # The common config defaults to true in this version.
    jar = l0["mods"].get("ae2", {}).get("jar", "")
    if jar.endswith("appliedenergistics2-19.2.20.jar"):
        path = config / "ae2-common.toml"
        settings = tomllib.loads(path.read_text("utf-8-sig")) if path.exists() else {}
        gen = settings.get("worldGen", {})
        state["meteorite"] = {"presses": gen.get("spawnPressesInMeteorites", True) is True,
                              "flawlessOnly": gen.get("spawnFlawlessOnly", False) is True,
                              "config": "ae2-common.toml" if path.exists() else "19.2.20 默认配置"}
    return state


def block_modifier(obj):
    """Accept only the supported conjunction. Never drop unknown restrictions."""
    item = obj.get("item", {})
    if obj.get("type") != "immersiveengineering:add_drop" or obj.get("neoforge:conditions"):
        return
    if not item.get("id") or item.get("components") or item.get("count", 1) <= 0:
        return
    block, chance, notes = None, 1, []
    for cond in obj.get("conditions", []):
        kind = cond.get("condition")
        if kind == "minecraft:block_state_property" and not block and not cond.get("properties"):
            block = cond.get("block")
        elif kind == "minecraft:random_chance" and isinstance(cond.get("chance"), (int, float)) and 0 < cond["chance"] <= 1:
            chance *= cond["chance"]
        elif kind == "minecraft:inverted" and cond.get("term") == {
                "condition": "minecraft:match_tool", "predicate": {"items": "#c:tools/shear"}}:
            notes.append("不用剪刀")
        else:
            return
    if block:
        return block, item["id"], chance, notes


def washing_recipes(events):
    def slot(name, **extra):
        return {"raw": [name], "alts": [name], "count": 1, **extra}

    for event in events:
        yield {"id": "@wash/" + event["input"], "type": "recipe_graph:cauldron_wash",
               "inputs": [slot(event["input"]), slot("minecraft:water_bucket", tool=True),
                          slot("minecraft:cauldron", machine=True)],
               "machineState": "machine", "outputs": [event["output"]], "ok": True,
               "eventFile": event["file"]}


def modifiers(state, unknown):
    for name in sorted(set(state.get("entries", []))):
        obj = state.get("definitions", {}).get(name, {})
        if obj.get("type") != "immersiveengineering:add_drop":
            continue
        parsed = block_modifier(obj)
        if parsed:
            yield name, parsed
        else:
            unknown[name] = "附加掉落条件或组件未解析"
