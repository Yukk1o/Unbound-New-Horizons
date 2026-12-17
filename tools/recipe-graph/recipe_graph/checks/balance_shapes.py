"""Shared crafting layouts for yield accounting."""
from collections import Counter


class Unsupported(Exception):
    """The recipe cannot be accounted for without guessing quantities."""


def shaped(raw, add):
    for symbol, times in Counter("".join(raw["pattern"])).items():
        if symbol != " ":
            add(raw["key"][symbol], repeat=times)
    add(raw["result"], True)


def shapeless(raw, add):
    if any("fluid" in k and raw[k] for k in raw):
        raise Unsupported
    for obj in raw["ingredients"]:
        add(obj)
    for obj in raw.get("item_results", [raw.get("result")]):
        add(obj, True)
