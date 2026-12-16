def wood_variants(recipes, mods):
    """Supplementaries 4.1.4 + Moonlight 3.8.3, before KubeJS removal and overrides."""
    jar = mods.get("supplementaries", {}).get("jar", "")
    if not jar.endswith("supplementaries-1.21.1-4.1.4-neoforge.jar") or not mods.get("moonlight", {}).get(
            "jar", "").endswith("moonlight-1.21.1-3.8.3-neoforge.jar"):
        return {}
    items = {result["id"] for row in recipes.values()
             if isinstance(result := row["json"].get("result"), dict) and isinstance(result.get("id"), str)}
    # Wormwood uses a boat item but Moonlight registers its cannon variant as a raft.
    woods = {item[:-5] for item in items if item.endswith("_sign") and item[:-5] + "_planks" in items}
    if "dungeonsdelight:wormwood_boat" in items:
        woods.add("dungeonsdelight:wormwood")
    extra = {}
    for family, part in (("way_sign", "sign"), ("cannon_boat", "boat")):
        source = "supplementaries:" + family + "_oak"
        template = recipes.get(source)
        if not template or template["type"] != "minecraft:crafting_shapeless":
            continue
        raw = template["json"]
        for wood in sorted(woods):
            component = "raft" if wood == "minecraft:bamboo" and part == "boat" else part
            if wood == "minecraft:oak" or wood + "_" + component not in items:
                continue
            ns, _, name = wood.partition(":")
            raft = part == "boat" and wood in ("minecraft:bamboo", "dungeonsdelight:wormwood")
            path = ("cannon_raft" if raft else family) + "_" + name
            rid = "supplementaries:" + path
            if wood == "minecraft:dark_oak":
                rid += "/minecraft/dark_oak"
            if not name or (rid in recipes and rid != "supplementaries:cannon_raft_bamboo"):
                continue
            # Recipe IDs omit the namespace of the wood. Later namespaces win collisions.
            result = "supplementaries:" + ("" if ns == "minecraft" else ns + "/") + path
            ingredients = [{"type": "moonlight:block_type_swap", "block_type": "minecraft:wood_type",
                            "from": "minecraft:oak", "to": wood, "ingredient": ingredient}
                           for ingredient in raw["ingredients"]]
            extra[rid] = {"type": template["type"], "layer": "generated", "jar": jar, "derivedFrom": source,
                          "json": {**raw, "ingredients": ingredients, "result": {**raw["result"], "id": result}}}
    return extra



before_scripts = wood_variants
