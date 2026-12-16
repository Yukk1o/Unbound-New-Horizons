"""Quantity fields read by the 1.21.1 serializers. Never mutate the source export."""


def positive(value):
    return type(value) is int and value > 0


def effective(record, warnings=None):
    raw = record.get("json")
    if not isinstance(raw, dict) or record.get("layer") == "runtime":
        return raw
    kind = record.get("type")

    def warn(path, resource, declared, amount, chance=1):
        if warnings is not None and declared != amount:
            warnings.append(dict(id=record["id"], type=kind, field=path, resource=resource,
                                 declared=declared, effective=amount, chance=chance))

    if kind == "minecraft:stonecutting" and positive(raw.get("count")):
        result = raw.get("result")
        if isinstance(result, dict) and isinstance(result.get("id"), str) and positive(result.get("count", 1)):
            count = result.get("count", 1)
            warn("count", result["id"], raw["count"], count)
            return {**{k: v for k, v in raw.items() if k != "count"}, "result": dict(result, count=count)}
    if kind == "immersiveengineering:crusher" and isinstance(raw.get("secondaries"), list):
        # A plain item predicate has no size. Sized predicates wrap basePredicate instead.
        entries = list(raw["secondaries"])
        for i, entry in enumerate(entries):
            out = entry.get("output") if isinstance(entry, dict) else None
            if (isinstance(out, dict) and set(out) == {"item", "count"}
                    and isinstance(out["item"], str) and positive(out["count"])):
                warn(f"secondaries[{i}].output.count", out["item"], out["count"], 1, entry.get("chance", 1))
                entries[i] = dict(entry, output={"item": out["item"]})
        return dict(raw, secondaries=entries)
    if kind == "mekanism:metallurgic_infusing":
        item = raw.get("item_input")
        if (isinstance(item, dict) and positive(item.get("amount")) and positive(item.get("count", 1))
                and isinstance(item.get("tag") or item.get("item"), str)):
            count = item.get("count", 1)
            resource = "#" + item["tag"] if isinstance(item.get("tag"), str) else item["item"]
            warn("item_input.amount", resource, item["amount"], count)
            stack = {k: v for k, v in item.items() if k != "amount"}
            return dict(raw, item_input=dict(stack, count=count))
    return raw
