"""MBD2 uses the machine's own type ID inside the recipe serializer."""
from recipe_graph.checks.process_conflicts import Process, positive


def conflict_process(kind, raw, tags):
    if not isinstance(raw.get("inputs"), dict) or "duration" not in raw or "priority" not in raw:
        return
    machine = raw.get("type", kind)
    if (not isinstance(machine, str) or not machine or machine == "mbd2:mbd_recipe_serializer"
            or kind not in (machine, "mbd2:mbd_recipe_serializer")):
        raise ValueError
    if raw.keys() - {"id", "type", "duration", "priority", "inputs", "outputs", "isXEIHidden",
                     "data", "neoforge:conditions"}:
        raise ValueError
    data = raw.get("data", {})
    if data.keys() - {"htr_tier"}:
        raise ValueError
    process = Process("mbd2:" + machine, tags, priority=raw["priority"])
    if "htr_tier" in data:
        process.conditions["tier"] = positive(data["htr_tier"])
    for side in ("inputs", "outputs"):
        for channel, stacks in raw[side].items():
            for stack in stacks:
                if stack.keys() - {"content", "chance", "perTick"}:
                    raise ValueError
                chance = stack.get("chance", 1)
                if channel == "forge_energy":
                    if side != "inputs" or not stack.get("perTick") or chance != 1:
                        raise ValueError
                    process.conditions["fePerTick"] = positive(stack["content"])
                    continue
                resource = {"item": "item", "fluid": "fluid", "mek_chemical": "chemical"}[channel]
                if stack.get("perTick") or chance not in (0, 1) or (side == "outputs" and not chance):
                    raise ValueError
                process.add(stack["content"], resource, role="input" if chance else "catalyst",
                            output=side == "outputs")
    return process
