def wood_ingredient(obj):
    """Moonlight keeps the oak template in JSON, even on the live server."""
    inner = obj.get("ingredient")
    target = obj.get("to")
    if (obj.get("block_type") != "minecraft:wood_type" or obj.get("from") != "minecraft:oak"
            or not isinstance(target, str) or ":" not in target or not isinstance(inner, dict)):
        return inner
    if inner.get("item") == "minecraft:oak_boat" and target == "minecraft:bamboo":
        return {**inner, "item": "minecraft:bamboo_raft"}
    if inner.get("item") in ("minecraft:oak_boat", "minecraft:oak_sign"):
        return {**inner, "item": target + inner["item"][len("minecraft:oak"):]}
    return inner


def balance_stack(obj, kind):
    if obj["type"] == "moonlight:block_type_swap":
        return wood_ingredient(obj), kind


INGREDIENT_DECODERS = {"moonlight:block_type_swap": wood_ingredient}
