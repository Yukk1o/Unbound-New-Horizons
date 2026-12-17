"""Search active dependency groups by cardinality, one bit per independent scenario."""
from collections import defaultdict, deque
from itertools import combinations, islice
from math import comb

from recipe_graph.graph.mobdrops import build_routes, index_graph


def _rules(rows, roots, known, members):
    # Restrict propagation to missing prerequisites for the target and seed rebuilds.
    by_output = defaultdict(list)
    for row in rows:
        needed = [s['alts'] for s in row['inputs'] if known.isdisjoint(s['alts'])]
        if needed and all(needed):
            for x in row['outputs']:
                if x not in known:
                    by_output[x].append(needed)
    for x in set(roots[2]) | set(roots[3]):
        if x not in known and roots[4].get(x):
            by_output[x].append([roots[4][x]])
    todo, seen, uses = list(members), set(), defaultdict(list)
    while todo:
        x = todo.pop()
        if x in seen:
            continue
        seen.add(x)
        for slots in by_output[x]:
            for i, slot in enumerate(slots):
                for item in slot:
                    uses[item].append((x, slots, i))
                    todo.append(item)
    return uses


def _batch(uses, batch, target, masks=None):
    # OR across choices, AND across required slots. Only propagate newly reachable bits.
    if masks is None:
        masks = defaultdict(int)
    for i, seeds in enumerate(batch):
        bit = 1 << i
        for seed in seeds:
            masks[seed] |= bit
    pending = dict(masks)
    queue = deque(pending)
    while queue:
        item = queue.popleft()
        delta = pending.pop(item)
        for out, slots, changed in uses[item]:
            bits = delta & ~masks[out]
            if not bits:
                continue
            for j, slot in enumerate(slots):
                if j != changed:
                    available = 0
                    for x in slot:
                        available |= masks[x]
                    bits &= available
                    if not bits:
                        break
            if bits:
                masks[out] |= bits
                if out not in pending:
                    queue.append(out)
                pending[out] = pending.get(out, 0) | bits
    return masks[target]


def search(rows, roots, phases, members, target, pool='machines', depth=4, budget=300000):
    if pool not in ('machines', 'items') or type(depth) is not int or not 1 <= depth <= 5:
        raise ValueError('候选范围为 machines 或 items，搜索深度为 1 到 5')
    if target not in members or target in phases:
        raise ValueError('目标不属于当前未解锁的依赖组')
    producers, consumers = index_graph(rows)
    start = build_routes(rows, consumers, *roots)
    if start.keys() != phases.keys() or any(route[0] != phases[x] for x, route in start.items()):
        raise RuntimeError('启动搜索与原图不一致')
    machines = {x for r in rows for s in r['inputs'] if s.get('machine') for x in s['alts']}
    candidates = sorted(x for x in members if x != target and x in producers and x not in start
                        and not x.startswith(('@', 'fluid:', 'chem:', '#')) and (pool == 'items' or x in machines))
    uses = _rules(rows, roots, start.keys(), members)
    result = dict(target=target, pool=pool, candidates=candidates, depth=depth, tested=0,
                  truncated=False, minimum=None, count=0, plans=[], missingRebuild=[], examples=[])
    for n in range(1, min(depth, len(candidates)) + 1):
        groups = combinations(candidates, n)
        remaining = comb(len(candidates), n)
        while remaining:
            size = min(remaining, budget - result['tested'], 16384)
            if size <= 0:
                result['truncated'] = True
                return result
            batch = list(islice(groups, size))
            remaining -= size
            result['tested'] += size
            masks = defaultdict(int)
            hits = _batch(uses, batch, target, masks)
            if hits:
                result['minimum'] = n
                result['count'] += hits.bit_count()
            while hits and len(result['plans']) < 1024:
                bit = hits & -hits
                seeds = batch[bit.bit_length() - 1]
                hits ^= bit
                result['plans'].append(list(seeds))
                missing = [x for x in seeds if not any(all(
                    any(a in start or masks[a] & bit for a in s['alts']) for s in r['inputs'])
                    for r in producers[x])]
                result['missingRebuild'].append(missing)
                if len(result['examples']) >= 5:
                    continue
                after = build_routes(rows, consumers, set(roots[0]).union(seeds), *roots[1:])
                if target not in after:
                    raise RuntimeError('启动方案未通过独立复算')
                rebuild = {x: sorted(r['id'] for r in producers[x] if all(
                    any(a in after for a in s['alts']) for s in r['inputs'])) for x in seeds}
                if missing != [x for x in seeds if not rebuild[x]]:
                    raise RuntimeError('再制条件未通过独立复算')
                result['examples'].append(dict(seeds=list(seeds), via=after[target][1], rebuild=rebuild,
                                               gain=len(after.keys() - phases.keys() - set(seeds))))
        if result['minimum']:
            break
    return result


def from_report(report, target, pool='machines', depth=4):
    solver = report.info.get('solver')
    group = next((xs for xs in report.quests.get('cycleMembers', {}).values() if target in xs), None)
    if not solver or not group:
        raise ValueError('报告缺少求解快照或目标不在活动循环组中')
    inactive = set(solver['inactive'])
    rows = [dict(id=k, inputs=[dict(alts=s[0], machine=s[4]) for s in r[1]], outputs=r[2])
            for k, r in report.recipes.items() if k not in inactive]
    phases = {x: report.info.get('phases', {}).get(x) for x in report.routes}
    return search(rows, [*solver['roots'], solver['gates']], phases, group, target, pool, depth)
