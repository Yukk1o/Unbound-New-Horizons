"""Structural proofs over a recipe hypergraph, independent of gate policy."""
from collections import defaultdict, deque


def components(edges):
    """Iterative Kosaraju. Only return components containing a cycle."""
    back = defaultdict(set)
    for x, targets in edges.items():
        for y in targets:
            back[y].add(x)
    done, order = set(), []
    for start in sorted(edges):
        stack = [(start, False)]
        while stack:
            x, leaving = stack.pop()
            if leaving:
                order.append(x)
            elif x not in done:
                done.add(x)
                stack.append((x, True))
                stack.extend((y, False) for y in edges[x])
    while order:
        start = order.pop()
        if start not in done:
            continue
        group, todo = set(), [start]
        while todo:
            x = todo.pop()
            if x in done:
                done.remove(x)
                group.add(x)
                todo.extend(back[x])
        if len(group) > 1 or start in edges[start]:
            yield group


def witness(edges, start):
    queue, prev = deque([start]), {start: None}
    while queue:
        x = queue.popleft()
        for y in sorted(edges[x]):
            if y == start:
                path = [start]
                while x is not None:
                    path.append(x)
                    x = prev[x]
                return path[::-1]
            if y not in prev:
                prev[y] = x
                queue.append(y)
    raise ValueError("缺少闭环证据")


def dependencies(graph):
    recipes, producers = graph["recipes"], graph["producers"]
    # Unknown producers cannot establish a mandatory dependency.
    possible = {x for x, ids in producers.items() if x not in graph["routes"] and ids
                and not graph.get("mobSources", {}).get(x)
                and all(not recipes[r].get("blockedReason") for r in ids)}
    todo = [possible]
    while todo:
        group = todo.pop()
        evidence = {}
        # Each producer needs at least one mandatory slot entirely inside the
        # group. Remove outside alternatives, then split and recheck each SCC.
        while group:
            evidence = {}
            for x in sorted(group):
                proof = []
                for rid in sorted(producers[x]):
                    slots = [{"slot": i, "machine": bool(slot.get("machine")), "choices": sorted(slot["alts"])}
                             for i, slot in enumerate(recipes[rid]["inputs"], 1)
                             if slot["alts"] and group.issuperset(slot["alts"])]
                    if not slots:
                        break
                    proof.append({"recipe": rid, "slots": slots})
                else:
                    evidence[x] = proof
            if len(evidence) == len(group):
                break
            group = set(evidence)
        if not group:
            continue
        edges = {x: {v for row in rows for slot in row["slots"] for v in slot["choices"]}
                 for x, rows in evidence.items()}
        for part in components(edges):
            if part != group:
                todo.append(part)
                continue
            start = min(group)
            path = witness(edges, start)
            steps = []
            for x, y in zip(path, path[1:]):
                steps.append(next({"output": x, "recipe": row["recipe"], "input": y, **slot}
                                  for row in evidence[x] for slot in row["slots"] if y in slot["choices"]))
            yield dict(kind="dependency", item=start, inputs=evidence, path=path, steps=steps,
                       recipes=sorted({r["recipe"] for rows in evidence.values() for r in rows}))


def required_loop(evidence, anchor, targets):
    """Propagate the absence of a first copy, not the presence of a free seed."""
    if anchor not in evidence:
        return
    depth, proof = {anchor: 0}, {}
    while True:
        added = {}
        for item, rows in evidence.items():
            if item in proof:
                continue
            checks = []
            for row in rows:
                choices = [s for s in row["slots"] if all(x in depth for x in s["choices"])]
                if not choices:
                    break
                slot = min(choices, key=lambda s: (max(depth[x] for x in s["choices"]),
                                                    len(s["choices"]), s["choices"]))
                checks.append({"output": item, "recipe": row["recipe"], **slot})
            else:
                proof[item] = checks
                if item != anchor:
                    added[item] = 1 + max(depth[x] for s in checks for x in s["choices"])
        if not added:
            break
        depth.update(added)
    if anchor not in proof:
        return
    # Keep the mandatory slots for every producer, including every tag choice.
    todo, seen, steps = deque([anchor]), set(), []
    while todo:
        item = todo.popleft()
        if item not in seen:
            seen.add(item)
            steps.extend(proof[item])
            for s in proof[item]:
                todo.extend(s["choices"])
    return {"anchor": anchor, "steps": steps, "targets": sorted(set(targets) & depth.keys())}
