"""Versioned worldgen hooks and data-driven NeoForge loot modifiers."""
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
        path = Path(__file__).with_name("data") / "ie_loot.json"
        for key, obj in json.loads(path.read_text("utf8")).items():
            ingest(state, key, obj)
    return state


def prepare(l0, kubejs, config):
    from copy import deepcopy
    from collect import load_json_text
    state = deepcopy(l0.get("worldLoot", {}))
    data = kubejs / "data"
    for path in sorted(data.glob("*/loot_modifiers/**/*.json")):
        ingest(state, "data/" + path.relative_to(data).as_posix(), load_json_text(path.read_text("utf-8-sig")))
    # AE2 19.2.20 MeteoritePlacer.placeChest places a Mysterious Cube.
    # The common config defaults to true in this version.
    jar = l0["mods"].get("ae2", {}).get("jar", "")
    if jar.endswith("appliedenergistics2-19.2.20.jar"):
        path = config / "ae2-common.toml"
        settings = tomllib.loads(path.read_text("utf-8-sig")) if path.exists() else {}
        state["meteorite"] = {"presses": settings.get("worldGen", {}).get("spawnPressesInMeteorites", True) is True,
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
