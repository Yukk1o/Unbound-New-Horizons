"""Container transfers and single-resource startup checks on the gated graph."""
from collections import defaultdict, deque


def upgrade_recipes(doc, enabled):
    """Only accept observed conversions from the paired runtime export."""
    meta = doc.get('meta', {})
    probe = doc.get('interactions', {}).get('server', {})
    digest = meta.get('probeSnapshot')
    bound = meta.get('source') == 'runtime' and digest and digest == probe.get('codecSnapshot')
    items = set(doc.get('registeredItems', []))
    trials, recipes = [], []
    for mod in enabled.values():
        if not hasattr(mod, 'upgrade_trials'):
            continue
        for trial in mod.upgrade_trials(probe):
            trials.append(trial)
            if not trial['verified']:
                trial['excluded'] = '实测未通过'
            elif not bound:
                trial['excluded'] = '缺少同次运行时快照校验'
            elif not items.issuperset([trial['target'], *trial['inputs']]):
                trial['excluded'] = '注册表未覆盖所有物品'
            else:
                block, installer, tool = trial['inputs']
                trial['recipe'] = '@upgrade/' + trial['target']
                recipes.append(dict(id=trial['recipe'], type='recipe_graph:upgrade', machineState='hand',
                                    inputs=[dict(alts=[x], raw=[x], count=1) for x in (block, installer)] +
                                           [dict(alts=[tool], raw=[tool], tool=True)],
                                    outputs=[trial['target']], ok=True))
    return recipes, trials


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


def startup_report(producers, consumers, routes, cycles, targets, probes, gates=None):
    """Propagate only the delta from one seed. Keep all AND slots and OR choices."""
    drops = defaultdict(list)
    for item, dims in sorted((gates or {}).items()):
        if item not in routes:
            for dim in dims:
                drops[dim].append(item)
    watched = set(probes) | set(targets)

    def missing(r, extra):
        return [s for s in r["inputs"] if not any(x in routes or x in extra for x in s["alts"])]

    def simulate(seed):
        added = {seed}
        queue = deque([seed])
        restarts = set()
        unlocked = []

        def unlock(out, recipe):
            if out not in routes and out not in added:
                added.add(out)
                queue.append(out)
                if len(unlocked) < 8 or out in watched:
                    unlocked.append({"item": out, "recipe": recipe})

        while queue:
            item = queue.popleft()
            for drop in drops.get(item, ()):
                unlock(drop, None)
            for r, _ in consumers.get(item, ()):
                if missing(r, added):
                    continue
                for out in r["outputs"]:
                    if out == seed:
                        restarts.add(r["id"])
                    unlock(out, r["id"])
        return {"item": seed, "gain": len(added) - 1, "targets": sorted((added - {seed}).intersection(targets)),
                "rebuild": sorted(restarts), "examples": unlocked}

    closed = []
    for machine, steps in cycles.items():
        group = {step["input"] for step in steps}
        # For every producer, at least one mandatory slot must be internal.
        if all(producers.get(x) and all(any(s["alts"] and group.issuperset(s["alts"])
                                          for s in missing(r, ())) for r in producers[x]) for x in group):
            closed.append(machine)
    trials = [simulate(x) for x in sorted(set(probes) | cycles.keys())
              if x not in routes and (x in producers or x in consumers or x in drops)]
    return {"targets": {x: x in routes for x in targets}, "closedCycles": sorted(closed),
            "trials": sorted(trials, key=lambda t: -t["gain"])}
