"""Conservative same-machine comparisons for typed, unordered resource requirements."""
from collections import Counter, defaultdict

from recipe_graph.extensions import module


def match(left, right):
    # Reassign earlier matches when a later slot has fewer choices.
    owner = {}
    roles = {"cast": "cast", "consumedCast": "cast", "catalyst": "input", "input": "input"}

    def assign(i, seen):
        slot = left[i]
        for j, other in enumerate(right):
            if j in seen or roles[slot.role] != roles[other.role] or slot.choices.isdisjoint(other.choices):
                continue
            seen.add(j)
            if j not in owner or assign(owner[j], seen):
                owner[j] = i
                return True
        return False

    if len(left) != len(right) or not all(assign(i, set()) for i in range(len(left))):
        return
    pairs = sorted((i, j) for j, i in owner.items())
    return [(left[i], right[j]) for i, j in pairs]


def finding(a, b):
    if a.conditions.get("tier") != b.conditions.get("tier"):
        return
    pairs = match(a.slots, b.slots)
    if not pairs:
        return
    counts = [[x.count, y.count] for x, y in pairs]
    if a.outputs == b.outputs and all(x.count == y.count and x.role == y.role for x, y in pairs):
        return
    inputs = [min(x.choices & y.choices, key=lambda k: ("flowing_" in k, k)) for x, y in pairs]
    return {"kind": "conflict", "domain": a.domain, "item": a.outputs[0][0],
            "overlap": "exact" if a.slots == b.slots and a.conditions == b.conditions else "partial",
            "width": 0, "counts": [1, 1], "inputs": inputs,
            "outputs": [list(a.outputs[0]), list(b.outputs[0])],
            "process": {"amounts": counts, "roles": [[x.role, y.role] for x, y in pairs],
                        "results": [a.outputs, b.outputs], "conditions": [a.conditions, b.conditions]}}


def scan(records, tags, enabled, aliases):
    codecs = {name: module(name).conflict_process for name in enabled
              if hasattr(module(name), "conflict_process")}
    parsed, skipped = Counter(), Counter()
    groups, rows = defaultdict(list), []
    for row in sorted(records, key=lambda r: (aliases.get(r["id"], r["id"]), r["id"])):
        for name, codec in codecs.items():
            try:
                process = codec(row["type"], row.get("json") or {}, tags)
                if process is None:
                    continue
                process.finish()
            except (KeyError, AttributeError, TypeError, ValueError, OverflowError):
                skipped[row["type"]] += 1
                break
            parsed[name] += 1
            bucket = groups[process.domain, len(process.slots)]
            for rid, other in bucket:
                if hit := finding(other, process):
                    rows.append(dict(hit, recipes=[rid, row["id"]]))
            bucket.append((row["id"], process))
            break
    return rows, dict(parsed), dict(skipped)
