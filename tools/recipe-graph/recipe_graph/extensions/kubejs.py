"""Crafting serializers in raw KubeJS exports and the corresponding grid types."""
CRAFT = {"kubejs:shaped": "minecraft:crafting_shaped", "kubejs:shapeless": "minecraft:crafting_shapeless"}
FIELDS = {"id", "type", "category", "group", "show_notification", "result", "neoforge:conditions",
          "fabric:load_conditions", "neoforge:load_conditions"}


def crafting_type(kind):
    return CRAFT.get(kind, kind)


def dynamic(record):
    if record.get("craftActions"):
        return True
    kind = record.get("type")
    if kind not in CRAFT:
        return False
    raw = record.get("json")
    layout = {"pattern", "key"} if kind == "kubejs:shaped" else {"ingredients"}
    return not isinstance(raw, dict) or bool(raw.keys() - FIELDS - layout)
