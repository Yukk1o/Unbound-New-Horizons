"""Unbound 0.17.0 GasGiantsEvents and GasGiantsHooks.grow/towerLayer."""
from recipe_graph.extensions import inspect_jar_digest as inspect_jar

JAR = "unbound-neoforge-1.21.1-0.17.0.jar"
SHA = "3df4ec4bc275221c76bbb581c1eae5fdb623590937329816ad39f020b8bb42d0"
SHA_023 = "ac7d2343cb23104efaea84bf59b042ff421eb7bc6fa7e17c338304faca97a0eb"
SATURN = "unbound:saturn"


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
