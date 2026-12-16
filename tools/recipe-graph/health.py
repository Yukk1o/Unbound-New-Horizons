"""Container transfers and single-resource startup checks on the gated graph."""
from collections import deque


def bucket_recipes(fluids):
    """Only explicitly mapped, reusable 1000 mB buckets. Never infer from arbitrary fluids."""
    def slot(x, **extra):
        return {"raw": [x], "alts": [x], "count": 1, **extra}

    for name in sorted(set(fluids)):
        fluid = "fluid:" + name
        bucket = "enderio:fire_water_bucket" if name == "enderio:fluid_fire_water_still" else name + "_bucket"
        for action, inputs, outputs in (
            ("fill", [slot("minecraft:bucket"), slot(fluid, count=1000, unit="mB")], [bucket]),
            ("drain", [slot(bucket)], [fluid, "minecraft:bucket"]),
        ):
            recipe = {"id": "@bucket/" + action + "/" + name, "type": "recipe_graph:" + action,
                      "inputs": inputs, "outputs": outputs, "machineState": "hand", "ok": True}
            if action == "drain":
                recipe["fluidOutputs"] = {fluid: 1000}
            yield recipe


def startup_report(producers, consumers, routes, cycles, targets, probes):
    """Propagate only the delta from one seed. Keep all AND slots and OR choices."""
    def missing(r, extra):
        return [s for s in r["inputs"] if not any(x in routes or x in extra for x in s["alts"])]

    def simulate(seed):
        added = {seed}
        queue = deque([seed])
        restarts = set()
        while queue:
            for r, _ in consumers.get(queue.popleft(), ()):
                if missing(r, added):
                    continue
                for out in r["outputs"]:
                    if out == seed:
                        restarts.add(r["id"])
                    if out not in routes and out not in added:
                        added.add(out)
                        queue.append(out)
        return {"item": seed, "gain": len(added) - 1, "targets": sorted((added - {seed}).intersection(targets)),
                "rebuild": sorted(restarts)}

    closed = []
    for machine, steps in cycles.items():
        group = {step["input"] for step in steps}
        # For every producer, at least one mandatory slot must be internal.
        if all(producers.get(x) and all(any(s["alts"] and group.issuperset(s["alts"])
                                          for s in missing(r, ())) for r in producers[x]) for x in group):
            closed.append(machine)
    trials = [simulate(x) for x in sorted(set(probes) | cycles.keys()) if x not in routes and x in producers]
    return {"targets": {x: x in routes for x in targets}, "closedCycles": sorted(closed),
            "trials": sorted(trials, key=lambda t: -t["gain"])}
