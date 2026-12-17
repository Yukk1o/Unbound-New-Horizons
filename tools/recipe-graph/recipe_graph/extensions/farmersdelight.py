TOOL_FIELDS = {"farmersdelight:cutting": {"tool"}}


def reshape(kind, raw):
    if kind != "farmersdelight:cutting":
        return raw
    tool = raw.get("tool")
    if isinstance(tool, dict) and tool.get("type") == "neoforge:compound" and tool.get("fabric:type") == "fabric:any":
        tool = tool.get("ingredients")
    if isinstance(tool, dict) and tool.get("type") == "farmersdelight:item_ability":
        tool = [tool]
    if isinstance(tool, list):
        # Capability-only tools need runtime evidence. Keep the explicit alternatives.
        options = [v for v in tool if not isinstance(v, dict) or v.get("type") != "farmersdelight:item_ability"]
        return {**raw, "tool": {"type": "neoforge:compound", "children": options}}
    return raw


def balance(typ, raw, add):
    if typ == "farmersdelight:cutting":
        for obj in raw["ingredients"]:
            add(obj)
        for obj in raw["result"]:
            add(obj, True)
    else:
        return False
    return True
