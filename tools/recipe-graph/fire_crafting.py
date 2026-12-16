"""Ender IO 8.2.14 world fire recipes. A surface is a location, not an inventory stack."""


def attach_fire(rows, records, surfaces):
    sources = {}
    raw = {r["id"]: r["json"] for r in records if r.get("type") == "enderio:fire_crafting"}
    sites = {}
    for row in rows:
        if row["type"] != "enderio:fire_crafting":
            continue
        recipe = raw[row["id"]]
        allowed = recipe.get("dimensions", [])
        bases = recipe.get("base_blocks")
        if not isinstance(allowed, list) or not isinstance(bases, list):
            continue
        locations = []
        for dim, blocks in surfaces.items():
            if allowed and dim not in allowed:
                continue
            for block in blocks:
                if block not in bases:
                    continue
                token = "@surface/" + dim + "/" + block
                dimension = "@dim/" + dim
                locations.append(token)
                sites[token] = {"id": token, "type": "recipe_graph:surface", "machineState": "hand",
                                "inputs": [{"raw": [dimension], "alts": [dimension]}], "outputs": [token]}
        if not locations:
            continue
        triggers = ["minecraft:flint_and_steel", "minecraft:fire_charge", "enderio:fire_water_bucket"]
        row["inputs"].extend([{"raw": locations, "alts": locations},
                              {"raw": triggers, "alts": triggers, "tool": True}])
        outcomes = {}
        for entry in recipe.get("results", []):
            item = entry.get("result", {}).get("id")
            if item in row["outputs"]:
                outcomes[item] = {"chance": entry.get("chance", 1), "min": entry.get("min_count", 1),
                                  "max": entry.get("max_count", 1)}
        row["outputChances"] = {item: d["chance"] for item, d in outcomes.items()}
        row["machineState"] = "hand"
        sources[row["id"]] = {"after": recipe.get("block_after_burning"), "results": outcomes}
    rows.extend(sites.values())
    return sources
