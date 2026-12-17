def world_rules(state, l0, config):
    # BOPSurfaceRuleData uses black sand on volcanic plains even though
    # the standalone black sand disk is not placed in any biome.
    if l0["mods"].get("biomesoplenty", {}).get("jar", "").endswith("BiomesOPlenty-neoforge-1.21.1-21.1.0.14.jar"):
        state["surfaces"] = {"biomesoplenty:volcanic_plains": ["biomesoplenty:black_sand"]}
