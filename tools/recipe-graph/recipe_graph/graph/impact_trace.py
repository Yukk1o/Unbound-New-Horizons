"""Explain missing resources against a replayed graph without changing reachability."""
from collections import Counter, defaultdict, deque


def blocker_trace(report, roots, recipes, routes, excluded, disabled, anchors):
    producers = defaultdict(list)
    inactive = defaultdict(list)
    for rid, row in sorted(recipes.items()):
        for item in dict.fromkeys(row['outputs']):
            producers[item].append(rid)
    for status, rows in [('disabled', disabled), ('inactive', excluded)]:
        for rid, row in sorted(rows.items()):
            for item in dict.fromkeys(row['outputs']):
                inactive[item].append(dict(recipe=rid, status=status, reason=row.get('blockedReason')))
    solver = report.info['solver']
    drops = set(solver['roots'][2]) | set(solver['roots'][3])
    gaps = report.health.get('inputGaps', {})
    limit = report.limit
    queue, parents = deque(), {}
    counts = Counter()
    nodes, frontier = [], []

    def explain(item, status, **details):
        entry = dict(id=item, status=status, **details)
        if report.offset <= len(frontier) < report.offset + limit:
            path = [item]
            while parents[path[-1]] and len(path) < 32:
                path.append(parents[path[-1]]['item'])
            entry.update(path=path[::-1], truncated=bool(parents[path[-1]]))
        frontier.append(entry)

    def enqueue(item, depth, parent=None):
        if item not in routes and item not in parents:
            parents[item] = parent
            queue.append((item, depth, parent))

    for root in sorted(set(roots)):
        enqueue(root, 0)
    starts = list(parents)
    while queue:
        item, depth, parent = queue.popleft()
        visible = report.offset <= sum(counts.values()) < report.offset + limit
        dimensions = solver['gates'].get(item, []) if item in drops else []
        for dim in sorted(dimensions):
            enqueue(dim, depth + 1, dict(item=item, role='dimension'))
        examples = []
        removed = report.machine_gaps.get(item, report.travel_gaps.get(item, {})).get('removed', [])
        for rid in producers[item]:
            missing = []
            for i, slot in enumerate(recipes[rid]['inputs'], 1):
                choices = slot['alts']
                if not routes.keys().isdisjoint(choices):
                    continue
                role = 'machine' if slot.get('machine') else 'tool' if slot.get('tool') else 'input'
                for value in sorted(choices):
                    enqueue(value, depth + 1, dict(item=item, recipe=rid, slot=i, role=role))
                if not choices:
                    gap = gaps.get(rid, {}).get(str(i), {'reason': 'empty_choices'})
                    explain(item, 'empty_choices', recipe=rid, slot=i, inputGap=gap)
                if visible and len(examples) < limit:
                    detail = dict(slot=i, role=role, raw=slot['raw'][:limit], rawCount=len(slot['raw']),
                                  count=slot.get('count'), unit=slot.get('unit'), choices=len(choices),
                                  examples=sorted(choices)[:limit])
                    if not choices:
                        detail['inputGap'] = gap
                    missing.append(detail)
            if visible and len(examples) < limit:
                examples.append(dict(recipe=rid, missingSlots=missing))
        if item in anchors:
            status = 'mandatory_cycle'
        elif producers[item]:
            status = 'missing_inputs'
        elif dimensions:
            status = 'dimension_gate'
        elif inactive[item]:
            status = 'inactive_only'
        elif removed:
            status = 'removed_source'
        else:
            status = 'no_recorded_source'
        if not producers[item] and not dimensions:
            explain(item, status, removed=removed[:limit], removedCount=len(removed),
                    inactive=inactive[item][:limit], inactiveCount=len(inactive[item]))
        counts[status] += 1
        if visible:
            nodes.append(dict(id=item, label=report.label(item), depth=depth, parent=parent, status=status,
                              removed=removed[:limit], removedCount=len(removed),
                              cycleAnchor=anchors.get(item), producerCount=len(producers[item]), producers=examples,
                              inactiveCount=len(inactive[item]), inactive=inactive[item][:limit],
                              dimensionCount=len(dimensions), dimensions=sorted(dimensions)[:limit]))
    return dict(roots=report.page(starts), counts=dict(counts), frontier=report.page(frontier),
                nodes=dict(total=len(parents), offset=report.offset, rows=nodes))
