"""LTX Industries vegetation. Match audited pack data after KubeJS overrides."""
import json

from recipe_graph.checks.balance_shapes import shapeless
from recipe_graph.extensions import inspect_jar_digest
from recipe_graph.paths import DATA_DIR
from recipe_graph.sources.mining import feature_biomes

CACHE = DATA_DIR / "ltxi.json"
JAR = "ltxi-1.21.1-0.30.1.jar"
SHA = "6fa08372d6b19ac0e4af560a2a11eecd0bacb101d85cbdacbc10cb4e16877bd1"


# The UBNH server adapter moves one renderer mixin to the client list.
# Hash all entries after the known edit, independent of ZIP metadata/compression.
SERVER_CONTENT = "2b5de82740c893489e95f4849ea7b0a4a35d9f5132cdd958278d9e4fa7626c4a"


def inspect_jar(archive, mod):
    import hashlib
    inspect_jar_digest(archive, mod)
    if mod["sha256"] != SHA:
        content = hashlib.sha256()
        for entry in sorted(archive.infolist(), key=lambda e: e.filename):
            content.update(entry.filename.encode() + bytes(1) + hashlib.sha256(archive.read(entry)).digest())
        mod["contentSha256"] = content.hexdigest()


def world_data(l0, kubejs, config):
    mod = l0["mods"]["ltxi"]
    return {"supported": mod.get("jar") == JAR and (
        mod.get("sha256", SHA) == SHA or mod.get("contentSha256") == SERVER_CONTENT)}


def world_recipes(data, records, tags, dimensions):
    if not CACHE.is_file() or not data.get("worldLoot", {}).get("ltxi", {}).get("supported"):
        return [], {"skip": "LTXI 版本或植物证据未核对"}
    audited = json.loads(CACHE.read_text("utf8"))
    unknown = {}
    placements, dims = feature_biomes(data, unknown)
    probe = data.get("interactions", {}).get("server", {}).get("ltxi", {})
    live = data.get("runtime", False)
    rows, evidence = [], {}
    for ref in audited["witnesses"]:
        feature, biome, dim = ref["feature"], ref["biome"], ref["dimension"]
        block, item = ref["block"], ref["item"]
        configured = audited["worldgen/placed_feature"][feature]["feature"]
        stages = (("worldgen/placed_feature", feature), ("worldgen/configured_feature", configured),
                  ("loot_table/blocks", block))
        check = evidence[item] = {"feature": feature, "biome": biome, "dimension": dim,
                                  "status": "UNSUPPORTED"}
        if any(data.get(group, {}).get(key) != audited[group][key] for group, key in stages):
            check["reason"] = "放置、方块状态或掉落定义发生变化"
            continue
        if (dim not in dimensions or dim not in dims.get(biome, ()) or biome not in placements.get(feature, ())
                or biome not in data.get("worldgen/biome", {}) or any(
                    rid in unknown and feature in (rule.get("features") or [])
                    for rid, rule in data.get("neoforge/biome_modifier", {}).items())):
            check["reason"] = "无法确认有效群系或维度"
            continue
        if live:
            if not probe or probe.get("errors"):
                check["reason"] = "服务端植物探针缺失或失败"
                continue
            if (biome not in probe.get("biomes", {}).get(feature, [])
                    or any(probe.get("drops", {}).get(state) != drops for state, drops in ref["states"].items())):
                check["reason"] = "服务端群系或方块掉落与静态证据不一致"
                continue
            check["status"] = "VERIFIED"
            check["reason"] = "本次服务端群系注册与指定状态掉落实测，未验证实际区块生成"
        else:
            check["status"] = "CONDITIONAL"
            check["reason"] = "静态生成与掉落定义匹配，未实测区块"
        gate = ["@dim/" + dim]
        rows.append({"id": f"@salvage/{dim}/plant/{feature}/{item}", "type": "recipe_graph:salvage",
                     "machineState": "hand", "ok": True, "inputs": [{"raw": gate, "alts": gate}],
                     "outputs": [item], "mining": {"dimension": dim, "block": block,
                     "sources": {feature: biome}, "conditions": [*ref["conditions"], check["reason"]]}})
    return rows, {"evidence": evidence}


def normalize(row, record, raw, tool_parts, options, parse_slot):
    if not isinstance(raw, dict):
        return
    for slot in row["inputs"]:
        predicate = slot.get("itemPredicate")
        if isinstance(predicate, dict) and predicate.get("consume_chance") == 0:
            slot["itemPredicate"] = {k: v for k, v in predicate.items() if k != "consume_chance"}
            slot["tool"] = True


def balance(typ, raw, add):
    if typ not in ("ltxi:grinding", "ltxi:fabricating"):
        return False
    shapeless(raw, add)
    return True
