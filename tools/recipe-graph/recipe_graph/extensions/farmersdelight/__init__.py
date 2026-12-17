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


def codec(kind, body):
    if kind == 'farmersdelight:cooking':
        body.setdefault('cookingtime', 200)
    if kind == 'farmersdelight:cutting':
        tool = body.get('tool')
        if (isinstance(tool, dict) and tool.get('type') == 'neoforge:compound'
                and set(tool) <= {'type', 'ingredients', 'fabric:type'} and isinstance(tool.get('ingredients'), list)):
            body['tool'] = [{k: v for k, v in x.items() if k != 'fabric:type'} if isinstance(x, dict) else x
                            for x in tool['ingredients']]
    if kind == 'farmersdelight:cooking':
        stack = body.get('container')
        if isinstance(stack, dict) and 'id' in stack and 'amount' not in stack:
            body['container'] = {'count': 1, **stack}
