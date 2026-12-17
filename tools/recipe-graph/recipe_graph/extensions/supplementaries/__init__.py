from recipe_graph.extensions import inspect_jar_digest as inspect_jar

SHA = "04bf0c80070fdcafd4dfc2f8a259d32ec7abc7c31b7667e00d01d67e77d5c7f0"
PROCESSOR = "supplementaries:remove_disabled_blocks"


def ingest(l0, stats, jar, name, raw, parse):
    l0.setdefault("worldLoot", {})["galleonProcessor"] = parse(raw.decode("utf-8-sig"))


def world_rules(state, l0, config):
    state["supplementaries"] = {"supported": l0["mods"]["supplementaries"].get("sha256") == SHA}


def supported_placement(data, placement):
    return (data.get("worldLoot", {}).get("supplementaries", {}).get("supported")
            and placement["type"] == "supplementaries:random_spread_with_exclusion"
            and placement.get("spacing", 0) > placement.get("separation", 0) >= 0)


def uses_start_pool(data, kind):
    # GalleonStructure.findGenerationPoint calls JigsawPlacement.addPieces.
    return kind == "supplementaries:galleon" and data.get("worldLoot", {}).get("supplementaries", {}).get("supported")


def keeps_container(data, kind, element, block):
    # In 4.1.4 RemoveDisabledBlocksProcessor replaces a disabled safe with a
    # chest. An ordinary vanilla chest is never one of its replacement inputs.
    processor = data.get("worldgen/processor_list", {}).get(PROCESSOR, data.get("worldLoot", {}).get("galleonProcessor"))
    return (uses_start_pool(data, kind) and block == "minecraft:chest" and element.get("processors") == PROCESSOR
            and processor == {"processors": [{"processor_type": PROCESSOR}]})


def placement_note():
    return "需满足海平面、大洋气候及村庄和海底神殿的排除范围，未实测生成位置"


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


# Defaults omitted by the respective MapCodecs when encoding.
DEFAULTS = {
    'supplementaries:weathered_map': {'set_antique': False},
    'supplementaries:add_charges': {'charges_per_item': 1},
    'supplementaries:soap_clearing': {'dyed_items_amount': 1},
    'supplementaries:confetti_dye': {'max_colors': 4},
}


def codec(kind, body):
    for field, value in DEFAULTS.get(kind, {}).items():
        body.setdefault(field, value)
    if kind == 'supplementaries:confetti_dye' and body.get('max_dyes') == body['max_colors'] == 4:
        del body['max_dyes']
