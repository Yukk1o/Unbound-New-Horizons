"""LayeredBiomeSource.collectPossibleBiomes in the Abyssia 1.0.0 default preset."""
from recipe_graph.extensions import inspect_jar_digest as inspect_jar

SHA = "d28d339e2b0d0c1956aea8280f843a069af32f405f15dd9347d66462a1ce67a7"


def world_rules(state, l0, config):
    state["abyssia"] = {"supported": l0["mods"]["abyssia"].get("sha256") == SHA}


def base_biomes(data):
    from recipe_graph.sources.spawns import biome_index
    world = data.get("worldLoot", {})
    if not world.get("abyssia", {}).get("supported"):
        return {}
    dim = "minecraft:overworld"
    source = world.get("biomeSources", {}).get(dim, {})
    if (dim in data.get("dimension", {}) or source.get("type") != "abyssia:layered"
            or source.get("upper") != {"type": "minecraft:multi_noise", "preset": dim}
            or source.get("lower", {}).get("type") != "minecraft:multi_noise"
            or not isinstance(source.get("fissure_biome"), str)):
        return {}
    entries = source["lower"].get("biomes")
    if (not isinstance(entries, list) or not entries or
            not all(isinstance(e, dict) and isinstance(e.get("biome"), str) for e in entries)):
        return {}
    _, expand, _ = biome_index(data)
    try:
        # The upper vanilla preset is nested inside LayeredBiomeSource, not a
        # top-level TerraBlender noise source. The lower layer and fissure are explicit.
        upper = {x for x in expand("#minecraft:is_overworld") if x.startswith("minecraft:")}
    except (ValueError, KeyError):
        return {}
    if not upper:
        return {}
    return {dim: sorted(upper | {e["biome"] for e in entries} | {source["fissure_biome"]})}
