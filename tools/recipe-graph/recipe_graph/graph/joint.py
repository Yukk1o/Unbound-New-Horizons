"""Replay independent subsets against the same gated graph, without changing its roots."""
from itertools import combinations

from recipe_graph.graph.mobdrops import build_routes, index_graph


def joint_trial(recipes, roots, routes, candidates, target, goals=()):
    if (not isinstance(candidates, list) or not 1 <= len(candidates) <= 5
            or not all(isinstance(x, str) and x for x in candidates) or len(set(candidates)) != len(candidates)):
        raise ValueError('请指定 1 到 5 个不同的补入资源 ID')
    producers, consumers = index_graph(recipes)
    known = producers.keys() | consumers.keys() | routes.keys()
    if not isinstance(target, str) or target not in known or target in candidates:
        raise ValueError('目标须为图中已知资源，且不能作为补入项')
    for item in candidates:
        if item not in known or item in routes:
            raise ValueError('仅可补入图中已知且不可达的资源 ' + item)
    cases, minimal, obtained = [], [], {}
    for n in range(len(candidates) + 1):
        for subset in combinations(candidates, n):
            selected = set(subset)
            after = build_routes(recipes, consumers, set(roots[0]) | selected, *roots[1:])
            if not n and (after.keys() != routes.keys() or any(after[k][0] != routes[k][0] for k in after)):
                raise RuntimeError('联合试算与原图不一致')
            gained = after.keys() - routes.keys() - selected
            obtained[subset] = gained.intersection(candidates)
            # Enabled recipes may still consume the seed or depend on its derivatives.
            rebuild = {x: sorted({r['id'] for r in producers.get(x, [])
                                  if all(any(a in after for a in s['alts']) for s in r['inputs'])})
                       for x in subset}
            gaps = {x: [{'recipe': r['id'], 'missing': [slot['alts'] for slot in r['inputs']
                         if not any(a in after for a in slot['alts'])]} for r in producers.get(x, [])]
                    for x in subset if not rebuild[x]}
            if target in gained and not any(selected.issuperset(group) for group in minimal):
                minimal.append(list(subset))
            cases.append(dict(seeds=list(subset), gain=len(gained), unlocked=sorted(gained.intersection(goals)),
                              reached=target in after, via=after[target][1] if target in after else None,
                              rebuild=rebuild, gaps=gaps))
    for case in cases:
        case['independent'] = [x for x in case['seeds']
                               if x in obtained[tuple(y for y in case['seeds'] if y != x)]]
    return dict(target=target, candidates=candidates, minimal=minimal, cases=cases,
                scope='宽松图按种类试算，增量排除补入项。再制仅表示配方前置齐备，不保证数量或持续供应。')


def from_report(report, candidates, target):
    solver = report.info.get('solver')
    if not solver:
        raise ValueError('报告缺少求解快照')
    inactive = set(solver['inactive'])
    rows = [{'id': rid, 'inputs': [{'alts': s[0]} for s in row[1]], 'outputs': row[2]}
            for rid, row in report.recipes.items() if rid not in inactive]
    phases = report.info.get('phases', {})
    return joint_trial(rows, [*solver['roots'], solver['gates']], {k: (phases.get(k),) for k in report.routes},
                       candidates, target, report.health.get('targets', {}))
