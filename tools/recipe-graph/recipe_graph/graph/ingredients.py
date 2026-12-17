"""Resolve typed resource predicates without flattening intersection or subtraction."""
PREFIX = {"item": "", "fluid": "fluid:", "chemical": "chem:"}


def members(value, kind, tags):
    if isinstance(value, list):
        if not value:
            raise ValueError
        return frozenset().union(*(members(x, kind, tags) for x in value))
    if isinstance(value, str):
        value = {"tag": value[1:]} if value.startswith("#") else {kind: value}
    if not isinstance(value, dict):
        raise ValueError
    typ = value.get("type")
    if typ == "neoforge:compound" and set(value) == {"type", "children"}:
        if not isinstance(value["children"], list):
            raise ValueError
        return members(value["children"], kind, tags)
    if typ == "neoforge:intersection" and set(value) == {"type", "children"}:
        if not isinstance(value["children"], list) or not value["children"]:
            raise ValueError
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


ITEM_SETS = ("neoforge:intersection", "neoforge:difference", "neoforge:compound")


def item_choices(stack, tags):
    predicate = {k: v for k, v in stack.items() if k != "count"}
    return sorted(members(predicate, "item", tags))
