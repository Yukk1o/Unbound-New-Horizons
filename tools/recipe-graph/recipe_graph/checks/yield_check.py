"""Conservative item/fluids yield comparisons for explicitly supported recipe shapes."""
from collections import Counter, defaultdict
from fractions import Fraction
from math import gcd

from recipe_graph.graph.quantities import effective
from recipe_graph.graph.mobdrops import parse_slot, wood_ingredient


class Unsupported(Exception):
    pass


def stack(obj, tags, kind="item", probability=1):
    if isinstance(obj, str):
        obj = {"tag": obj[1:]} if obj.startswith("#") else {"id": obj}
    if not isinstance(obj, dict) or any(obj.get(k) for k in ("components", "nbt", "conditions")):
        raise Unsupported
    if obj.get("type") == "moonlight:block_type_swap":
        return stack(wood_ingredient(obj), tags, kind, probability)
    if obj.get("type") == "immersiveengineering:fluid_stack":
        kind = "fluid"
        obj = {k: v for k, v in obj.items() if k != "type"}
    if obj.get("type") not in (None, "neoforge:tag", "minecraft:item", "minecraft:fluid"):
        raise Unsupported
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
    if "amount" in obj and kind != "fluid":
        raise Unsupported
    count = obj.get("amount", obj.get("count", 1))
    if not isinstance(count, int) or count <= 0:
        raise Unsupported
    alts = parse_slot(obj, kind) or []
    values = set()
    for alt in alts:
        if alt.startswith("#"):
            values.update(tags.get(kind, {}).get(alt.split(":", 1)[1], []))
        else:
            values.add(alt.removeprefix("fluid:") if kind == "fluid" else alt)
    if not values:
        raise Unsupported
    return tuple(sorted((kind + ":" if kind != "item" else "") + x for x in values)), count, Fraction(str(chance))


def balances(record, tags):
    raw = effective(record)
    typ = record["type"]
    inputs, outputs = Counter(), Counter()
    uncertain = False

    def add(obj, out=False, repeat=1, kind="item", chance=1):
        nonlocal uncertain
        if isinstance(obj, list) and not out:
            options = [stack(x, tags, kind) for x in obj]
            if not options or len({(n, p) for _, n, p in options}) != 1:
                raise Unsupported
            choices = tuple(sorted({x for values, _, _ in options for x in values}))
            _, count, prob = options[0]
        else:
            choices, count, prob = stack(obj, tags, kind, chance)
        if out:
            uncertain |= len(choices) > 1 or prob != 1
            for x in choices:
                outputs[x] += count * prob
        else:
            if prob != 1:
                raise Unsupported
            inputs[choices] += count * repeat

    if typ in ("forestry:carpenter", "forestry:fabricator"):
        if raw.get("box"):
            add(raw["box"])
        for fluid in ("liquid", "molten"):
            if raw.get(fluid):
                add(raw[fluid], kind="fluid")
        if "result" in raw:
            raise Unsupported
        raw = raw["recipe"]
        typ = "minecraft:crafting_shaped"
    if typ in ("immersiveengineering:fermenter", "immersiveengineering:squeezer"):
        add(raw["input"])
        if raw.get("fluid"):
            add(raw["fluid"], True, kind="fluid")
        if raw.get("result"):
            add(raw["result"], True)
    elif typ == "immersiveengineering:coke_oven":
        add(raw["input"])
        add(raw["result"], True)
        if raw.get("creosote", 0) > 0:
            add({"fluid": "immersiveengineering:creosote", "amount": raw["creosote"]}, True)
    elif typ == "minecraft:smithing_transform":
        for key in ("template", "base", "addition"):
            add(raw[key])
        add(raw["result"], True)
    elif typ in ("mekanismelements:infinity_ore_reprocessing", "mekanism:metallurgic_infusing"):
        if typ == "mekanism:metallurgic_infusing" and raw.get("per_tick_usage") is not False:
            raise Unsupported
        add(raw["item_input"])
        chemical = raw["chemical_input"]
        if not isinstance(chemical.get("chemical"), str):
            raise Unsupported
        add({"id": "chem:" + chemical["chemical"], "count": chemical["amount"]})
        add(raw["output"], True)
    elif typ == "enderio:alloy_smelting":
        for obj in raw["inputs"]:
            add(obj)
        add(raw["output"], True)
    elif typ == "farmersdelight:cutting":
        for obj in raw["ingredients"]:
            add(obj)
        for obj in raw["result"]:
            add(obj, True)
    elif typ in ("minecraft:crafting_shaped", "mekanism:mek_data", "immersiveengineering:shaped_fluid"):
        for symbol, times in Counter("".join(raw["pattern"])).items():
            if symbol != " ":
                add(raw["key"][symbol], repeat=times)
        add(raw["result"], True)
    elif typ in ("minecraft:crafting_shapeless", "immersiveengineering:shapeless_fluid", "ltxi:grinding", "ltxi:fabricating"):
        if any("fluid" in k and raw[k] for k in raw):
            raise Unsupported
        for obj in raw["ingredients"]:
            add(obj)
        for obj in raw.get("item_results", [raw.get("result")]):
            add(obj, True)
    elif typ in ("minecraft:smelting", "minecraft:blasting", "minecraft:smoking",
                 "minecraft:campfire_cooking", "minecraft:stonecutting"):
        add(raw["ingredient"])
        add(raw["result"], True)
    elif typ in ("mekanism:crushing", "mekanism:enriching", "mekanism:sawing",
                 "enderio:sag_milling", "immersiveengineering:crusher"):
        add(raw["input"])
        if typ == "enderio:sag_milling":
            for obj in raw["outputs"]:
                add(obj, True)
        elif typ == "immersiveengineering:crusher":
            add(raw["result"], True)
            for obj in raw.get("secondaries", []):
                add(obj, True)
        elif typ == "mekanism:sawing":
            add(raw["main_output"], True)
            if "secondary_output" in raw:
                add(raw["secondary_output"], True, chance=raw["secondary_chance"])
        else:
            add(raw["output"], True)
    elif typ == "modernfoundry:melting":
        add(raw["ingredient"])
        add(raw["result"], True, kind="fluid")
    elif typ in ("modernfoundry:casting_table", "modernfoundry:casting_basin"):
        if raw.get("cast_consumed"):
            add(raw["cast"])
        add(raw["fluid"], kind="fluid")
        add(raw["result"], True)
    elif typ == "mmcr:machine_recipe":
        for req in raw["requirements"]:
            if "energy" in req["type"]:
                continue
            if req["type"] not in ("minecraft:item", "minecraft:fluid") or req.get("per_tick"):
                raise Unsupported
            io = req.get("io", "input")
            if io not in ("input", "output"):
                raise Unsupported
            kind = req["type"].split(":")[1]
            if kind == "fluid" and isinstance(req.get("fluid"), dict):
                # The quantity lives on the requirement, outside the fluid predicate.
                fluid = req["fluid"]
                if fluid.get("type") not in (None, "neoforge:single") or "amount" not in req:
                    raise Unsupported
                if "amount" in fluid and fluid["amount"] != req["amount"]:
                    raise Unsupported
                value = {k: v for k, v in fluid.items() if k != "type"}
                add(dict(value, amount=req["amount"]), io == "output", kind=kind, chance=req.get("chance", 1))
            else:
                add(req, io == "output", kind=kind)
    elif typ in ("unbound:assembling", "unbound:advanced_assembling", "new_horizoncore:coking"):
        for group in ("inputs", "outputs"):
            for kind, stacks in raw[group].items():
                if "energy" in kind:
                    continue
                if kind not in ("item", "fluid"):
                    raise Unsupported
                for obj in stacks:
                    add(obj, group == "outputs", kind=kind)
    else:
        raise Unsupported
    if not inputs or not outputs:
        raise Unsupported
    # Cancel explicitly returned items, such as molds, only on fixed stacks.
    for key in list(inputs) if len(inputs) > 1 else ():
        if len(key) == 1 and key[0] in outputs and not uncertain:
            returned = min(inputs[key], outputs[key[0]])
            inputs[key] -= int(returned)
            outputs[key[0]] -= returned
    return +inputs, +outputs, uncertain


def yield_scan(records, tags, cfg):
    threshold = Fraction(str(cfg.get("minMultiplier", 2)))
    if threshold <= 1:
        raise ValueError("minMultiplier 必须大于 1")
    groups, edges = defaultdict(dict), defaultdict(dict)
    stats = Counter(parsed=0)
    skipped = Counter()
    for rec in records:
        try:
            inputs, outs, uncertain = balances(rec, tags)
        except (Unsupported, KeyError, TypeError, ValueError):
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
        lo = min(candidates.values())
        for hi in sorted(candidates.values(), reverse=True):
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
    return sorted(rows, key=lambda r: (r["kind"], -r["factor"], r["item"])), {**stats, "skipped": dict(skipped)}
