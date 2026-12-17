"""Resolve typed resource predicates without flattening intersection or subtraction."""
PREFIX = {"item": "", "fluid": "fluid:", "chemical": "chem:"}


class EmptyPredicate(ValueError):
    """The predicate is understood, but no registered resource satisfies it."""


def members(value, kind, tags):
    # A disjoint branch inside a union is legal. Only the final slot must be nonempty.
    choices = _members(value, kind, tags)
    if not choices:
        raise EmptyPredicate
    return choices


def _members(value, kind, tags):
    if isinstance(value, list):
        if not value:
            raise ValueError
        return frozenset().union(*(_members(x, kind, tags) for x in value))
    if isinstance(value, str):
        value = {"tag": value[1:]} if value.startswith("#") else {kind: value}
    if not isinstance(value, dict):
        raise ValueError
    typ = value.get("type")
    if typ == "neoforge:compound" and set(value) == {"type", "children"}:
        if not isinstance(value["children"], list):
            raise ValueError
        return _members(value["children"], kind, tags)
    if typ == "neoforge:intersection" and set(value) == {"type", "children"}:
        if not isinstance(value["children"], list) or not value["children"]:
            raise ValueError
        choices = frozenset.intersection(*(_members(x, kind, tags) for x in value["children"]))
    elif typ == "neoforge:difference" and set(value) == {"type", "base", "subtracted"}:
        choices = _members(value["base"], kind, tags) - _members(value["subtracted"], kind, tags)
    elif set(value) == {"tag"}:
        choices = tags[kind][value["tag"]]
    elif set(value) in ({kind}, {"id"}):
        choices = [next(iter(value.values()))]
    else:
        raise ValueError
    if not isinstance(choices, (tuple, list, set, frozenset)) or any(
            not isinstance(x, str) or not x or x.startswith("#") for x in choices):
        raise ValueError
    if typ:
        return choices
    return frozenset(PREFIX[kind] + x for x in choices)


ITEM_SETS = ("neoforge:intersection", "neoforge:difference", "neoforge:compound")


def item_choices(stack, tags):
    predicate = {k: v for k, v in stack.items() if k != "count"} if isinstance(stack, dict) else stack
    return sorted(members(predicate, "item", tags))
