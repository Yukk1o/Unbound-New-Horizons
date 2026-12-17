"""Explain empty input slots without adding candidates to the solver."""
from collections import Counter, defaultdict

from recipe_graph.extensions import integration

TRIAGE = {"review": "优先核对", "possible": "疑似兼容", "dormant": "兼容休眠"}

LABELS = {
    "similar_tag": "有近似标签",
    "matching_item": "有同名物品线索",
    "absent_namespace": "未安装同名模组",
    "empty_predicate": "条件运算结果为空",
    "missing_tag": "标签未收录",
    "empty_tag": "标签成员为空",
    "unsupported_predicate": "条件待解析",
}


def predicate_tags(value):
    if isinstance(value, list):
        for child in value:
            yield from predicate_tags(child)
    elif isinstance(value, dict):
        if isinstance(value.get("tag"), str):
            yield "#item:" + value["tag"]
        for key in ("base", "subtracted", "children"):
            yield from predicate_tags(value.get(key))
    elif isinstance(value, str) and value.startswith("#"):
        yield "#item:" + value[1:]


def explain_inputs(coverage, doc, tags, enabled, mods, routes):
    meta = doc.get("meta", {})
    live = meta.get("source") == "runtime"
    registry = defaultdict(list)
    items = doc.get("registeredItems")
    registered = set()
    if live and isinstance(items, list) and all(isinstance(x, str) and ":" in x for x in items):
        registered.update(items)
        for item in registered:
            registry[item.partition(":")[2]].append(item)
    rows = doc.get("recipes") or []
    recipes = {r["id"]: r for r in rows} if live and isinstance(rows, list) else {}
    by_recipe = defaultdict(dict)
    counts = Counter()
    for row in coverage["unresolvedInputs"]:
        rid, reason = row["id"], row["reason"]
        refs = set(predicate_tags(row.get("predicate")))
        refs.update(x for x in row["alternatives"] if x.startswith("#"))
        evidence, suggestions, candidates, absent = [], [], set(), set()
        provider = enabled.get(row["type"].partition(":")[0])
        for ref in sorted(refs):
            kind, _, name = ref[1:].partition(":")
            kind = "chemical" if kind == "chem" else kind
            table = tags.get(kind, {})
            runtime = live and kind in ("item", "fluid", "chemical") and kind not in meta.get("staticTagFallback", [])
            count = len(table[name]) if name in table else None
            evidence.append(dict(tag=ref, count=count, source="runtime" if runtime else "static"))
            if count or reason in ("unsupported_predicate", "empty_predicate"):
                continue
            namespace = name.partition(":")[0]
            if mods is not None and namespace not in ("c", "minecraft", "neoforge", "forge") and namespace not in mods:
                absent.add(namespace)
            other = name[:-1] if name.endswith("s") else name + "s"
            if table.get(other):
                suggestions.append("#" + kind + ":" + other)
            if kind == "item" and hasattr(provider, "input_item_names"):
                for key in provider.input_item_names(row["type"], name):
                    candidates.update(registry.get(key, ()))
        category = reason
        if category == "empty_or_missing_tag":
            category = "missing_tag" if any(t["count"] is None for t in evidence) else "empty_tag"
        if suggestions:
            category = "similar_tag"
        elif candidates:
            category = "matching_item"
        elif absent:
            category = "absent_namespace"
        counts[category] += 1
        detail = dict(category=category, label=LABELS[category], reason=reason, tags=evidence,
                      similarTags=suggestions, absentMods=sorted(absent),
                      itemHints=[dict(item=x, phase=routes[x][0] if x in routes else None,
                                      via=routes[x][1] if x in routes else None) for x in sorted(candidates)])
        status, why, related = "review", None, None
        record = recipes.get(rid, {})
        handler = integration(rid.partition(":")[0]) or provider
        check = getattr(handler, "input_compatibility", None)
        if (check and live and evidence and all(t["source"] == "runtime" for t in evidence)
                and not record.get("file")
                and category in ("missing_tag", "empty_predicate", "absent_namespace")
                and isinstance(record.get("json"), dict) and record.get("layer") == "runtime"
                and not record.get("craftActions") and not record.get("missingOutput")):
            result = check({**row, **detail}, record, recipes, tags, registered, mods)
            if result:
                status, why, related = result
        detail.update(triage=status, triageLabel=TRIAGE[status], explanation=why, relatedRecipe=related)
        row.update(detail)
        by_recipe[rid][str(row["slot"])] = detail
    coverage["inputGapCounts"] = dict(counts)
    coverage["inputGapTriage"] = dict(Counter(r["triage"] for r in coverage["unresolvedInputs"]))
    return dict(by_recipe)


def priorities(counts):
    return "、".join(f"{label} {counts.get(k, 0)}" for k, label in TRIAGE.items())


def summary(counts):
    return "、".join(f"{LABELS[k]} {counts[k]}" for k in LABELS if counts.get(k))


def describe(row):
    notes = [row["triageLabel"], row["label"]]
    if row["explanation"]:
        notes.append(row["explanation"])
    if row["relatedRecipe"]:
        notes.append(f"`{row['relatedRecipe']}`")
    for ref in row["tags"]:
        source = "运行时" if ref["source"] == "runtime" else "静态"
        count = "未收录" if ref["count"] is None else str(ref["count"]) + " 项"
        notes.append(f"{source} `{ref['tag']}` {count}")
    notes.extend(f"近似 `{x}`" for x in row["similarTags"])
    notes.extend(f"未安装 `{x}`" for x in row["absentMods"])
    notes.extend(f"注册物品 `{x['item']}`" for x in row["itemHints"])
    return " · ".join(notes)
