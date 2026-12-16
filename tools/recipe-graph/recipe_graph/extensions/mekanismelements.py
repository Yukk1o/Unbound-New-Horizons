"""TileEntitySeawaterPump.onUpdateServer and SEAWATER_STACK, NeoForge 3.0.19."""
import hashlib

from recipe_graph.sources.spawns import biome_index

JAR = "MekanismElements-1.21.1-3.0.19-NeoForge.jar"
SHA = "a7f3c5c6a35bbb749662738cd08cfff7124e126482d5a1e914803714d575580e"
PUMP = "mekanismelements:seawater_pump"
FLUID = "fluid:mekanismelements:seawater"
DIM = "minecraft:overworld"


def inspect_jar(archive, mod):
    pos = archive.fp.tell()
    try:
        archive.fp.seek(0)
        mod["sha256"] = hashlib.file_digest(archive.fp, "sha256").hexdigest()
    finally:
        archive.fp.seek(pos)


def world_data(l0, kubejs, config):
    mod = l0["mods"]["mekanismelements"]
    # Older offline L0 snapshots only carry the release filename.
    return {"supported": mod.get("jar") == JAR and mod.get("sha256", SHA) == SHA,
            "hashed": "sha256" in mod}


def world_recipes(data, records, tags, dimensions):
    state = data.get("worldLoot", {}).get("mekanismelements", {})
    if not state.get("supported") or (data.get("runtime") and not state.get("hashed")):
        return [], {"skip": "海水泵实现版本未核对"}
    dims, expand, _ = biome_index(data)
    try:
        oceans = expand("#minecraft:is_ocean")
    except ValueError:
        oceans = set()
    habitats = sorted(b for b in oceans if DIM in dims[b])
    if DIM not in dimensions or not habitats:
        return [], {"skip": "未确认主世界海洋群系"}
    reason = "海洋群系，泵正下方需原版水源，需持续供电，未实测运行"
    if not state.get("hashed"):
        reason += "，离线快照仅匹配文件名"
    evidence = {FLUID: {"feature": PUMP, "dimension": DIM, "biome": habitats[0],
                        "status": "CONDITIONAL", "reason": reason}}
    inputs = [{"alts": [x], "raw": [x]} for x in ("@dim/" + DIM, "fluid:minecraft:water", PUMP)]
    inputs[-1]["machine"] = True
    # Use the exploration phase until placement and power can be verified.
    return [{"id": "@salvage/" + DIM + "/" + PUMP, "type": "recipe_graph:salvage",
             "machineState": "machine", "ok": True, "inputs": inputs,
             "outputs": [FLUID], "fluidOutputs": {FLUID: 200},
             "mining": {"dimension": DIM, "block": PUMP, "sources": {PUMP: ", ".join(habitats)},
                        "conditions": [reason]}}], {"evidence": evidence}
