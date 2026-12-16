"""Conservative same-machine comparisons for typed, unordered resource requirements."""
from collections import Counter, defaultdict
from dataclasses import dataclass

from recipe_graph.extensions import module

PREFIX = {"item": "", "fluid": "fluid:", "chemical": "chem:"}


def positive(n):
    if type(n) not in (int, float) or n <= 0 or int(n) != n:
        raise ValueError
    return int(n)


def members(value, kind, tags):
    if isinstance(value, list):
        if not value:
            raise ValueError
        return frozenset().union(*(members(x, kind, tags) for x in value))
    if isinstance(value, str):
        value = {"tag": value[1:]} if value.startswith("#") else {kind: value}
    typ = value.get("type")
    if typ == "neoforge:intersection" and set(value) == {"type", "children"}:
        choices = frozenset.intersection(*(members(x, kind, tags) for x in value["children"]))
    elif typ == "neoforge:difference" and set(value) == {"type", "base", "subtracted"}:
        choices = members(value["base"], kind, tags) - members(value["subtracted"], kind, tags)
    elif set(value) == {"tag"}:
        choices = tags[kind][value["tag"]]
    elif set(value) in ({kind}, {"id"}):
        choices = [next(iter(value.values()))]
    else:
        raise ValueError
    if not choices or isinstance(choices, str) or any(
            not isinstance(x, str) or not x or x.startswith("#") for x in choices):
        raise ValueError
    if typ:
        return choices
    return frozenset(PREFIX[kind] + x for x in choices)


@dataclass(frozen=True)
class Slot:
    choices: frozenset
    count: int
    role: str


class Process:
    def __init__(self, domain, tags, **conditions):
        self.domain = domain
        self.tags = tags
        self.conditions = conditions
        self.slots = []
        self.outputs = []

    def add(self, value, kind="item", *, amount=None, role="input", output=False):
        key = "count" if kind == "item" else "amount"
        if isinstance(value, dict) and key in value:
            value = dict(value)
            number = value.pop(key)
            if amount is not None and number != amount:
                raise ValueError
            amount = number
        count = positive(amount if amount is not None else (1 if kind == "item" else None))
        choices = members(value, kind, self.tags)
        if output:
            if len(choices) == 1:
                name = next(iter(choices))
            elif isinstance(value, dict) and "tag" in value:
                name = "#" + kind + ":" + value["tag"]
            else:
                raise ValueError
            self.outputs.append((name, count))
        else:
            self.slots.append(Slot(choices, count, role))

    def finish(self):
        if not self.outputs or not self.slots:
            raise ValueError
        totals = Counter()
        for slot in self.slots:
            totals[slot.choices, slot.role] += slot.count
        self.slots = [Slot(choices, count, role) for (choices, role), count in totals.items()]
        self.slots.sort(key=lambda s: (s.role, sorted(s.choices), s.count))
        self.outputs.sort()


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
