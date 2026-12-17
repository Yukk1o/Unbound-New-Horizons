"""Bind ordinary structure containers to a placed template, positive roll and travel gate."""
from collections import defaultdict
import gzip
import json
import re

from recipe_graph.extensions import for_type
from recipe_graph.graph.structures import read_nbt
from recipe_graph.sources.structure_loot import CACHE, PIECES, drops

ORDINARY = {"minecraft:chest", "minecraft:barrel", "minecraft:trapped_chest"}
SHIPWRECK = re.compile(r"minecraft:shipwreck/(?:with_mast|(?:rightsideup|sideways|upsidedown)_"
                       r"(?:full|fronthalf|backhalf))(?:_degraded)?$")


def read_boxes(raw, key=""):
    contents = gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw
    if b"LootTable" not in contents and not SHIPWRECK.fullmatch(key):
        return []
    return template_boxes(read_nbt(contents), key)


def template_boxes(root, key):
    palettes = root.get("palettes", [root.get("palette", [])])
    def valid_state(idx, name):
        return (palettes and type(idx) is int and idx >= 0
                and all(idx < len(p) and p[idx].get("Name") == name for p in palettes))

    rows = []
    markers = {}
    if SHIPWRECK.fullmatch(key):
        # Shipwreck pieces assign loot at the DATA marker, to the chest one block below.
        for entry in root.get("blocks", []):
            tag = entry.get("nbt", {})
            if (tag.get("id") == "minecraft:structure_block" and tag.get("mode") == "DATA"
                    and valid_state(entry.get("state"), tag["id"])
                    and tag.get("metadata") in ("map_chest", "treasure_chest", "supply_chest")):
                x, y, z = entry["pos"]
                markers[x, y - 1, z] = tag["metadata"]
    for entry in root.get("blocks", []):
        tag = entry.get("nbt", {})
        table = tag.get("LootTable")
        marker = markers.get(tuple(entry.get("pos", [])))
        if marker and tag.get("id") == "minecraft:chest" and not table and not tag.get("Items"):
            table = "minecraft:chests/shipwreck_" + marker.removesuffix("_chest")
        else:
            marker = None
        if not isinstance(table, str) or not table:
            continue
        block, idx = tag.get("id"), entry.get("state")
        row = dict(block=block, table=table)
        if marker:
            row["marker"] = marker
        if (set(tag) - ({"id", "Items"} if marker else {"id", "LootTable"})
                or not valid_state(idx, block)):
            row["restricted"] = True
        rows.append(row)
    return rows


def active_sets(data):
    result = defaultdict(list)
    for key, group in sorted(data.get("worldgen/structure_set", {}).items()):
        placement = group.get("placement", {})
        typ = placement.get("type", "")
        provider = for_type(typ)
        frequency = placement.get("frequency", 1)
        if (group.get("neoforge:conditions") or type(frequency) not in (int, float) or not 0 < frequency <= 1
                or not (typ in ("minecraft:random_spread", "minecraft:concentric_rings") or
                        hasattr(provider, "supported_placement") and provider.supported_placement(data, placement))):
            continue
        for entry in group.get("structures", []):
            if (type(entry.get("weight", 1)) is int and entry.get("weight", 1) > 0
                    and not entry.get("neoforge:conditions")):
                result[entry["structure"]].append(key)
    return result


def direct_templates(data, obj, block=None):
    """A referenced template, disconnected pool or unverified processor alone is insufficient."""
    kind = obj.get("type", "")
    provider = for_type(kind)
    if kind != "minecraft:jigsaw" and not (hasattr(provider, "uses_start_pool")
                                           and provider.uses_start_pool(data, kind)):
        return set()
    pool = data.get("worldgen/template_pool", {}).get(obj.get("start_pool"), {})
    if obj.get("neoforge:conditions") or pool.get("neoforge:conditions"):
        return set()
    names = set()
    for row in pool.get("elements", []):
        element = row.get("element", {})
        if (type(row.get("weight")) is int and row["weight"] > 0 and not row.get("neoforge:conditions")
                and not element.get("neoforge:conditions")
                and element.get("element_type") in ("minecraft:single_pool_element", "minecraft:legacy_single_pool_element")
                and (element.get("processors") in (None, "minecraft:empty", []) or
                     hasattr(provider, "keeps_container") and provider.keeps_container(data, kind, element, block))
                and isinstance(element.get("location"), str)):
            names.add(element["location"])
    return names


def check_binding(data, server, row, sets, direct):
    if not sets or (row["template"] not in direct and not row.get("piece")):
        return "未确认活动结构集、起始模板池或模板处理器"
    if row["block"] not in ORDINARY or row.get("restricted"):
        return "容器有额外条件或需要专用交互"
    if not data.get("runtime"):
        return
    scan = server.get("structureScan", {})
    bind = scan.get("bindings", {}).get(row["structure"], {})
    loot = server.get("loot", {})
    if (not data.get("boundProbe") or scan.get("error") or scan.get("worldError") or not scan.get("checked")
            or scan.get("failed") or not loot.get("checked") or loot.get("error") or loot.get("failed")):
        return "缺少同次服务端结构与维度注册表核验"
    if not set(sets).intersection(bind.get("sets", [])) or row["dimension"] not in bind.get("dimensions", []):
        return "服务端未确认结构集与维度群系交集"
    if row.get("piece"):
        return  # vanilla pieces place these chests in code, without an NBT template
    sample = {k: row[k] for k in ("block", "table", "marker") if k in row}
    if sample not in scan.get("containers", {}).get(row["template"], []):
        return "服务端模板未确认相同的可开启容器"


def resolve(data, bindings, dimensions, targets):
    """Only verified branches create edges. Keep incomplete leads visible for review."""
    if not targets or not bindings:
        return [], {}
    world = data.get("worldLoot", {})
    server = data.get("interactions", {}).get("server", {})
    vanilla = json.loads(gzip.decompress(CACHE.read_bytes()))
    tables = {**vanilla["tables"], **world.get("chestTables", {})}
    templates = {**vanilla.get("chestTemplates", {}), **world.get("chestTemplates", {})}
    for invalid in world.get("invalidTemplates", {}):
        templates.pop(invalid, None)
    live = server.get("loot", {}).get("containerTables", {})
    active = active_sets(data)
    scanned = set(server.get("targets", [])) & set(server.get("structureScan", {}).get("targets", []))
    by_item, recipes = defaultdict(list), {}
    cache = {}
    for (dim, key), (used, _) in sorted(bindings.items()):
        obj = data["worldgen/structure"][key]
        starts = direct_templates(data, obj)
        kind = obj.get("type")
        provider = for_type(kind)
        boxes = {t: templates[t] for t in used.intersection(templates)}
        if not obj.get("neoforge:conditions"):
            if kind == "minecraft:shipwreck" and obj.get("is_beached") is False:
                starts.update(t for t in boxes if SHIPWRECK.fullmatch(t))
            elif kind in PIECES and kind != "minecraft:shipwreck" and key == kind:
                boxes[kind] = [dict(block="minecraft:chest", table=f"minecraft:chests/{table}", piece=True)
                               for table in PIECES[kind]]
        rule = dimensions.get(dim, {})
        for template in sorted(boxes):
            for box in boxes[template]:
                root = box["table"]
                if root.startswith("minecraft:chests/trial_chambers/reward"):
                    continue  # vaults require keys and a separate player interaction
                if root not in cache:
                    static = set(drops(tables, root, tags=data.get("itemTags")))
                    observed = set(drops(live, root, tags=data.get("itemTags"))) if data.get("runtime") else set()
                    cache[root] = (sorted(x for x in static | observed if x[0] in targets), observed)
                matches, observed = cache[root]
                for item, chain in matches:
                    evidence = dict(box, structure=key, template=template, dimension=dim,
                                    requires=rule.get("requires", []), chain=list(chain), sets=active.get(key, []))
                    for field in ("progress", "note", "requiresAny"):
                        if rule.get(field):
                            evidence[field] = rule[field]
                    direct = starts
                    if template not in starts and hasattr(provider, "keeps_container"):
                        direct = direct_templates(data, obj, box["block"])
                    if hasattr(provider, "placement_note"):
                        evidence["placementNote"] = provider.placement_note()
                    reason = check_binding(data, server, evidence, evidence["sets"], direct)
                    if not reason and data.get("runtime") and (item not in scanned or (item, chain) not in observed):
                        reason = "服务端未核实该物品的正权重战利品分支"
                    if not reason and not (rule.get("start") or rule.get("requires") or rule.get("requiresAny")):
                        reason = "尚未建模该维度的进入条件"
                    if reason:
                        evidence["pending"] = reason
                    else:
                        rid = f"@salvage/{dim}/container/{key}/{'/'.join(chain)}/{item}"
                        evidence["recipe"] = rid
                        token = "@dim/" + dim
                        # Evidence provenance is separate from the in-game prerequisites.
                        evidence["verified"] = bool(data.get("runtime"))
                        recipes.setdefault(rid, dict(
                            id=rid, type="recipe_graph:salvage", machineState="hand", ok=True,
                            inputs=[dict(raw=[token], alts=[token])], outputs=[item],
                            mining=dict(dimension=dim, block=box["block"],
                                        sources={key: template, "战利品表": " → ".join(chain)},
                                        conditions=["探索遗迹容器 · 概率产出",
                                                    evidence.get("placementNote", "未实测区块生成")])))
                    if evidence not in by_item[item]:
                        by_item[item].append(evidence)
    return list(recipes.values()), dict(by_item)
