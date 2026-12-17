"""Typed machine process and quantities shared by codecs and audits."""
from collections import Counter
from dataclasses import dataclass
from typing import Callable

from recipe_graph.graph.ingredients import members


@dataclass(frozen=True)
class MachineProbe:
    """Only the owning mod knows which machine observations prove completion."""
    handler: str
    method: str
    label: str
    mode: str
    completed: Callable[[dict], bool]
    materials: frozenset[str]
    cached_trials: bool = False

    def supports(self, row):
        process = row["process"]
        return (row["overlap"] == "exact"
                and all(role == ["input", "input"] for role in process["roles"])
                and all(("fluid" if x.startswith("fluid:") else "chem" if x.startswith("chem:") else "item")
                        in self.materials for x in row["inputs"])
                and not any("tier" in c for c in process["conditions"]))


def positive(n):
    if type(n) not in (int, float) or n <= 0 or int(n) != n:
        raise ValueError
    return int(n)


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
