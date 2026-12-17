"""Normalize effective records and expand typed ingredients before graph construction."""
from collections import Counter, defaultdict
import re

from recipe_graph import extensions
from recipe_graph.extensions.kubejs import crafting_type, dynamic
from recipe_graph.graph.ingredients import EmptyPredicate, ITEM_SETS, item_choices
from recipe_graph.graph.quantities import effective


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
    typ = d.get("type")
    if isinstance(typ, str):
        provider = extensions.for_type(typ)
        decoder = getattr(provider, "INGREDIENT_DECODERS", {}).get(typ)
        if decoder:
            return parse_slot(decoder(d), hint, is_out)
        hint = getattr(provider, "INGREDIENT_KINDS", {}).get(typ, hint)
    if "ingredient" in d:
        return parse_slot(d["ingredient"], hint, is_out)
    if "stack" in d:
        return parse_slot(d["stack"], hint, is_out)
    t = d.get("type")
    if isinstance(t, str):
        tl = t.lower()
        if "energy" in tl:
            return None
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


def ingredient_kind(value):
    typ = value.get("type") if isinstance(value, dict) else None
    if isinstance(typ, str):
        return getattr(extensions.for_type(typ), "INGREDIENT_KINDS", {}).get(typ)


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
                if hint == "fluid" or ingredient_kind(value) == "fluid":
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

    fields = getattr(provider, "FIELD_TYPES", {}).get(type_, {})
    field_hint = getattr(provider, "field_hint", None)

    def walk(node, depth=0):
        if depth > 8 or not isinstance(node, dict):
            return
        for k, v in node.items():
            kl = _squash(k)
            if kl in fields:
                direction, field_kind = fields[kl]
                if direction == "out":
                    outs.extend(parse_slot(v, field_kind, True) or [])
                else:
                    slots.extend(parse_slots(v, field_kind, False))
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
                            if ingredient_kind(entry) == "fluid":
                                copies *= _count_of(entry) or 1
                            slots.append(input_slot(entry, alts, copies, "item"))
                continue
            kc = key_class(k)
            hint = hint_from_key(k)
            if not hint and field_hint:
                hint = field_hint(type_, v)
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
    out = {
        "id": rid,
        "type": type_,
        "inputs": slots,
        "outputs": _dedupe(outs),
        "ok": True,
    }
    if any(p < 1 for p in chances.values()):
        out["outputChances"] = {k: p for k, p in chances.items() if p < 1}
    if hasattr(provider, "finish_recipe"):
        provider.finish_recipe(out, raw, parse_slot)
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
                               "reason": r.get("parseIssue") or ("NO_OUTPUT" if r["ok"] else "INVALID_JSON"),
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
