"""Replay a selected witness against one inventory, without modifying reachability."""
from collections import Counter

from recipe_graph.checks.yield_check import Unsupported, balances
from recipe_graph.graph.quantities import positive


def batch_lookup(records, tags, *, enabled=None):
    """Reuse serializer-aware counts, keeping returned stacks for the first batch."""
    source = {r["id"]: r for r in records}
    cache = {}

    def lookup(rid):
        if rid not in cache:
            try:
                inputs, outputs, uncertain = balances(source[rid], tags, gross=True, enabled=enabled)
                cache[rid] = None if uncertain else (inputs, {x: int(n) for x, n in outputs.items()})
            except (Unsupported, KeyError, ValueError, TypeError):
                cache[rid] = None
        return cache[rid]
    return lookup


def simulate_inventory(tasks, path, recipes, stock=None, lookup=None, preferred=None, drop_counts=None):
    """Reserve all objectives together. A deficit describes this witness only."""
    stock = stock or {}
    drops, salvage, material, conditional = {}, {}, {}, set()
    left, required, shortage = Counter(stock), Counter(), Counter()
    runs, external, retained = Counter(), Counter(), Counter()
    unknown, missing, visiting = set(), Counter(), set()
    for task in tasks:
        if task.get("type") == "dimension":
            if "@dim/" + str(task.get("value")) not in path:
                unknown.add("@dim/" + str(task.get("value")))
            continue
        options = [x for x in task.get("members", []) if x in path or x in stock]
        if not options:
            missing[task.get("item") or task.get("type", "?")] += task.get("count") or 1
            continue
        n = task.get("count") or 1
        item = max(options, key=lambda x: (x == preferred, left[x] - required[x] >= n, left[x] - required[x]))
        required[item] += n
        if task.get("components") and not task.get("item", "").startswith("#"):
            unknown.add(item)

    def consume(item, count):
        used = min(left[item], count)
        left[item] -= used
        count -= used
        if not count:
            return
        step = path.get(item, {})
        rid = step.get("recipe")
        if item in visiting:
            unknown.add(item)
            return
        if not rid:
            mob = next(iter(step.get("mobs", [])), None)
            entries = (drop_counts or {}).get(mob, {}).get(item)
            if entries:
                drops[item] = dict(mob=mob, dimension=step.get("dimension"), entries=entries)
                conditional.add(item)
                for token in step["inputs"]:
                    reserve({token: 1})
            elif step.get("travel") or mob or step.get("harvest") or step.get("dimension"):
                unknown.add(item)
            if item in stock:
                shortage[item] += count
            elif not item.startswith("@dim/"):
                external[item] += count
            return
        r = recipes.get(rid)
        chosen = step["inputs"]
        if not r or len(chosen) != len(r["inputs"]) or r.get("outputChances", {}).get(item, 1) < 1:
            unknown.add(rid)
            return
        costs, equipment, basket = Counter(), Counter(), Counter()
        for slot, x in zip(r["inputs"], chosen):
            amount = slot.get("count") if slot.get("count") is not None else 1
            if "countByInput" in slot:
                amount = slot["countByInput"].get(x)
                if positive(amount):
                    material[rid] = dict(input=x, perBatch=amount, cost=r.get("materialCost"))
                    conditional.add(rid)
            if not positive(amount) or x not in slot["alts"]:
                unknown.add(rid)
                return
            if slot.get("machine") or slot.get("tool") or x.startswith("@dim/"):
                equipment[x] = max(equipment[x], amount)
            else:
                costs[x] += amount
                basket[tuple(sorted(set(slot["alts"])))] += amount
        if r.get("type") == "recipe_graph:salvage" and not costs and positive(r.get("blockYield")):
            external[item] += count
            info = r["mining"]
            amount = r["blockYield"]
            salvage[item] = dict(block=info["block"], dimension=info["dimension"], perBlock=amount,
                                 blocks=(external[item] + amount - 1) // amount)
            conditional.add(rid)
            visiting.add(item)
            reserve(equipment)
            visiting.remove(item)
            return
        if r.get("type") == "recipe_graph:mine" and not costs:
            # Count resources to acquire, never infer a number of blocks to break.
            external[item] += count
            visiting.add(item)
            reserve(equipment)
            visiting.remove(item)
            return
        batch = lookup(rid) if lookup else None
        if batch and basket == batch[0] and set(batch[1]) <= set(r["outputs"]):
            outputs = batch[1]
        elif r.get("type") == "recipe_graph:build":
            outputs = {item: 1}
        elif r.get("rawOutputs") and len(r["rawOutputs"]) == 1 and positive(r.get("outputCount")):
            # A tag result is one stack, never one of each member.
            conditional.add(rid)
            outputs = {item: r["outputCount"]}
        elif len(r["outputs"]) == 1 and positive(r.get("outputCount")) and not r.get("outputChances"):
            outputs = {item: r["outputCount"]}
        else:
            unknown.add(rid)
            return
        if not positive(outputs.get(item)) or item in costs:
            unknown.add(rid)
            return
        times = (count + outputs[item] - 1) // outputs[item]
        visiting.add(item)
        reserve(equipment)
        # Returned molds must exist before the first operation. Credit their
        # return only to later batches and keep the last return in inventory.
        returned = {x: min(n, outputs.get(x, 0)) for x, n in costs.items()}
        for x, n in costs.items():
            consume(x, times * n - (times - 1) * returned[x])
        visiting.remove(item)
        runs[rid] += times
        for x, n in outputs.items():
            left[x] += times * n - (times - 1) * returned.get(x, 0)
        left[item] -= count

    def reserve(equipment):
        for x, n in equipment.items():
            if n > retained[x]:
                consume(x, n - retained[x])
                retained[x] = n

    for x, n in required.items():
        consume(x, n)
    status = ("unknown" if unknown else "short" if shortage or missing else
              "conditional" if external or conditional else "covered")
    return dict(status=status, required=dict(required), initial=dict(stock), remaining=dict(+left),
                shortage=dict(shortage), external=dict(external), retained=dict(retained),
                batches=dict(runs), unknown=sorted(unknown), missing=dict(missing), drops=drops,
                salvage=salvage, materials=material, conditional=sorted(conditional))
