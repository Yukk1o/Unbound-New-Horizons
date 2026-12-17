"""Conservative item/fluids yield comparisons for explicitly supported recipe shapes."""
from recipe_graph.extensions import for_type, recipe_codec
from collections import Counter, defaultdict
from fractions import Fraction
from math import gcd

from recipe_graph.graph.quantities import effective
from recipe_graph.graph.ingredients import ITEM_SETS, item_choices
from recipe_graph.extensions.kubejs import crafting_type, dynamic
from recipe_graph.graph.mobdrops import parse_slot
from recipe_graph.checks.balance_shapes import Unsupported, shaped, shapeless


def stack(obj, tags, kind="item", probability=1):
    if isinstance(obj, str):
        obj = {"tag": obj[1:]} if obj.startswith("#") else {"id": obj}
    if not isinstance(obj, dict) or any(obj.get(k) for k in ("components", "nbt", "conditions")):
        raise Unsupported
    typ = obj.get("type")
    if typ not in (None, "neoforge:tag", "minecraft:item", "minecraft:fluid"):
        unwrap = getattr(for_type(typ), "balance_stack", None) if isinstance(typ, str) else None
        if not unwrap or not (decoded := unwrap(obj, kind)):
            raise Unsupported
        return stack(decoded[0], tags, decoded[1], probability)
    chance = obj.get("chance", probability)
    if not isinstance(chance, (int, float)) or not 0 < chance <= 1:
        raise Unsupported
    for key in ("stack", "content", "basePredicate", "item", "output", "ingredient"):
        if isinstance(obj.get(key), dict):
            if "count" in obj and "count" in obj[key] and obj["count"] != obj[key]["count"]:
                raise Unsupported
            nested = {**obj[key]}
            if "count" in obj:
                nested["count"] = obj["count"]
            return stack(nested, tags, kind, chance)
    if "fluid" in obj:
        kind = "fluid"
    if "amount" in obj and kind not in ("fluid", "chem"):
        raise Unsupported
    count = obj.get("amount", obj.get("count", 1))
    if not isinstance(count, int) or count <= 0:
        raise Unsupported
    alts = parse_slot(obj, kind) or []
    values = set()
    for alt in alts:
        if alt.startswith("#"):
            values.update(tags.get("chemical" if kind == "chem" else kind, {}).get(alt.split(":", 1)[1], []))
        else:
            values.add(alt.removeprefix(kind + ":") if kind in ("fluid", "chem") else alt)
    if not values:
        raise Unsupported
    return tuple(sorted((kind + ":" if kind != "item" else "") + x for x in values)), count, Fraction(str(chance))


def balances(record, tags, *, gross=False, enabled=None):
    raw = effective(record)
    if dynamic(record):
        raise Unsupported("kubejs.dynamic_crafting")
    typ = crafting_type(record["type"])
    inputs, outputs = Counter(), Counter()
    uncertain = False

    def ingredient(obj, kind, chance):
        if kind == "item" and isinstance(obj, dict) and obj.get("type") in ITEM_SETS:
            count = obj.get("count", 1)
            if chance != 1 or type(count) is not int or count <= 0:
                raise Unsupported("ingredient.invalid_count")
            try:
                return tuple(item_choices(obj, tags)), count, 1
            except (KeyError, TypeError, ValueError) as exc:
                raise Unsupported("ingredient.unresolved_predicate") from exc
        return stack(obj, tags, kind, chance)

    def add(obj, out=False, repeat=1, kind="item", chance=1, catalyst=False):
        nonlocal uncertain
        if out:
            choices, count, prob = stack(obj, tags, kind, chance)
        elif (kind == "item" and isinstance(obj, list)
              and any(isinstance(x, dict) and x.get("type") in ITEM_SETS for x in obj)):
            choices, count, prob = ingredient({"type": "neoforge:compound", "children": obj}, kind, chance)
        elif isinstance(obj, list):
            options = [ingredient(x, kind, chance) for x in obj]
            if not options or len({(n, p) for _, n, p in options}) != 1:
                raise Unsupported
            choices = tuple(sorted({x for values, _, _ in options for x in values}))
            _, count, prob = options[0]
        else:
            choices, count, prob = ingredient(obj, kind, chance)
        if catalyst:
            return  # Required by the graph, never consumed by a batch.
        if out:
            uncertain |= len(choices) > 1 or prob != 1
            for x in choices:
                outputs[x] += count * prob
        else:
            if prob != 1:
                raise Unsupported
            inputs[choices] += count * repeat

    if typ == "minecraft:smithing_transform":
        for key in ("template", "base", "addition"):
            add(raw[key])
        add(raw["result"], True)
    elif typ == "minecraft:crafting_shaped":
        shaped(raw, add)
    elif typ == "minecraft:crafting_shapeless":
        shapeless(raw, add)
    elif typ in ("minecraft:smelting", "minecraft:blasting", "minecraft:smoking",
                 "minecraft:campfire_cooking", "minecraft:stonecutting"):
        add(raw["ingredient"])
        add(raw["result"], True)
    else:
        provider = recipe_codec(typ, raw, enabled)
        if not hasattr(provider, "balance") or not provider.balance(typ, raw, add):
            raise Unsupported
    if not inputs or not outputs:
        raise Unsupported
    if gross:
        return inputs, outputs, uncertain
    # Cancel explicitly returned items, such as molds, only on fixed stacks.
    for key in list(inputs) if len(inputs) > 1 else ():
        if len(key) == 1 and key[0] in outputs and not uncertain:
            returned = min(inputs[key], outputs[key[0]])
            inputs[key] -= int(returned)
            outputs[key[0]] -= returned
    return +inputs, +outputs, uncertain


def yield_scan(records, tags, cfg, *, enabled=None, aliases=None):
    aliases = aliases or {}

    def order(info):
        rate, uncertain, rid = info
        return rate, uncertain, aliases.get(rid, rid), rid

    threshold = Fraction(str(cfg.get("minMultiplier", 2)))
    if threshold <= 1:
        raise ValueError("minMultiplier 必须大于 1")
    groups, edges = defaultdict(dict), defaultdict(dict)
    stats = Counter(parsed=0)
    skipped, reasons = Counter(), {}
    for rec in sorted(records, key=lambda r: (aliases.get(r["id"], r["id"]), r["id"])):
        try:
            inputs, outs, uncertain = balances(rec, tags, enabled=enabled)
        except (Unsupported, KeyError, TypeError, ValueError) as exc:
            if isinstance(exc, Unsupported) and exc.args:
                reasons[rec["id"]] = str(exc)
            skipped[rec.get("type", "?")] += 1
            continue
        if not inputs or not outs:
            skipped[rec["type"]] += 1
            continue
        stats["parsed"] += 1
        factor = gcd(*inputs.values())
        common = set.intersection(*(set(a) for a in inputs))
        # Compare proportional ingredient baskets. Concrete projections let tags match exact IDs.
        variants = [(tuple(sorted((a, n // factor) for a, n in inputs.items())), factor)] if len(inputs) > 1 else []
        variants.extend(((((x,), 1),), sum(inputs.values())) for x in sorted(common))
        for basket, scale in variants:
            for out, amount in outs.items():
                rate = amount / scale
                info = (rate, uncertain, rec["id"])
                groups[basket, out][rec["id"]] = info
                if len(basket) == 1 and len(basket[0][0]) == 1:
                    src = basket[0][0][0]
                    if out not in edges[src] or edges[src][out][0] < rate:
                        edges[src][out] = info
    rows = []
    seen = set()
    for (basket, item), candidates in groups.items():
        if len(candidates) < 2:
            continue
        lo = min(candidates.values(), key=order)
        for hi in sorted(candidates.values(), key=order, reverse=True):
            if hi[0] < threshold * lo[0]:
                break
            key = (hi[2], lo[2], item)
            if key in seen:
                continue
            seen.add(key)
            rows.append({"kind": "ratio", "item": item, "inputs": [{"alts": a, "count": n} for a,n in basket],
                         "recipes": [hi[2], lo[2]], "rates": [str(hi[0]), str(lo[0])],
                         "factor": float(hi[0]/lo[0]), "uncertain": hi[1] or lo[1]})
    # One best route per directed pair. A -> B -> A has no other consumed input.
    for a, targets in edges.items():
        for b, first in targets.items():
            if a > b or a not in edges.get(b, {}):
                continue
            steps = [first] if a == b else [first, edges[b][a]]
            gain = first[0] if a == b else first[0]*steps[1][0]
            if gain > 1:
                rows.append({"kind": "cycle", "item": a, "inputs": [a,b] if a == b else [a,b,a],
                             "recipes": [s[2] for s in steps], "rates": [str(s[0]) for s in steps],
                             "factor": float(gain), "uncertain": any(s[1] for s in steps)})
    stats["total"] = len(records)
    coverage = {**stats, "skipped": dict(skipped), "skipReasons": dict(Counter(reasons.values())),
                "skipDetails": reasons}
    return sorted(rows, key=lambda r: (r["kind"], -r["factor"], r["item"])), coverage
