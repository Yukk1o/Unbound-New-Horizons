"""Unbound 0.17.0 world events and travel routes."""
import hashlib
import re

from recipe_graph.extensions import inspect_jar_digest as inspect_jar

JAR = "unbound-neoforge-1.21.1-0.17.0.jar"
SHA = "3df4ec4bc275221c76bbb581c1eae5fdb623590937329816ad39f020b8bb42d0"
SHA_023 = "ac7d2343cb23104efaea84bf59b042ff421eb7bc6fa7e17c338304faca97a0eb"
SATURN = "unbound:saturn"
SHIPS_SHA = "a8c874bbf1a2b48823faff27d9b8f751ba827737f3f33828d16478fd7b8aea4e"


def ingest(l0, stats, jar, name, raw, parse):
    """ShipCatalog reads the nested asset directly, outside the datapack manager."""
    state = l0.setdefault("worldLoot", {})
    if hashlib.sha256(raw).hexdigest() != SHIPS_SHA:
        state.pop("spaceShips", None)
        stats["unknown_ship_catalog"] += 1
        return
    catalog = parse(raw.decode("utf-8-sig"))
    state["spaceShips"] = sorted({"unbound:" + s["item"] for s in catalog["forms"]
                                  if s["road"] == "space" and re.fullmatch(r"ship_[a-z_]+", s["item"])})


def world_data(l0, kubejs, config):
    mod = l0["mods"]["unbound"]
    return {"supported": mod.get("jar") == JAR and mod.get("sha256", SHA) in (SHA, SHA_023),
            "hashed": "sha256" in mod}


def world_blocks(data, dimensions):
    state = data.get("worldLoot", {}).get("unbound", {})
    if SATURN not in dimensions or not state.get("supported") or (data.get("runtime") and not state.get("hashed")):
        return
    note = "土星大白斑事件期间的临时云塔，需在消散前采矿，未实测事件触发"
    if not state.get("hashed"):
        note += "，离线快照仅匹配文件名"
    for block in ("unbound:tholin_amber_ore", "unbound:helium_pearl_ore"):
        yield SATURN, block, "@event/unbound:great_white_spot", note


def uses_start_pool(data, kind):
    """Settled variants place a jigsaw start pool. Deep dungeons have their own generator."""
    state = data.get("worldLoot", {}).get("unbound", {})
    return kind in ("unbound:settled", "unbound:settled_village") and state.get("supported") and state.get("hashed")


def travel_rules(data):
    """Worlds.realm, Route.hub, RocketTier and Worlds.refusal in the checked JAR."""
    state = data.get("worldLoot", {}).get("unbound", {})
    if not (state.get("supported") and state.get("hashed")):
        return {}
    result = {}
    for route, hub, vehicle, cell, destinations in (
        ("rift", "the_end", "rift_shuttle", "rift_thread",
         {"facet": None, "breath": "glass_armour", "hive": "mirror_boards", "eye": "eyelid"}),
        ("vent", "the_nether", "diving_bell", "ember_chain",
         {"forge": None, "ash": "heat_belt", "mycelium": "slag_jacket", "lament": "damper"}),
    ):
        for name, module in destinations.items():
            dim = "unbound:" + name
            if dim not in data.get("dimension", {}):
                continue
            required = ["@dim/minecraft:" + hub, "unbound:" + vehicle, "unbound:" + cell]
            if module:
                required.append("unbound:module_" + module)
            result[dim] = dict(name=dim, requires=required, progress=route + "/" + name,
                               note="还需航线进度、可用载具和足量燃料，未实测起飞")
    # Worlds.refusal rejects rockets for SmallWorlds, including Pluto.
    # ShipTravel.leave/enter, SpaceMap.landable and HemeraSystem define the route.
    ships = data.get("worldLoot", {}).get("spaceShips", [])
    levels = data.get("dimension", {})
    solar = "unbound:solar_system"
    if ships and solar in levels:
        result[solar] = dict(name="太阳系", requires=["@dim/minecraft:overworld"], requiresAny=[ships],
                             note="需有可驾驶的太空船并升至离开高度，未实测飞行和补给")
        for key in ("ceres", "io", "europa", "titan", "enceladus", "miranda", "triton", "pluto", "charon"):
            dim = "unbound:" + key
            if dim in levels:
                result[dim] = dict(name=dim, requires=["@dim/" + solar],
                                   note="须从太阳系驾驶太空船降落，火箭无法直达，未实测着陆")
        if "unbound:thalassia_system" in levels:
            result["unbound:thalassia_system"] = dict(
                name="赫墨拉星系", requires=["@dim/" + solar],
                note="需找到并通过太阳系的 thalassia_mouth 通道，未实测通行")
            if "unbound:thalassia" in levels:
                result["unbound:thalassia"] = dict(
                    name="Thalassia", requires=["@dim/unbound:thalassia_system"],
                    note="需从赫墨拉星系驾驶太空船降落，火箭无法直达，未实测着陆")
    return result


def finish_recipe(row, raw, parse_slot):
    if row["type"] != "unbound:electrolysis" or not isinstance(raw.get("items"), list):
        return
    choices = parse_slot(raw["items"], "item")
    if choices:
        row["inputs"].append({"raw": list(dict.fromkeys(choices)), "alts": [], "count": 1})
    if isinstance(raw.get("chance"), (float, int)) and raw["chance"] < 1:
        row["outputChances"] = {o: raw["chance"] for o in row["outputs"]}
