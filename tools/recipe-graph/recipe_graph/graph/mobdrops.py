#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生物掉落物依赖表（并处理矿辞/标签）

读取：
  out/<exportFile>    配方集（静态采集产物，或服务端导出）
  out/mob_drops.json       生物→掉落物表（collect.py 生成；优先使用显式路径，其次内嵌表，最后同目录表）
  config.json              targets / sources / ignoreMobDrops

判定口径：
  · 配方 = 超边：每个输入槽至少一个候选可达 → 全部产出可达；槽内是标签（矿辞）时按标签成员做 OR 展开
    （标签表 = L0 jar + L1 kubejs/data + ServerEvents.tags 增删后的最终结果）
  · 宽松可达：无配方来源（无任何配方产出）视为根；严格可达：只有 config.sources 里的显式来源算根
  · 目标链路上的「根」= 分阶段传播时记录的可行路径上的外部来源
  · 这些根里凡是出现在 mob_drops.items 中的，就是「依赖生物掉落物」；
    在 config.ignoreMobDrops 里登记过的 (生物, 掉落物) 对不算（列到「已忽略」）

输出：
  out/mob_drops_report.md / out/mob_drops_report.json
  --strict 时，只要还有未忽略的生物掉落物依赖就以退出码 2 结束（供 CI 卡口）
"""
from recipe_graph.adapters import ACTIVE
from recipe_graph.paths import EXPORT_FILE, OUT_DIR, rule_path
import argparse
from recipe_graph.graph import input_gaps
from recipe_graph.graph.quantities import effective
from recipe_graph.graph.ingredients import EmptyPredicate, ITEM_SETS, item_choices
from recipe_graph.extensions.kubejs import crafting_type, dynamic
from recipe_graph import extensions
from recipe_graph.sources.source_rules import classify
from recipe_graph.graph.structures import attach
from recipe_graph.graph.machines import attach_machines, check_access
import json
import re
import sys
import time
from collections import Counter, defaultdict, deque
from pathlib import Path

DEFAULT_OUT = OUT_DIR
DEFAULT_INPUT = DEFAULT_OUT / EXPORT_FILE
DEFAULT_CONFIG = rule_path("graph")

# ----------------------------------------------------------------------
# 配方归一化（JSON 形状 → 统一模型）
# ----------------------------------------------------------------------

IGNORE_KEY_PARTS = ("chance", "energy", "duration", "time", "tick", "experience", "priority", "temperature", "parallel", "pool")
EXACT_IN = {"key", "mold", "catalyst", "base", "addition", "template", "additive", "additives", "tool", "cast", "fluid", "pattern_item",
            "material", "resource", "resources", "fluidresource"}
EXACT_OUT = {"stripped", "secondaries", "secondary", "slag", "creosote"}
RES_STR_KEYS = {"item", "id", "tag", "fluid", "fluid_tag", "chemical", "gas", "infuse_type", "slurry", "pigment", "items"}
TAG_STR_KEYS = {"tag", "fluid_tag"}
NEOFORGE_ING = {"neoforge:components", *ITEM_SETS}


def _squash(k):
    return re.sub(r"[^a-z]", "", str(k).lower())


def key_class(k):
    s = _squash(k)
    if not s or s in ("type", "category", "group"):
        return None
    for part in IGNORE_KEY_PARTS:
        if part in s:
            return None
    if "output" in s or "result" in s:
        return "out"
    if "input" in s or "ingredient" in s:
        return "in"
    if s in EXACT_IN:
        return "in"
    if s in EXACT_OUT:
        return "out"
    return None


def hint_from_key(k):
    s = _squash(k)
    if "fluid" in s:
        return "fluid"
    if any(x in s for x in ("chemical", "gas", "infus", "slurry", "pigment")):
        return "chem"
    if "item" in s:
        return "item"
    return None


def make_tag(tag, hint):
    kind = hint if hint in ("fluid", "chem", "block") else "item"
    return f"#{kind}:{str(tag).lstrip('#')}"


def resource(value, kind):
    if kind in ("chemical", "chem"):
        return "chem:" + value
    return "fluid:" + value if kind == "fluid" else value


def _kind_of_id(d, hint):
    if hint in ("fluid", "chem", "item"):
        return hint
    if "amount" in d and "count" not in d:
        return "fluid"
    return "item"


def parse_slot(el, hint=None, is_out=False):
    """把单个槽位/产出元素解析成候选资源 id 列表（标签写成 #kind:tag）。不是资源则返回 None。"""
    if el is None:
        return None
    if isinstance(el, str):
        return [make_tag(el[1:], hint) if el.startswith("#") else resource(el, hint)]
    if isinstance(el, (int, float, bool)):
        return None
    if isinstance(el, list):
        alts = []
        for x in el:
            r = parse_slot(x, hint, is_out)
            if r:
                alts.extend(r)
        return alts or None
    if not isinstance(el, dict):
        return None
    d = el
    if "content" in d:
        c = d["content"]
        if isinstance(c, (int, float)):
            return None  # MBD2 能量 content
        return parse_slot(c, hint, is_out)
    if d.get("type") == "moonlight:block_type_swap":
        from recipe_graph.extensions.moonlight import wood_ingredient
        return parse_slot(wood_ingredient(d), hint, is_out)
    if "ingredient" in d:
        return parse_slot(d["ingredient"], hint, is_out)
    if "stack" in d:
        return parse_slot(d["stack"], hint, is_out)
    t = d.get("type")
    if t == "modernfoundry:block_tag" and isinstance(d.get("tag"), str):
        return [make_tag(d["tag"], "block")]
    if isinstance(t, str):
        tl = t.lower()
        if "energy" in tl:
            return None
        if t == "immersiveengineering:fluid_stack":
            hint = "fluid"
        if t == "neoforge:components":
            return parse_slot(d.get("items", d.get("item")), "item", is_out)
        if t == "neoforge:compound":
            return parse_slot(d.get("children", []), hint, is_out)
        if t == "neoforge:difference":
            return parse_slot(d.get("base"), hint, is_out)
        if t == "neoforge:intersection":
            return parse_slot(d.get("base", d.get("children")), hint, is_out)
    if "fe_per_tick" in d:
        return None
    if isinstance(d.get("tag"), str):
        # 没有 hint 时：带 amount 无 count 的多半是流体/化学品标签（如 modernfoundry 的 {"type":"neoforge:tag","amount":180,"tag":"c:molten_iron"}）
        if hint is None and "amount" in d and "count" not in d:
            return [make_tag(d["tag"], "fluid")]
        return [make_tag(d["tag"], hint or "item")]
    if isinstance(d.get("fluid_tag"), str):
        return [make_tag(d["fluid_tag"], "fluid")]
    for k in ("chemical", "gas", "infuse_type", "pigment", "slurry"):
        if isinstance(d.get(k), str):
            return [resource(d[k], "chem")]
    if isinstance(d.get("fluid"), (str, dict)):
        return parse_slot(d["fluid"], "fluid", is_out)
    if isinstance(d.get("item"), (str, dict)):
        return parse_slot(d["item"], "item", is_out)
    if isinstance(d.get("items"), (str, list)):
        return parse_slot(d["items"], "item", is_out)
    if isinstance(d.get("basePredicate"), dict):
        return parse_slot(d["basePredicate"], hint, is_out)
    if isinstance(d.get("children"), list):
        return parse_slot(d["children"], hint, is_out)
    if isinstance(d.get("id"), str):
        return [resource(d["id"], _kind_of_id(d, hint))]
    return None


def is_resource_dict(d):
    if not isinstance(d, dict):
        return False
    for k in ("ingredient", "stack", "content"):
        if k in d:
            return True
    if isinstance(d.get("item"), (str, dict)) or isinstance(d.get("fluid"), (str, dict)):
        return True
    if isinstance(d.get("tag"), str) or isinstance(d.get("fluid_tag"), str) or isinstance(d.get("id"), str):
        return True
    for k in ("chemical", "gas", "infuse_type", "pigment", "slurry"):
        if isinstance(d.get(k), str):
            return True
    if isinstance(d.get("items"), (str, list)):
        return True
    if isinstance(d.get("basePredicate"), dict):
        return True
    if isinstance(d.get("children"), list) and ("type" in d or "basePredicate" in d):
        return True
    if d.get("type") in NEOFORGE_ING:
        return True
    return False


def _count_of(d):
    if not isinstance(d, dict):
        return None
    for k in ("count", "amount"):
        v = d.get(k)
        if isinstance(v, (int, float)):
            return int(v)
    return _count_of(d.get("content"))


def _dedupe(seq):
    seen, out = set(), []
    for x in seq:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out


def input_slot(value, alts, count, hint=None):
    slot = {"raw": _dedupe(alts or []), "alts": [], "count": count}
    non_items = ("#block:", "#fluid:", "#chem:", "fluid:", "chem:")
    if hint not in ("fluid", "chem", "block") and not any(x.startswith(non_items) for x in slot["raw"]):
        options = value if isinstance(value, list) else [value]
        if any(isinstance(obj, dict) and obj.get("type") in ITEM_SETS for obj in options):
            slot["itemPredicate"] = value
    return slot


def parse_slots(value, hint, is_out):
    """把容器值解析成槽位列表（列表=多个槽 AND；字典=能力表或单个资源）。"""
    slots = []
    if value is None or isinstance(value, (int, float, bool)):
        return slots
    if isinstance(value, str):
        alts = parse_slot(value, hint, is_out)
        if alts:
            slots.append({"raw": _dedupe(alts), "alts": [], "count": None})
        return slots
    if isinstance(value, list):
        for el in value:
            if isinstance(el, list):
                # ingredients 的内层数组是同一槽位的备选原料
                alts = parse_slot(el, hint, is_out) or []
                slots.append(input_slot(el, alts, None, hint))
            else:
                slots.extend(parse_slots(el, hint, is_out))
        return slots
    if isinstance(value, dict):
        if is_resource_dict(value):
            alts = parse_slot(value, hint, is_out)
            if alts or (not is_out and value.get("type") in ITEM_SETS):
                if is_out:
                    slot = {"raw": _dedupe(alts), "alts": [], "count": _count_of(value)}
                else:
                    slot = input_slot(value, alts, _count_of(value), hint)
                if hint == "fluid" or value.get("type") == "immersiveengineering:fluid_stack":
                    slot["unit"] = "mB"
                slots.append(slot)
            return slots
        for k, v in value.items():
            s = _squash(k)
            if any(part in s for part in ("energy", "chance", "time", "tick", "duration", "experience")):
                continue
            slots.extend(parse_slots(v, hint_from_key(k) or hint, is_out))
        return slots
    return slots


def _walk_requirements(reqs, slots, outs, chances):
    for req in reqs:
        if not isinstance(req, dict):
            continue
        rt = str(req.get("type", "")).lower()
        if "energy" in rt:
            continue
        is_out = str(req.get("io", "")).lower() == "output"
        hint = "fluid" if "fluid" in rt else ("chem" if "chemical" in rt else "item")
        sub = None
        for key in ("stack", "item", "fluid"):
            if key in req:
                sub = req[key]
                break
        if sub is None and isinstance(req.get("id"), str):
            alts = [resource(req["id"], hint)]
        else:
            alts = parse_slot(sub, hint, is_out)
        if not alts:
            if not is_out and isinstance(sub, dict) and sub.get("type") in ITEM_SETS:
                slots.append(input_slot(sub, [], _count_of(req) or _count_of(sub), hint))
            continue
        alts = _dedupe(alts)
        if is_out:
            outs.extend(alts)
            chance = req.get("chance", 1)
            if isinstance(chance, (int, float)) and 0 < chance <= 1:
                for alt in alts:
                    chances[alt] = max(chances.get(alt, 0), chance)
        else:
            slots.append(input_slot(sub, alts, _count_of(req) or _count_of(sub), hint))


def normalize_recipe(rid, type_, raw, enabled=None):
    type_ = crafting_type(type_)
    slots, outs, chances = [], [], {}
    if not isinstance(raw, dict):
        return [{"id": rid, "type": type_, "inputs": [], "outputs": [], "ok": False}]

    provider = extensions.recipe_codec(type_, raw, enabled)
    if hasattr(provider, "reshape"):
        raw = provider.reshape(type_, raw)
    if hasattr(provider, "variants"):
        variants = provider.variants(rid, type_, raw, parse_slot, _dedupe)
        if variants:
            return variants

    tool_fields = getattr(provider, "TOOL_FIELDS", {}).get(type_, ())
    alternative_fields = getattr(provider, "ALTERNATIVE_FIELDS", {}).get(type_, ())

    def walk(node, depth=0):
        if depth > 8 or not isinstance(node, dict):
            return
        for k, v in node.items():
            kl = _squash(k)
            if kl == "fluid" and type_ in ("immersiveengineering:fermenter", "immersiveengineering:squeezer"):
                outs.extend(parse_slot(v, "fluid", True) or [])
                continue
            if type_ in ("forestry:carpenter", "forestry:fabricator") and kl in ("box", "molten", "liquid"):
                slots.extend(parse_slots(v, "item" if kl == "box" else "fluid", False))
                continue
            if kl == "requirements" and isinstance(v, list):
                _walk_requirements(v, slots, outs, chances)
                continue
            if kl == "pattern" and (isinstance(v, str) or (isinstance(v, dict) and "key" not in v and "pattern" not in v)):
                # modernfoundry：pattern 是部件/模具物品（builder 里是 id，molding_table 里是 {type, item}）；
                # excessive_utilities 的 pattern={key,pattern} 是嵌套工作台形状，原版 shaped 的 pattern 是字符串数组——
                # 这两种都走下面的递归/忽略，不进这里
                alts = parse_slot(v, "item", False)
                if alts:
                    slots.append(input_slot(v, alts, None, "item"))
                continue
            if kl == "key" and isinstance(v, dict):
                pattern = node.get("pattern")
                symbols = []
                if isinstance(pattern, list):
                    seen = set()
                    for row in pattern:
                        if isinstance(row, str):
                            for ch in row:
                                if ch != " " and ch not in seen:
                                    seen.add(ch)
                                    symbols.append(ch)
                keys = symbols if symbols else list(v.keys())
                for ch in keys:
                    if ch in v:
                        alts = parse_slot(v[ch], "item")
                        if alts or (isinstance(v[ch], dict) and v[ch].get("type") in ITEM_SETS):
                            copies = sum(row.count(ch) for row in pattern if isinstance(row, str)) if symbols else 1
                            entry = v[ch]
                            if isinstance(entry, dict) and entry.get("type") == "immersiveengineering:fluid_stack":
                                copies *= _count_of(entry) or 1
                            slots.append(input_slot(entry, alts, copies, "item"))
                continue
            kc = key_class(k)
            hint = hint_from_key(k)
            # Mekanism also writes chemical stacks under unqualified input/output keys.
            if type_.startswith("mekanism:") and not hint and isinstance(v, dict) and "amount" in v:
                if type_ not in ("mekanism:evaporating", "mekanism:separating"):
                    hint = "chem"
            if kc == "out":
                for s in parse_slots(v, hint, True):
                    outs.extend(s["raw"])
            elif kc == "in" or kl in alternative_fields:
                start = len(slots)
                if (isinstance(v, list) and hint not in ("chem", "fluid")
                        and (kl == "ingredient" or kl in alternative_fields)):
                    # One ingredient can offer several alternatives. A recipe's ingredients array is AND.
                    slots.append(input_slot(v, parse_slot(v, "item"), None, "item"))
                else:
                    slots.extend(parse_slots(v, hint, False))
                if kl in tool_fields:
                    for slot in slots[start:]:
                        slot["tool"] = True
            else:
                if isinstance(v, dict):
                    walk(v, depth + 1)
                elif isinstance(v, list):
                    for el in v:
                        if isinstance(el, dict):
                            walk(el, depth + 1)

    walk(raw)
    if type_ == "enderio:vat_fermenting":
        for key in ("left_reagent", "right_reagent"):
            tag = raw.get(key)
            if isinstance(tag, str) and tag:
                slots.append({"raw": [make_tag(tag.lstrip("#"), "item")], "alts": [], "count": 1})
    if type_ in ACTIVE.electrolysis and isinstance(raw.get("items"), list):
        choices = parse_slot(raw["items"], "item")
        if choices:
            slots.append({"raw": _dedupe(choices), "alts": [], "count": 1})
        if isinstance(raw.get("chance"), (float, int)):
            chances.update({o: raw["chance"] for o in outs})
    out = {
        "id": rid,
        "type": type_,
        "inputs": slots,
        "outputs": _dedupe(outs),
        "ok": True,
    }
    if any(p < 1 for p in chances.values()):
        out["outputChances"] = {k: p for k, p in chances.items() if p < 1}
    if type_ in ("immersiveengineering:fermenter", "immersiveengineering:squeezer"):
        fluid = raw.get("fluid", {})
        if isinstance(fluid, dict) and fluid.get("id") and fluid.get("amount"):
            out["fluidOutputs"] = {"fluid:" + fluid["id"]: fluid["amount"]}
    if type_ == "immersiveengineering:coke_oven":
        amount = raw.get("creosote")
        if type(amount) is int and amount > 0:
            fluid = "fluid:immersiveengineering:creosote"
            out["outputs"] = _dedupe(outs + [fluid])
            out["fluidOutputs"] = {fluid: amount}
    if type_ == "cyber_ware_port:engineering":
        out["outputChances"] = {
            entry["stack"]["id"]: entry["chance"] for entry in raw.get("outputs", [])
            if isinstance(entry, dict) and isinstance(entry.get("stack"), dict)
            and isinstance(entry["stack"].get("id"), str) and isinstance(entry.get("chance"), (float, int))
        }
    if isinstance(raw.get("entity"), (str, dict)):
        out["entity"] = raw["entity"]  # modernfoundry entity_melting / severing 等：来源是实体（生物）
    return [out]


def load_tags(doc):
    """兼容 {item:{}, fluid:{}} 与运行时导出的扁平 {tag: [ids]}（视为 item 标签）。"""
    raw = doc.get("tags") or {}
    if isinstance(raw, dict) and (any(isinstance(raw.get(k), dict) for k in ("item", "fluid", "chemical", "block"))):
        return {
            "block": raw.get("block") or {},
            "item": raw.get("item") or {},
            "fluid": raw.get("fluid") or {},
            "chemical": raw.get("chemical") or {},
        }
    return {"item": raw if isinstance(raw, dict) else {}, "fluid": {}, "chemical": {}}


def resolve_tags(recipes, tags):
    unresolved = Counter()
    stats = Counter()

    def expand(alt):
        if not alt.startswith("#"):
            return [alt]
        kind, _, name = alt[1:].partition(":")
        table = tags.get({"chem": "chemical"}.get(kind, kind)) or {}
        members = table.get(name)
        if not members:
            unresolved[f"{kind}:{name}"] += 1
            return []
        stats["tag_refs"] += 1
        return [resource(m, kind) for m in members if isinstance(m, str)]

    for r in recipes:
        for slot in r["inputs"]:
            if slot["raw"] and all(a.startswith(("#fluid:", "fluid:")) for a in slot["raw"]):
                slot["unit"] = "mB"
            had_tag = any(a.startswith("#") for a in slot["raw"])
            alts = []
            counts = defaultdict(set)
            for a in slot["raw"]:
                members = expand(a)
                alts.extend(members)
                if "countByInput" in slot:
                    for x in members:
                        counts[x].add(slot["countByInput"].get(a))
            if "countByInput" in slot:
                slot["countByInput"] = {x: next(iter(v)) for x, v in counts.items() if len(v) == 1 and None not in v}
            if predicate := slot.pop("itemPredicate", None):
                try:
                    alts = item_choices(predicate, tags)
                except (KeyError, TypeError, ValueError) as exc:
                    alts = []
                    slot["unresolved"] = True
                    slot["predicate"] = predicate
                    slot["reason"] = ("missing_tag" if isinstance(exc, KeyError) else
                                      "empty_predicate" if isinstance(exc, EmptyPredicate) else "unsupported_predicate")
            slot["alts"] = _dedupe(alts)
            if had_tag:
                stats["input_slots_with_tag"] += 1
                if not slot["alts"]:
                    slot["unresolved"] = True
                    stats["input_slots_unresolved_tag"] += 1
        outs = []
        if any(o.startswith("#") for o in r["outputs"]):
            r["rawOutputs"] = r["outputs"]
        for o in r["outputs"]:
            if o.startswith("#"):
                stats["output_tags"] += 1
            outs.extend(expand(o))
        r["outputs"] = _dedupe(outs)
    return stats, unresolved


# ----------------------------------------------------------------------
# 图与可达性
# ----------------------------------------------------------------------

def normalize_all(records, tags, tool_parts=None, stats_by_material=None, enabled=None):
    if enabled is None:
        enabled = {key: extensions.module(key) for key in extensions.select(extensions.infer_codecs(records))}
    options = {k: mod.material_options(records, stats_by_material or {}, parse_slot)
               for k, mod in enabled.items() if hasattr(mod, "material_options")}
    variants, issues = [], []
    for record in records:
        rid = record.get("id", "?")
        raw = effective(record)
        kind = record.get("type", "unknown")
        for r in normalize_recipe(rid, kind, raw, enabled):
            r["source"] = rid
            if dynamic(record):
                r["blockedReason"] = "KubeJS 动态合成行为未核实 · " + ", ".join(map(str, record.get("craftActions") or ["unknown"]))
            if record.get("missingOutput") in r["outputs"]:
                r["blockedReason"] = "产物未在服务端注册 " + record["missingOutput"]
            namespace = kind.partition(":")[0]
            provider = enabled.get(namespace)
            if hasattr(provider, "normalize"):
                provider.normalize(r, record, raw, tool_parts, options.get(namespace), parse_slot)
            elif namespace in extensions.REGISTRY and not provider:
                r["blockedReason"] = "配方所属模组未加载"
            if not r["outputs"]:
                issues.append({"id": rid, "type": kind, "layer": record.get("layer"),
                               "reason": "NO_OUTPUT" if r["ok"] else "INVALID_JSON",
                               "keys": sorted(raw) if isinstance(raw, dict) else []})
            else:
                variants.append(r)
    stats, unresolved = resolve_tags(variants, tags)
    recipes = []
    for r in variants:
        if r["outputs"]:
            recipes.append(r)
        else:
            issues.append({"id": r["id"], "type": r["type"], "reason": "EMPTY_OUTPUT_TAG"})
    coverage = {
        "inputRecords": len(records),
        "recognizedRecords": len({r["source"] for r in recipes}),
        "normalizedVariants": len(recipes),
        "issuesByReason": dict(Counter(x["reason"] for x in issues)),
        "issuesByType": dict(Counter(x["type"] for x in issues).most_common()),
        "issues": issues,
        "unresolvedTags": dict(unresolved.most_common()),
        "unresolvedInputs": [
            {"id": r["id"], "type": r["type"], "slot": i, "alternatives": slot["raw"],
             "reason": slot.get("reason", "empty_or_missing_tag"),
             **({"predicate": slot["predicate"]} if "predicate" in slot else {})}
            for r in variants for i, slot in enumerate(r["inputs"], 1) if slot.get("unresolved")
        ],
        "zeroInput": [r["id"] for r in recipes if not r["inputs"] and "entity" not in r],
    }
    return recipes, stats, unresolved, coverage


def index_graph(recipes, *, aliases=None):
    producers, consumers = defaultdict(list), defaultdict(list)
    aliases = aliases or {}
    for r in sorted(recipes, key=lambda r: (aliases.get(r["id"], r["id"]), r["id"])):
        for o in r["outputs"]:
            producers[o].append(r)
        if r.get("blockedReason"):
            continue
        for i, slot in enumerate(r["inputs"]):
            for alt in slot["alts"]:
                consumers[alt].append((r, i))
    return producers, consumers


def drop_gates(sources, dimensions):
    # 任一来源可满足。没有生成证据的生物保留宽松模式的未知来源语义。
    return {item: sorted({"@dim/" + dim for mob in mobs for dim in dimensions[mob]})
            for item, mobs in sources.items() if mobs and all(dimensions.get(m) for m in mobs)}


def build_routes(recipes, consumers, explicit, ordinary, accepted, pending, gates=None):
    """每阶段传播到不动点。只记录首次可达的来源，前驱必定先于产物入图。"""
    routes = {}
    queue = deque()
    choices = {r["id"]: [None] * len(r["inputs"]) for r in recipes}
    remaining = {rid: len(slots) for rid, slots in choices.items()}

    def discover(res, recipe=None, inputs=()):
        if res not in routes:
            routes[res] = (phase, recipe, inputs)
            queue.append(res)

    # Exploration is a fallback. Never let a template replace a proven crafting chain.
    salvage = []
    waiting = defaultdict(list)
    for phase, seeds in enumerate((explicit, ordinary, accepted, pending)):
        if phase == 1:
            for item, rid, inputs in salvage:
                discover(item, rid, inputs)
        for res in sorted(seeds):
            required = gates.get(res) if gates and phase >= 2 else None
            if not required:
                discover(res)
            else:
                for dim in required:
                    if dim in routes:
                        discover(res, inputs=[dim])
                        break
                    waiting[dim].append(res)
        if phase == 0:
            for r in sorted(recipes, key=lambda r: r["id"]):
                if not r["inputs"] and not r.get("blockedReason"):
                    for o in r["outputs"]:
                        discover(o, r["id"])
        while queue:
            res = queue.popleft()
            for drop in waiting.pop(res, ()):
                discover(drop, inputs=[res])
            for r, i in consumers.get(res, ()):
                rid = r["id"]
                if choices[rid][i] is not None:
                    continue
                choices[rid][i] = res
                remaining[rid] -= 1
                if not remaining[rid]:
                    for o in r["outputs"]:
                        if phase == 0 and rid.startswith("@salvage/"):
                            salvage.append((o, rid, choices[rid]))
                        else:
                            discover(o, rid, choices[rid])
    return routes


def trial_routes(spec, recipes, routes, seeds, tags):
    """Test extra routes in isolation. Keep the original producer and all other slots."""
    if not spec:
        return {}
    targets = spec["targets"]
    changes = spec["alternatives"]
    result = {"alternatives": changes, "targets": targets}
    additions = []
    for i, change in enumerate(changes):
        item = change["output"]
        matches = [(r, j) for r in recipes if r["outputs"] == [item] and r["type"] == change["type"]
                   for j, slot in enumerate(r["inputs"]) if slot.get("raw") == [change["from"]]
                   and bool(slot.get("machine")) == change.get("machine", False)]
        if len(matches) != 1:
            return dict(result, skipped=f"{item} 匹配到 {len(matches)} 个槽位，请复核配置")
        original, j = matches[0]
        slots = list(original["inputs"])
        replacement = dict(slots[j], raw=[change["to"]])
        resolve_tags([{"inputs": [replacement], "outputs": []}], tags)
        if not replacement["alts"]:
            return dict(result, skipped=f"{item} 候选前置为空")
        slots[j] = replacement
        additions.append(dict(original, id=f"@trial/{i}/{original['id']}", inputs=slots))

    def evaluate(label, extra):
        rows = recipes + extra
        trial = build_routes(rows, index_graph(rows)[1], *seeds)
        return {"label": label, "added": len(trial.keys() - routes.keys()),
                "unlocked": [x for x in targets if x not in routes and x in trial],
                "missing": [x for x in targets if x not in trial]}

    cases = [evaluate("全部候选", additions)]
    if len(additions) > 1:
        cases.extend(evaluate("去掉 " + change["output"], additions[:i] + additions[i+1:])
                     for i, change in enumerate(changes))
    return dict(result, cases=cases)


def route_roots(target, routes):
    stack = [(target, None)]
    seen = set()
    roots = []
    while stack:
        res, via = stack.pop()
        phase, recipe, inputs = routes[res]
        if phase == 0:
            continue
        if recipe is None:
            roots.append({"res": res, "via": via})
            stack.extend((a, via) for a in inputs)
        elif res not in seen:
            seen.add(res)
            stack.extend((a, recipe) for a in inputs)
    return roots


def explain(target, reach, producers, max_depth=12, max_candidates=4, max_alt_expand=3, max_nodes=2500):
    """按「缺口最少的候选配方」展开成解释图（DAG：同一资源只展开一次；节点数设上限，防爆炸）。"""
    memo = {}
    visiting = set()
    created = [0]

    def rec(res, depth):
        if res in reach:
            return None
        prods = producers.get(res) or []
        if not prods:
            return {"res": res, "reason": "NO_RECIPE"}
        if res in visiting:
            return {"res": res, "reason": "CYCLE"}
        if res in memo:
            return memo[res]
        if depth >= max_depth:
            return {"res": res, "reason": "DEPTH_LIMIT"}
        if created[0] >= max_nodes:
            return {"res": res, "reason": "BUDGET"}
        created[0] += 1
        cands = []
        for r in prods:
            failing = [s for s in r["inputs"] if not s["alts"] or not any(a in reach for a in s["alts"])]
            if not failing:
                continue
            cands.append((len(failing), len(r["inputs"]), r["id"], r, failing))
        if not cands:
            return {"res": res, "reason": "NO_RECIPE"}
        cands.sort(key=lambda x: (x[0], x[1], x[2]))
        best = cands[0][0]
        chosen = [c for c in cands if c[0] == best][:max_candidates]
        node = {"res": res, "reason": None, "recipes": []}
        visiting.add(res)
        for _nf, _ni, _rid, r, failing in chosen:
            rnode = {"id": r["id"], "type": r["type"], "missing": []}
            for slot in failing:
                alts = slot["alts"]
                if not alts:
                    rnode["missing"].append({"alts": slot["raw"], "unresolved_tag": True, "children": []})
                    continue
                pick = sorted(alts, key=lambda a: (0 if producers.get(a) else 1, a))[:max_alt_expand]
                kids = []
                for a in pick:
                    child = rec(a, depth + 1)
                    if child:
                        kids.append(child)
                rnode["missing"].append({"alts": alts, "shown": pick, "children": kids})
            node["recipes"].append(rnode)
        visiting.discard(res)
        memo[res] = node
        return node

    return rec(target, 0)


def collect_leaves(node, via, out, seen=None, path=()):
    """收集解释图里的叶子（无配方 / 标签未解析），DAG 共享节点只走一次。"""
    if not node:
        return
    if seen is None:
        seen = set()
    key = (id(node), via)
    if key in seen:
        return
    seen.add(key)
    if not node.get("recipes"):
        leaf = {"path": path, "res": node.get("res"), "reason": node.get("reason"), "via": via[0] if via else None, "via_type": via[1] if via else None}
        out.append(leaf)
        return
    for r in node["recipes"]:
        for m in r["missing"]:
            if m.get("unresolved_tag"):
                for tag in m["alts"] or ["?"]:
                    out.append({"res": None, "reason": "TAG_UNRESOLVED", "tag": tag,
                                "path": path + (r["id"],), "via": r["id"], "via_type": r["type"]})
            for c in m["children"]:
                collect_leaves(c, (r["id"], r["type"]), out, seen, path + (r["id"],))


# ----------------------------------------------------------------------
# 生物掉落物 & 忽略规则
# ----------------------------------------------------------------------

def pat_match(value, pat):
    if pat is None or pat == "*":
        return True
    if isinstance(pat, list):
        return any(pat_match(value, p) for p in pat)
    pat = str(pat)
    if pat == "*":
        return True
    if "*" in pat:
        return re.fullmatch(re.escape(pat).replace(r"\*", ".*"), value) is not None
    return value == pat


def find_ignore_rule(rules, mob, item):
    for rule in rules or []:
        if isinstance(rule, str):
            rule = {"item": rule}
        if not isinstance(rule, dict):
            continue
        if pat_match(item, rule.get("item")) and pat_match(mob, rule.get("mob")):
            return rule
    return None


def parse_source_specs(specs, tags):
    out = set()
    for s in specs or []:
        s = str(s).strip()
        if not s:
            continue
        if s.startswith("#"):
            body = s[1:]
            kind = "item"
            if body.startswith("fluid:"):
                kind, body = "fluid", body[len("fluid:"):]
            elif body.startswith(("chem:", "chemical:")):
                kind, body = "chemical", body.split(":", 1)[1]
            elif body.startswith("item:"):
                body = body[len("item:"):]
            out.update(resource(x, kind) for x in tags.get(kind, {}).get(body, []))
            continue
        for prefix in ("item:", "fluid:", "chemical:", "chem:"):
            if s.startswith(prefix):
                s = resource(s[len(prefix):], prefix[:-1])
                break
        out.add(s)
    return out


# ----------------------------------------------------------------------
# 报告
# ----------------------------------------------------------------------

def main(argv=None):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        pass

    ap = argparse.ArgumentParser(description="生物掉落物依赖表")
    ap.add_argument("--input", default=str(DEFAULT_INPUT), help="配方集路径")
    ap.add_argument("--mob-drops", default=None, help="mob_drops.json 路径")
    ap.add_argument("--config", default=str(DEFAULT_CONFIG), help="config.json 路径")
    ap.add_argument("--out", default=str(DEFAULT_OUT), help="输出目录")
    ap.add_argument("--audit-config", type=Path, default=rule_path("audit"))
    ap.add_argument("--targets", help="覆盖 config.targets（逗号分隔）")
    ap.add_argument("--strict", action="store_true", help="存在未忽略的生物掉落物依赖时退出码 2")
    ap.add_argument("--fail-unreachable", action="store_true", help="存在宽松口径不可达目标时退出码 3")
    ap.add_argument("--github-summary", help="摘要追加写入该文件（GitHub Actions 的 $GITHUB_STEP_SUMMARY）")
    ap.add_argument("--scan-plan", type=Path, help="仅计算本次静态图的服务端扫描目标")
    args = ap.parse_args(argv)

    input_path = Path(args.input).resolve()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    if not input_path.exists():
        raise SystemExit(f"找不到配方输入：{input_path}（先跑 python ci.py run collect，或从服务端导出）")

    doc = json.loads(input_path.read_text(encoding="utf-8"))
    config = json.loads(Path(args.config).read_text(encoding="utf-8"))
    tags = load_tags(doc)
    recipes_raw = doc.get("recipes") or []
    if isinstance(recipes_raw, dict):
        recipes_raw = [dict({"id": k}, **v) for k, v in recipes_raw.items()]

    mob_path = Path(args.mob_drops).resolve() if args.mob_drops else input_path.with_name("mob_drops.json")
    if args.mob_drops and not mob_path.is_file():
        ap.error(f"找不到指定的掉落表：{mob_path}")
    if not args.mob_drops and isinstance(doc.get("mobDrops"), dict) and "items" in doc["mobDrops"]:
        mob_doc = doc["mobDrops"]
        mob_source = "embedded"
    elif mob_path.is_file():
        mob_doc = json.loads(mob_path.read_text(encoding="utf-8"))
        mob_source = str(mob_path)
    else:
        ap.error("缺少掉落表，请指定 --mob-drops 或使用含 mobDrops 的导出")

    mob_items = mob_doc.get("items")
    if not isinstance(mob_items, dict) or any(not isinstance(v, list) for v in mob_items.values()):
        ap.error("掉落表必须包含 items 对象，值为生物 ID 数组")

    targets = [t for t in (args.targets.split(",") if args.targets is not None else (config.get("targets") or [])) if t and t.strip()]
    targets = _dedupe([t.strip() for t in targets])
    if not targets:
        ap.error("至少需要一个目标")
    ignore_rules = config.get("ignoreMobDrops") or []
    explicit_sources = parse_source_specs((config.get("sources") or {}).get("items"), tags) | parse_source_specs((config.get("sources") or {}).get("tags"), tags)

    from recipe_graph.graph.health import upgrade_recipes
    enabled = extensions.load(input_path.parent, doc)
    upgrades, upgrade_trials = upgrade_recipes(doc, enabled)
    first_probes = _dedupe(config.get("startupProbes", []) +
                           [x for t in upgrade_trials for x in (t["inputs"][0], t["target"])])
    # ---- 归一化 + 标签展开 ----
    if "terrain" in config:
        from recipe_graph.sources import mining as world
        terrain_data = world.load()
        terrain_data["runtime"] = doc.get("meta", {}).get("source") == "runtime"
        digest = doc.get("meta", {}).get("probeSnapshot")
        terrain_data["boundProbe"] = bool(digest and digest == doc.get("interactions", {}).get("server", {}).get("codecSnapshot"))
        terrain_data["firstProbes"] = [*first_probes, *doc.get("removedOutputs", {})]
        terrain_data["interactions"] = doc.get("interactions", {})
        terrain_data["worldLoot"] = doc.get("worldLoot", {})
        for mod in enabled.values():
            if hasattr(mod, "base_biomes"):
                terrain_data.setdefault("baseBiomes", {}).update(mod.base_biomes(terrain_data))
        if terrain_data["runtime"] and terrain_data["boundProbe"]:
            scan = terrain_data["interactions"]["server"].get("structureScan", {})
            if not scan.get("worldError"):
                terrain_data.setdefault("baseBiomes", {}).update(
                    {dim: keys for dim, keys in scan.get("baseBiomes", {}).items() if keys})
        terrain_data["structureLoot"] = config.get("structureLoot", [])
        terrain_data["itemTags"] = tags.get("item", {})
        blocks = terrain_data.get("tags/block", {})
        for name in blocks:
            if name not in tags.setdefault("block", {}):
                tags["block"][name] = sorted(world.expand_block_tag(blocks, name))
    stats = {k: v for mod in enabled.values() if hasattr(mod, "material_stats")
             for k, v in mod.material_stats(input_path.parent).items()}
    recipes, tag_stats, unresolved_tags, coverage = normalize_all(
        recipes_raw, tags, doc.get("toolParts"), stats, enabled)
    if len({r["id"] for r in recipes}) != len(recipes):
        ap.error("归一化配方 ID 重复，请先合并同 ID 配方")

    # 生物加工配方（modernfoundry entity_melting / severing 等）：产出按「生物来源」计入掉落物表，不算零输入白给
    entity_sources = defaultdict(set)  # item -> {entity}
    for r in recipes:
        ent = r.get("entity")
        if ent is None:
            continue
        if isinstance(ent, str):
            ents = [ent]
        elif isinstance(ent, dict) and isinstance(ent.get("type"), str):
            ents = [ent["type"]]
        elif isinstance(ent, dict) and isinstance(ent.get("tag"), str):
            ents = ["#" + ent["tag"]]
        else:
            ents = []
        for o in r["outputs"]:
            for e in ents:
                entity_sources[o].add(e)
    loot_sources = mob_items
    if entity_sources:
        mob_items = dict(mob_items)
        for item, ents in entity_sources.items():
            cur = list(mob_items.get(item) or [])
            for e in sorted(ents):
                if e not in cur:
                    cur.append(e)
            mob_items[item] = cur
    graph_recipes = [r for r in recipes if r.get("entity") is None]

    manifest = input_path.with_name("mods.json")
    mods = json.loads(manifest.read_text("utf8")) if manifest.is_file() else None
    special, operations, origins = {}, {}, {}
    if config.get("specialSources"):
        from recipe_graph.sources import special_sources
        special = special_sources.attach(input_path.parent, doc, graph_recipes, recipes_raw, loot_sources, tags)
        for key, provider in enabled.items():
            if hasattr(provider, "machine_sources") and mods and key in mods:
                added, observations = provider.machine_sources(mods[key], doc, tags)
                graph_recipes.extend(added)
                operations[key] = observations
                for r in added:
                    origins[r["id"]] = {"jar": mods[key].get("jar"), "layer": "machine"}
        if mob_items is not loot_sources:
            for item, mobs in loot_sources.items():
                mob_items[item] = sorted(set(mob_items.get(item, [])) | set(mobs))
    builds = attach(graph_recipes, recipes_raw, enabled) if config.get("multiblocks") else {"structures": {}}
    java_source = None
    if config.get("solidifierSnapshot"):
        if not ACTIVE.solidifier:
            ap.error("当前适配器不支持固化机快照")
        extra, java_source = ACTIVE.solidifier(input_path.parent)
        graph_recipes.extend(extra)
    fire = enabled["enderio"].attach_fire(graph_recipes, recipes_raw, config.get("fireSurfaces", {})) if "enderio" in enabled else {}
    machines = attach_machines(graph_recipes, recipes_raw) if config.get("checkMachines") else {}
    from recipe_graph.sources.world_sources import washing_recipes
    washing = list(washing_recipes(doc.get("washing", [])))
    graph_recipes.extend(washing)
    from recipe_graph.graph.health import bucket_recipes, startup_report
    graph_recipes.extend(upgrades)
    graph_recipes.extend(bucket_recipes(config.get("bucketFluids", [])))
    mining = {}
    if "terrain" in config:
        cfg = json.loads(args.audit_config.read_text("utf8"))
        dimensions = cfg["progression"]["dimensions"]
        for mod in enabled.values():
            if hasattr(mod, "travel_rules"):
                for dim, rule in mod.travel_rules(terrain_data).items():
                    dimensions.setdefault(dim, rule)
        for mod in enabled.values():
            if hasattr(mod, "world_blocks"):
                terrain_data.setdefault("eventBlocks", []).extend(
                    mod.world_blocks(terrain_data, dimensions))
        bindings = {}
        locations = defaultdict(dict)
        extra, mining = world.build(terrain_data, dimensions, config["terrain"], bindings=bindings, locations=locations)
        mining["travelRules"] = dimensions
        mining["baseBiomes"] = terrain_data.get("baseBiomes", {})
        graph_recipes.extend(extra)
        for key, mod in enabled.items():
            if hasattr(mod, "world_recipes"):
                added, status = mod.world_recipes(terrain_data, recipes_raw, tags, dimensions)
                graph_recipes.extend(added)
                mining.setdefault("extensions", {})[key] = status
                mining["sources"].update({r["id"]: r["mining"] for r in added if "mining" in r})
        explicit_sources.update(mining["starts"])
    if len({r["id"] for r in graph_recipes}) != len(graph_recipes):
        ap.error("合成步骤与已有配方 ID 冲突")
    allowed_zero = set(config.get("allowZeroInputTypes", []))
    decisions = classify(graph_recipes, recipes_raw, allowed_zero, enabled)
    coverage["beforeWorldConditions"] = coverage["zeroInput"]
    coverage["zeroInput"] = sorted(decisions["recipes"])
    coverage["zeroInputDecisions"] = decisions
    coverage["materialTemplates"] = sorted(r["id"] for r in graph_recipes if r.get("materialTemplate"))
    producers, consumers = index_graph(graph_recipes)
    all_ids = set(producers) | set(consumers)
    all_ids.update(mob_items)
    all_ids.update(explicit_sources)
    no_recipe = {x for x in all_ids if x not in producers}

    zero_input = [r for r in graph_recipes if r["id"] in decisions["recipes"]]
    zero_input_types = Counter(r["type"] for r in zero_input)

    drops = {item for item, mobs in mob_items.items() if mobs}
    accepted = {item for item in drops if all(find_ignore_rule(ignore_rules, m, item) for m in mob_items[item])}
    excluded = parse_source_specs(config.get("excludeSources"), tags)
    ordinary = no_recipe - drops - excluded - set(machines.get("withoutRecipe", []))
    # A supplied test fixture (especially a removed machine) is not a natural resource.
    ordinary.difference_update(x for r in upgrades for slot in r["inputs"] for x in slot["alts"])
    # Flowing variants and unparsed chemicals are not independent natural sources.
    unknown_fluids = {x for x in ordinary - explicit_sources if x.startswith(("fluid:", "chem:"))}
    ordinary -= unknown_fluids
    ordinary = {x for x in ordinary if not x.startswith(("@dim/", "@ability/", "@surface/", "@blueprint/", "@material/"))}
    mob_dimensions = {}
    if mining:
        from recipe_graph.sources.spawns import load_spawns
        evidence = load_spawns(base_biomes=mining["baseBiomes"])["evidence"]
        if special:
            special_sources.inherit_dimensions(evidence, special["parents"])
        for mob in {m for mobs in mob_items.values() for m in mobs}:
            dims = set(evidence.get(mob, {}))
            for dim, rule in dimensions.items():
                if mob in rule.get("mobs", []):
                    dims.add(dim)
                if mob in rule.get("excludeMobs", []):
                    dims.discard(dim)
            if dims:
                mob_dimensions[mob] = sorted(dims)
        # 已删除配方的火箭不能从无配方的宽松根节点重新进入图。
        ordinary.difference_update(x for rule in dimensions.values() for x in rule.get("requires", []))
        ordinary.difference_update(x for rule in dimensions.values() for xs in rule.get("requiresAny", []) for x in xs)
        ordinary.difference_update(mining["skippedBlocks"])
        ordinary = {x for x in ordinary if not x.endswith(("_pickaxe", "_ore"))}
    # A deleted producer is evidence against assuming a free natural source.
    # Keep explicit starts, mob drops and all independent production paths.
    from recipe_graph.graph import assumptions
    removed = assumptions.removed_roots(doc, ordinary, explicit_sources)
    ordinary.difference_update(removed)
    first_probes = _dedupe(first_probes + sorted(removed))
    active = [r for r in graph_recipes if not r.get("blockedReason") and (r["inputs"] or r["type"] in allowed_zero)]
    seeds = (explicit_sources, ordinary, accepted, drops - accepted, drop_gates(mob_items, mob_dimensions))
    routes = build_routes(active, consumers, *seeds)
    from recipe_graph.graph import scan_plan
    plan = scan_plan.build({
        "recipes": {r["id"]: r for r in graph_recipes},
        "producers": {x: [r["id"] for r in rows] for x, rows in producers.items()},
        "routes": routes, "mobSources": mob_items,
        "solver": {"inactive": {r["id"] for r in graph_recipes} - {r["id"] for r in active}},
    }, first_probes + [x for x in producers if x.startswith("@dim/")])
    if args.scan_plan:
        args.scan_plan.write_text(json.dumps(plan, ensure_ascii=False, indent=1), "utf8")
        print(f"[scan] {plan['groups']} 组循环，自动选择 {len(plan['targets'])} 个物品")
        return
    server = doc.get("interactions", {}).get("server", {})
    snapshot = doc.get("meta", {}).get("probeSnapshot")
    scan_plan.supplement(plan, server, bool(snapshot and snapshot == server.get("codecSnapshot")))
    if mining:
        from recipe_graph.sources import containers
        # Keep the original scan set even when a verified chest breaks a cycle.
        # Only missing resources are candidates. Re-solve with the same travel
        # edges, roots and mob gates, never by adding the loot item as a seed.
        candidates = set(plan["targets"]) - routes.keys()
        terrain_data["firstProbes"] += sorted(candidates)
        mining["placements"] = world.placement_evidence(terrain_data, locations)
        extra, mining["containers"] = containers.resolve(terrain_data, bindings, dimensions, candidates)
        if extra:
            if {r["id"] for r in graph_recipes}.intersection(r["id"] for r in extra):
                ap.error("遗迹容器步骤与已有配方 ID 冲突")
            graph_recipes.extend(extra)
            mining["sources"].update({r["id"]: r["mining"] for r in extra})
            active.extend(extra)
            producers, consumers = index_graph(graph_recipes)
            routes = build_routes(active, consumers, *seeds)
    # Raw tables and template NBT evidence stay in interaction_probe.json.
    # Reports need only the matches above and sizes of the scanned indexes.
    for section, field in (("loot", "containerTables"), ("structureScan", "containers")):
        scan = server.get(section, {})
        if field in scan:
            scan[field + "Count"] = len(scan.pop(field))
    if machines:
        machines.update(check_access(graph_recipes, producers, routes))
    strict_reach = {res for res, (phase, _, _) in routes.items() if phase == 0}

    # ---- 逐目标分析 ----
    target_rows = []
    dep_pairs = defaultdict(lambda: {"targets": set(), "via": set(), "ignored_mobs": set()})  # item -> info
    ignored_rows = []
    unresolved_rows = []

    for t in targets:
        strict_ok = t in strict_reach
        lenient_ok = t in routes
        roots = route_roots(t, routes) if lenient_ok else []
        leaves = []
        if not lenient_ok:
            tree = explain(t, routes, producers, max_depth=config.get("diagnoseDepth", 12),
                           max_candidates=config.get("maxProducersPerNode", 12),
                           max_nodes=config.get("maxChainNodes", 2500))
            collect_leaves(tree, None, leaves)
        blockers = list({(lf.get("reason"), lf.get("res"), lf.get("tag"), lf.get("via")): lf
                         for lf in leaves}.values())
        for lf in blockers:
            if lf["reason"] == "TAG_UNRESOLVED":
                unresolved_rows.append({"target": t, "tag": lf["tag"], "via": lf["via"]})
        root_ids = _dedupe([lf["res"] for lf in roots])

        mob_deps = []      # 未忽略的 (item, mob)
        mob_deps_ignored = []
        for res in root_ids:
            mobs = mob_items.get(res) or []
            if not mobs:
                continue
            vias = _dedupe([lf["via"] for lf in roots if lf["res"] == res and lf.get("via")])
            for mob in mobs:
                if mob in mob_dimensions and not any("@dim/" + d in routes for d in mob_dimensions[mob]):
                    continue
                rule = find_ignore_rule(ignore_rules, mob, res)
                if rule:
                    mob_deps_ignored.append({"item": res, "mob": mob, "via": vias, "rule": rule})
                    ignored_rows.append({"target": t, "item": res, "mob": mob, "reason": rule.get("reason", ""), "rule": rule})
                    dep_pairs[res]["ignored_mobs"].add(mob)
                else:
                    mob_deps.append({"item": res, "mob": mob, "via": vias})
                    dep_pairs[res]["targets"].add(t)
                    for v in vias:
                        dep_pairs[res]["via"].add(v)
        pending_items = _dedupe([d["item"] for d in mob_deps])
        pending_mobs = _dedupe([d["mob"] for d in mob_deps])
        ignored_items = _dedupe([d["item"] for d in mob_deps_ignored])

        if not lenient_ok:
            verdict = "不可达"
        elif strict_ok:
            verdict = "可达（严格）"
        else:
            verdict = "可达（依赖外部来源）"

        target_rows.append({
            "target": t,
            "exists": t in all_ids,
            "verdict": verdict,
            "strict_ok": strict_ok,
            "lenient_ok": lenient_ok,
            "blockers": blockers,
            "root_count": len(root_ids),
            "roots": root_ids,
            "mob_deps": mob_deps,
            "mob_deps_ignored": mob_deps_ignored,
            "pending_items": pending_items,
            "pending_mobs": pending_mobs,
            "ignored_items": ignored_items,
            "unresolved_tags": [u for u in unresolved_rows if u["target"] == t],
        })

    pending_targets = [r for r in target_rows if r["pending_items"]]
    pending_items_all = sorted(k for k, v in dep_pairs.items() if v["targets"])

    unreachable = [r["target"] for r in target_rows if not r["lenient_ok"]]
    review = {}
    for row in target_rows:
        for res in row["roots"]:
            if res in accepted:
                continue
            entry = review.setdefault(res, {
                "resource": res, "kind": "mob" if res in drops else "ordinary",
                "targets": [], "consumers": sorted({r["id"] for r, _ in consumers.get(res, ())}),
            })
            entry["targets"].append(row["target"])

    blocked = {
        "targets": [{"target": row["target"], "blockers": row["blockers"]}
                    for row in target_rows if not row["lenient_ok"]],
        "strictUnreachableTargets": [row["target"] for row in target_rows if not row["strict_ok"]],
        "produced": {
            res: [{"recipe": r["id"], "missingSlots": [
                i for i, slot in enumerate(r["inputs"]) if not any(a in routes for a in slot["alts"])
            ]} for r in producers[res]]
            for res in sorted(producers.keys() - routes.keys())
        },
    }
    health = startup_report(producers, consumers, routes, machines.get("possibleCycles", {}),
                            targets, first_probes, seeds[4])
    from recipe_graph.graph.evidence import summarize
    health["evidence"] = summarize(doc, mining, machines, producers, consumers, routes, mob_items, operations)
    health["evidence"]["removedRoots"] = removed
    health["assumptions"] = assumptions.replay(active, routes, seeds, removed, targets, bool(machines))
    health["inputGaps"] = input_gaps.explain_inputs(coverage, doc, tags, enabled, mods, routes)
    health["inputGapCounts"] = coverage["inputGapCounts"]
    health["inputGapTriage"] = coverage["inputGapTriage"]
    health["repairRules"] = config.get("repairRules", [])
    health["cycleTrial"] = trial_routes(config.get("cycleTrial"), active, routes, seeds, tags)
    health["extensions"] = sorted(enabled)
    health["upgradeTrials"] = upgrade_trials
    from recipe_graph.graph.joint import joint_trial
    health["jointTrials"] = []
    for spec in config.get("jointTrials", []):
        try:
            trial = joint_trial(active, seeds, routes, spec["seeds"], spec["target"], targets)
        except ValueError as exc:
            trial = dict(target=spec["target"], candidates=spec["seeds"], skipped=str(exc))
        health["jointTrials"].append(trial)
    health["startupSearch"] = config.get("startupSearch", [])
    health["scanPlan"] = plan
    health["firstProbes"] = _dedupe(first_probes + sorted(plan["nodes"]))
    health["cycleProbes"] = config.get("cycleProbes", [])
    health["interactions"] = doc.get("interactions", {})
    health["specialSources"] = special
    health["washing"] = {r["id"]: r["eventFile"] for r in washing}
    health["fireCrafting"] = fire
    health["solidifier"] = java_source
    health["unknownFluids"] = sorted(unknown_fluids)
    health["skippedZeroInput"] = decisions["counts"].get("blocked", 0)
    health["zeroInputDecisions"] = decisions
    health["materialCosts"] = {r["id"]: r["materialCost"] for r in graph_recipes if r.get("materialCost")}
    health["materialParts"] = {r["id"]: r["materialParts"] for r in graph_recipes if r.get("materialParts")}
    health["blockedRecipes"] = {r["id"]: r["blockedReason"] for r in graph_recipes if r.get("blockedReason")}
    meta = doc.get("meta", {})
    graph = {
        "solver": {"roots": [sorted(group) for group in seeds[:4]], "gates": seeds[4],
                   "inactive": sorted(set(r["id"] for r in graph_recipes) - {r["id"] for r in active})},
        "snapshot": {k: meta[k] for k in ("source", "generatedAt", "exportedAt") if k in meta},
        "origins": {row["id"]: {k: row[k] for k in ("file", "jar", "layer") if row.get(k)}
                    for row in recipes_raw if row.get("id")} | origins,
        "health": health,
        "mining": mining,
        "structures": builds["structures"],
        "machines": machines,
        "recipes": {r["id"]: r for r in graph_recipes},
        "producers": {o: [r["id"] for r in rows] for o, rows in producers.items()},
        "consumers": {a: [[r["id"], i] for r, i in rows] for a, rows in consumers.items()},
        "mobDimensions": mob_dimensions,
        "mobSources": mob_items,
        "lootSources": loot_sources,
        "dropCounts": mob_doc.get("counts", {}),
        "routes": {res: {"phase": phase, "recipe": rid, "inputs": inputs}
                   for res, (phase, rid, inputs) in routes.items()},
    }
    for name, data in (("mining_report", mining), ("health_report", health), ("machine_report", machines), ("structure_report", builds), ("recipe_graph", graph), ("normalization_coverage", coverage),
                       ("unreachable", blocked), ("pending_roots", [review[k] for k in sorted(review)])):
        (out_dir / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False,
            indent=None if name == "recipe_graph" else 2), encoding="utf-8")
    # ---- 写 JSON ----
    result = {
        "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "input": str(input_path),
        "mobDrops": mob_source,
        "stats": {
            "inputRecords": coverage["inputRecords"],
            "recognizedRecords": coverage["recognizedRecords"],
            "pendingRoots": len(review),
            "unreachableOutputs": len(blocked["produced"]),
            "recipes": len(recipes),
            "targets": len(targets),
            "unreachableTargets": len(unreachable),
            "targetsWithPendingMobDrops": len(pending_targets),
            "pendingMobDropItems": len(pending_items_all),
            "ignoredRules": len(ignore_rules),
            "zeroInputRecipes": len(zero_input),
            "entitySourceRecipes": sum(1 for r in recipes if r.get("entity") is not None),
            "entitySourceItems": len(entity_sources),
            "tagRefs": tag_stats.get("tag_refs", 0),
            "inputSlotsWithTag": tag_stats.get("input_slots_with_tag", 0),
            "inputSlotsUnresolvedTag": tag_stats.get("input_slots_unresolved_tag", 0),
            "outputTags": tag_stats.get("output_tags", 0),
            "unresolvedTagNames": len(unresolved_tags),
            "explicitSources": len(explicit_sources),
        },
        "coverage": {
            "zeroInputByType": dict(zero_input_types.most_common(15)),
            "unresolvedTags": [{"tag": k, "uses": v} for k, v in unresolved_tags.most_common(40)],
        },
        "targets": target_rows,
        "pendingItems": [
            {
                "item": item,
                "entities": [m for m in (mob_items.get(item) or []) if not find_ignore_rule(ignore_rules, m, item)],
                "ignoredEntities": [m for m in (mob_items.get(item) or []) if find_ignore_rule(ignore_rules, m, item)],
                "targets": sorted(dep_pairs[item]["targets"]),
                "via": sorted(dep_pairs[item]["via"]),
            }
            for item in pending_items_all
        ],
        "ignored": ignored_rows,
    }
    (out_dir / "mob_drops_report.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")

    # ---- 写 Markdown ----
    L = []
    L.append("# 配方链路与生物掉落物检查\n")
    L.append(f"- 归一化识别 {coverage['recognizedRecords']} / {coverage['inputRecords']} 条原始配方，"
             f"生成 {len(recipes)} 条有效变体。详见 [覆盖率与未识别形状](normalization_coverage.json)。")
    L.append(f"- 严格可达 {len(targets) - len(blocked['strictUnreachableTargets'])} 个目标，"
             f"宽松可达 {len(targets) - len(unreachable)} 个目标。全图有 {len(blocked['produced'])} 个"
             "有配方的产出在宽松口径下仍不可达。[不可达清单](unreachable.json)")
    L.append(f"- 生成时间：{result['generatedAt']}")
    L.append(f"- 配方输入：`{input_path.name}`（{len(recipes)} 条有效配方）；生物掉落物表：`{Path(result['mobDrops']).name if result['mobDrops'] != 'embedded' else '内嵌 mobDrops'}`")
    L.append(f"- 目标 {len(targets)} 个；其中 **{len(pending_targets)} 个** 依赖未忽略的生物掉落物；已登记忽略规则 {len(ignore_rules)} 条\n")

    L.append("## 1. 目标总览\n")
    L.append("| 目标 | 结论 | 未忽略的生物掉落物依赖 | 已忽略 |")
    L.append("| --- | --- | --- | --- |")
    for row in target_rows:
        if not row["exists"]:
            verdict = "（导出里没有这个 id）"
        else:
            verdict = row["verdict"]
        pend = "、".join(f"`{i}`" for i in row["pending_items"]) if row["pending_items"] else "—"
        ign = "、".join(f"`{i}`" for i in row["ignored_items"]) if row["ignored_items"] else "—"
        L.append(f"| `{row['target']}` | {verdict} | {pend} | {ign} |")
    L.append("")

    L.append(f"### 待确认根节点（{len(review)} 种）[完整清单](pending_roots.json)\n")
    for res in sorted(review)[:30]:
        kind = "生物来源" if review[res]["kind"] == "mob" else "无配方来源"
        L.append(f"- `{res}`（{kind}）影响 " + "、".join(f"`{t}`" for t in review[res]["targets"]))
    if not review:
        L.append("（无）")
    L.append("")
    L.append(f"## 2. 待确认：链路上的生物掉落物（未忽略，{len(pending_items_all)} 种）\n")
    if pending_items_all:
        L.append("| 掉落物 | 掉落生物 | 影响的目标 | 链路上引用它的配方 | 已忽略的生物 |")
        L.append("| --- | --- | --- | --- | --- |")
        for item in pending_items_all:
            ents = [m for m in (mob_items.get(item) or []) if not find_ignore_rule(ignore_rules, m, item)]
            ign_ents = [m for m in (mob_items.get(item) or []) if find_ignore_rule(ignore_rules, m, item)]
            L.append("| `{}` | {} | {} | {} | {} |".format(
                item,
                "、".join(f"`{e}`" for e in ents),
                "、".join(f"`{t}`" for t in sorted(dep_pairs[item]["targets"])),
                "、".join(f"`{v}`" for v in sorted(dep_pairs[item]["via"])[:4]) + (" …" if len(dep_pairs[item]["via"]) > 4 else ""),
                "、".join(f"`{e}`" for e in ign_ents) if ign_ents else "—",
            ))
        L.append("")
    else:
        L.append("（无）\n")

    L.append(f"## 3. 已按 `ignoreMobDrops` 忽略（{len(ignored_rows)} 条）\n")
    if ignored_rows:
        L.append("| 掉落物 | 生物 | 目标 | 依据 |")
        L.append("| --- | --- | --- | --- |")
        seen = set()
        for row in ignored_rows:
            key = (row["item"], row["mob"], row["target"])
            if key in seen:
                continue
            seen.add(key)
            L.append(f"| `{row['item']}` | `{row['mob']}` | `{row['target']}` | {row['reason'] or '—'} |")
        L.append("")
    else:
        L.append("（无）\n")

    L.append("## 4. 按目标的链路明细\n")
    for row in target_rows:
        L.append(f"### `{row['target']}`\n")
        L.append(f"- 结论：{row['verdict']}；严格可达={row['strict_ok']}，宽松可达={row['lenient_ok']}；外部来源 {row['root_count']} 个")
        if row["pending_items"]:
            for item in row["pending_items"]:
                ents = [d["mob"] for d in row["mob_deps"] if d["item"] == item]
                vias = _dedupe([v for d in row["mob_deps"] if d["item"] == item for v in d["via"]])
                L.append(f"- 未忽略掉落物 `{item}` ← " + "、".join(f"`{e}`" for e in ents) + ("；引用配方：" + "、".join(f"`{v}`" for v in vias[:4]) if vias else ""))
        if row["ignored_items"]:
            for item in row["ignored_items"]:
                ents = [d["mob"] for d in row["mob_deps_ignored"] if d["item"] == item]
                L.append(f"- 已忽略掉落物 `{item}` ← " + "、".join(f"`{e}`" for e in ents))
        other_roots = [r for r in row["roots"] if r not in mob_items]
        if other_roots:
            L.append("- 其它外部来源：" + "、".join(f"`{r}`" for r in other_roots[:24]) + (" …" if len(other_roots) > 24 else ""))
        if row["blockers"]:
            example = min(row["blockers"], key=lambda b: len(b["path"]))
            if example["path"]:
                L.append("- 阻塞路径示例（从目标向原料追溯）：" + " → ".join(
                    f"`{x}`" for x in [*example["path"], example.get("tag") or example["res"]]))
            labels = {"CYCLE": "循环依赖", "DEPTH_LIMIT": "深度截断", "BUDGET": "节点数截断",
                      "NO_RECIPE": "无已知来源"}
            for reason, label in labels.items():
                hits = [b for b in row["blockers"] if b["reason"] == reason]
                if hits:
                    L.append(f"- {label}（{len(hits)} 处）：" + "、".join(
                        f"`{b['res']}`" + (f"（`{b['via']}`）" if b["via"] else "") for b in hits[:6]))
        if row["unresolved_tags"]:
            L.append("- 未解析标签（矿辞缺失，槽位无法满足）：" + "、".join(f"`{u['tag']}`（`{u['via']}`）" for u in row["unresolved_tags"][:8]))
        L.append("")

    L.append("## 5. 标签（矿辞）处理与解析覆盖\n")
    L.append(f"- 标签表：item {len(tags.get('item') or {})} 个 / fluid {len(tags.get('fluid') or {})} 个（已叠加脚本 ServerEvents.tags 增删）")
    L.append(f"- 配方输入槽引用标签 {tag_stats.get('input_slots_with_tag', 0)} 处，其中无可用候选 {tag_stats.get('input_slots_unresolved_tag', 0)} 处；标签引用命中 {tag_stats.get('tag_refs', 0)} 次；标签产出 {tag_stats.get('output_tags', 0)} 处")
    L.append(f"- 解析出 {len(recipes)} 条有产出的配方；其中零输入配方 {len(zero_input)} 条（未放行的配方不参与推导，按类型 Top：" + "、".join(f"`{k}`×{v}" for k, v in zero_input_types.most_common(6)) + "）")
    if unresolved_tags:
        L.append("- 未解析标签（Top 12，其余见 `mob_drops_report.json`）：" + "、".join(f"`{k}`×{v}" for k, v in unresolved_tags.most_common(12)))
    L.append(f"- 设备前无原料的配方中，待核对 {health['skippedZeroInput']} 条，"
             f"需完整结构 {decisions['counts'].get('structure', 0)} 条，"
             f"配置放行 {decisions['counts'].get('explicit', 0)} 条。详见 normalization_coverage.json 的 zeroInputDecisions。")
    for key, missing in special.get("emptyTags", {}).items():
        L.append(f"- 匠魂材料配方 `{key}` 缺少可用标签 " + "、".join(f"`#{t}`" for t in missing))
    L.append(f"- 匠魂材料配方使用静态模板补充 {len(coverage['materialTemplates'])} 条，试配通过 {len(special.get('crafts', []))} 组，其他材料条件待核对。")
    missing_inputs = coverage["unresolvedInputs"]
    if missing_inputs:
        L.extend(["", f"### 标签或原料条件未解析的输入槽（{len(missing_inputs)} 处）", "",
                  input_gaps.priorities(coverage["inputGapTriage"]), "",
                  input_gaps.summary(coverage["inputGapCounts"]), "",
                  "同名物品、近似标签和模组清单仅供排查，不替代配方条件。运行时标签与静态配方模板可能同时使用。", "",
                  "| 配方 ID | 槽位 | 原始候选 | 原因 |", "| --- | ---: | --- | --- |"])
        for row in sorted(missing_inputs, key=lambda r: (list(input_gaps.TRIAGE).index(r["triage"]), r["id"])):
            labels = "、".join(f"`{v}`" for v in row["alternatives"])
            L.append(f"| `{row['id']}` | {row['slot']} | {labels} | {input_gaps.describe(row)} |")
    L.append("")
    L.append("> 每个可达目标展示一条可行路线，优先使用显式来源、普通外部来源、全部已忽略的掉落物，最后才使用待确认掉落物。不可达目标仅展示候选路径的阻塞原因。")
    L.append("> 忽略规则写在 `config.json` 的 `ignoreMobDrops`：`{\"mob\": \"minecraft:zombie\", \"item\": \"minecraft:rotten_flesh\", \"reason\": \"...\"}`，支持 `*` 与 `ns:*` 通配；`--strict` 下只要还有未忽略项就退出码 2。")

    (out_dir / "mob_drops_report.md").write_text("\n".join(L) + "\n", encoding="utf-8")

    # ---- 控制台 / CI 摘要 ----
    print(f"[mobdrops] 目标 {len(targets)} 个；未忽略生物掉落物依赖的目标 {len(pending_targets)} 个 / 掉落物 {len(pending_items_all)} 种；已忽略 {len(ignored_rows)} 条")
    print(f"[mobdrops] 标签：item {len(tags.get('item') or {})} / fluid {len(tags.get('fluid') or {})}；输入槽引用标签 {tag_stats.get('input_slots_with_tag', 0)} 处，未解析 {tag_stats.get('input_slots_unresolved_tag', 0)} 处")
    print(f"[mobdrops] 报告：{out_dir / 'mob_drops_report.md'}")
    print(f"[mobdrops] 宽松不可达 {len(unreachable)} 个：" + "、".join(unreachable))
    if args.github_summary:
        lines = [
            "## 配方链路检查",
            "",
            f"- 识别 {coverage['recognizedRecords']} / {coverage['inputRecords']} 条原始配方，待确认根节点 {len(review)} 个",
            f"- 目标 {len(targets)} 个；依赖**未忽略**生物掉落物的目标：**{len(pending_targets)}** 个（掉落物 {len(pending_items_all)} 种）；已忽略 {len(ignored_rows)} 条",
        ]
        if unreachable:
            lines.append(f"- 宽松不可达 {len(unreachable)} 个：" + "、".join(unreachable[:12]))
        for row in pending_targets[:12]:
            lines.append(f"- `{row['target']}` ← " + "、".join(f"`{i}`" for i in row["pending_items"]))
        if len(pending_targets) > 12:
            lines.append(f"- …其余 {len(pending_targets) - 12} 个目标见 `mob_drops_report.md`")
        lines.append(f"- 标签：item {len(tags.get('item') or {})} / fluid {len(tags.get('fluid') or {})}，输入槽引用标签 {tag_stats.get('input_slots_with_tag', 0)} 处、未解析 {tag_stats.get('input_slots_unresolved_tag', 0)} 处")
        if missing_inputs:
            lines.append("- 无候选输入槽 · " + input_gaps.priorities(coverage["inputGapTriage"]))
            groups = Counter(row["id"].partition(":")[0] for row in missing_inputs)
            lines.append("- 标签或原料条件未解析的输入槽按配方命名空间统计 " +
                         "、".join(f"`{k}` × {n}" for k, n in groups.most_common()) +
                         "。详见 `mob_drops_report.md` 和 `normalization_coverage.json`。")
        with open(args.github_summary, "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
    if args.strict and pending_items_all:
        print(f"[mobdrops] --strict 失败：仍有 {len(pending_items_all)} 种未忽略的生物掉落物依赖（在 config.json 的 ignoreMobDrops 里逐条确认/忽略）")
        sys.exit(2)
    if args.fail_unreachable and unreachable:
        sys.exit(3)


if __name__ == "__main__":
    main()
