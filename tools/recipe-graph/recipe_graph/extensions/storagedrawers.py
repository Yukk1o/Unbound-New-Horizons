"""Storage Drawers optional integration recipes."""


def input_compatibility(row, record, recipes, tags, registered, mods):
    rid = "storagedrawers:personal_key_cofh"
    if (row["id"] != rid or row["slot"] != 2 or record["type"] != "minecraft:crafting_shapeless"
            or not mods or "storagedrawers" not in mods or "cofh_core" in mods or rid not in registered
            or "cofh_core:crafting/locks" in tags["item"] or any(x.startswith("cofh_core:") for x in registered)):
        return
    body = record["json"]
    result = body.get("result")
    if (isinstance(result, dict) and result.get("id") == rid and body.get("ingredients") == [
            {"item": "storagedrawers:personal_key"}, {"tag": "cofh_core:crafting/locks"}]):
        return "dormant", "CoFH 专用钥匙，模组清单和物品注册表均无 cofh_core，锁标签未收录", None
