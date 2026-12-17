"""Separate observed operations, reachability and unresolved machine prerequisites."""
from collections import Counter


def summarize(doc, mining, machines, producers, consumers, routes, mob_items, operations=None):
    observations, skipped = {}, {}
    for provider, entries in (operations or {}).items():
        for item, entry in entries.items():
            observations.setdefault(item, []).append(dict(entry, provider=provider))
    for provider, info in mining.get("extensions", {}).items():
        if info.get("skip"):
            skipped[provider] = info["skip"]
        for item, entry in info.get("evidence", {}).items():
            observations.setdefault(item, []).append(dict(entry, provider=provider))

    # A removed workbench recipe alone does not rule out an alternative machine source.
    gaps = {}
    for machine in machines.get("withoutRecipe", ()):
        removals = doc.get("removedOutputs", {}).get(machine)
        if not removals or machine in routes or producers.get(machine) or mob_items.get(machine):
            continue
        affected = {}
        for recipe, i in consumers.get(machine, ()):
            slot = recipe["inputs"][i]
            if not slot.get("machine") or slot["alts"] != [machine]:
                continue
            for item in recipe["outputs"]:
                if item in routes or mob_items.get(item):
                    continue
                if all(not row.get("blockedReason") and any(s.get("machine") and s["alts"] == [machine]
                                                           for s in row["inputs"])
                       for row in producers[item]):
                    affected.setdefault(item, []).append(recipe["id"])
        gaps[machine] = {"removed": removals, "dependentOutputs": affected}
    travel = {}
    for item, removed in doc.get("removedOutputs", {}).items():
        if not removed or item in routes or producers.get(item) or mob_items.get(item):
            continue
        destinations = sorted({output for row, i in consumers.get(item, ())
                               if row["id"].startswith("@travel/") and row["inputs"][i]["alts"] == [item]
                               for output in row["outputs"] if output not in routes})
        if destinations:
            travel[item] = {"removed": removed, "destinations": destinations}
    statuses = {}
    for x in set(producers) | set(consumers) | set(routes) | set(observations) | set(gaps):
        if x in routes:
            status = "REACHABLE" if routes[x][0] == 0 else "CONDITIONAL"
        elif (any(e["status"] == "UNSUPPORTED" for e in observations.get(x, ())) or
              (producers.get(x) and all(r.get("blockedReason") for r in producers[x]))):
            status = "UNSUPPORTED"
        else:
            status = "UNRESOLVED"
        statuses[x] = status
    return {"skipped": skipped, "counts": dict(Counter(statuses.values())), "observations": observations,
            "removedMachines": gaps, "removedTravel": travel, "statuses": statuses}
