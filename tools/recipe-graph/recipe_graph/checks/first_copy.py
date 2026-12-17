"""First-copy evidence for configured probes. Never change roots or gate identities."""
from recipe_graph.paths import REPO_ROOT


def references(origin, item):
    # A literal occurrence is a search hint, not the location of a generated recipe.
    if not origin or not origin.startswith('server_scripts/') or not origin.endswith('.js'):
        return []
    root = (REPO_ROOT / 'kubejs/server_scripts').resolve()
    path = (root.parent / origin).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        return []
    return [i for i, line in enumerate(path.read_text('utf-8-sig').splitlines(), 1)
            if item in line and not line.lstrip().startswith('//')][:8]


def required_probes(graph, inactive, probes):
    """Propagate only dependencies shared by every active recipe and every slot alternative."""
    routes = graph['routes']
    required = {item: {item} for item in probes if item not in routes}
    pending = {item: [graph['recipes'][rid]['inputs'] for rid in ids if rid not in inactive]
               for item, ids in graph['producers'].items() if item not in routes}
    changed = True
    while changed:
        changed = False
        for item, recipes in pending.items():
            common = None
            for slots in recipes:
                needs = set()
                for slot in slots:
                    choices = slot['alts']
                    if choices and all(x in required for x in choices):
                        needs.update(set.intersection(*(required[x] for x in choices)))
                common = needs if common is None else common & needs
                if not common:
                    break
            if common and not common.issubset(required.get(item, ())):
                required.setdefault(item, set()).update(common)
                changed = True
    return required


def collect(graph, quests):
    health = graph.get('health', {})
    server = health.get('interactions', {}).get('server', {})
    loot, result = server.get('loot', {}), server.get('result', {})
    trials = {r['item']: r for r in health.get('trials', [])}
    inactive = set(graph.get('solver', {}).get('inactive', []))
    routes = graph['routes']
    checks = {}
    dependencies = required_probes(graph, inactive, health.get('firstProbes', []))
    for item in health.get('firstProbes', []):
        sources, must = [], []
        for rid in sorted(graph['producers'].get(item, [])):
            recipe = graph['recipes'][rid]
            origin = graph.get('origins', {}).get(recipe.get('source', rid), {}).get('file')
            missing = [{'slot': i, 'machine': bool(s.get('machine')), 'choices': sorted(set(s['alts'])),
                        'raw': s.get('raw', [])} for i, s in enumerate(recipe['inputs'], 1)
                       if not any(x in routes for x in s['alts'])]
            sources.append(dict(recipe=rid, type=recipe['type'], origin=origin, literalLines=references(origin, item),
                                missing=missing, inactive=rid in inactive))
            if rid not in inactive:
                must.append({s['choices'][0] for s in missing if len(s['choices']) == 1})
        status = health.get('evidence', {}).get('statuses', {}).get(item)
        checks[item] = dict(
            status='ESCAPABLE' if item in routes else 'UNSUPPORTED' if status == 'UNSUPPORTED' or not must else 'UNRESOLVED',
            route=routes.get(item), trial=trials.get(item), sources=sources,
            upstreamProbes=sorted(dependencies.get(item, set()) - {item} - (set.intersection(*must) if must else set())),
            commonMissing=sorted(set.intersection(*must)) if must else [],
            rewards=[qid for qid, q in quests['book']['quests'].items()
                     if any(r.get('item') == item for r in q.get('rewards', []))],
            mobs=sorted(graph.get('mobSources', {}).get(item, [])),
            loot=([r for r in loot.get('hits', []) + result.get('tagHits', []) if r['item'] == item]
                  if item in server.get('targets', []) and loot.get('checked') else None),
            trades=([r for r in server['trades']['offers'] if r['result'][0] == item]
                    if server.get('trades', {}).get('complete') else None),
            crafts=[r for r in server.get('firstCrafts', []) if r['target'] == item])
    return checks


def describe(checks):
    if not checks:
        return []
    lines = ['### 首件来源核对', '', '按当前图检查全部启用配方。补入试算排除补入项，不计消耗。试配只验证给定原料。行号为脚本中物品 ID 的引用位置。', '']
    for item, check in checks.items():
        trial = check['trial']
        gain = f" · 补入后另解锁 {trial['gain']} 项" if trial else ''
        lines.append(f"- `{item}` · {check['status']}{gain}")
        if check['commonMissing']:
            lines.append('  - 各路线共同缺少 ' + '、'.join(check['commonMissing']))
        if check.get('upstreamProbes'):
            lines.append('  - 所有启用路线还需经过的上游核对项 ' + '、'.join(check['upstreamProbes']))
        for r in check['sources']:
            hint = '、'.join(map(str, r['literalLines']))
            origin = (r['origin'] or r['type']) + (f' 第 {hint} 行' if hint else '')
            missing = ['机器 ' + ' 或 '.join(s['choices']) if s['machine'] else ' 或 '.join(s['choices']) or '空槽' for s in r['missing']]
            note = '未启用' if r['inactive'] else '缺少 ' + '、'.join(missing) if missing else '槽位已满足'
            lines.append(f"  - `{r['recipe']}` · {origin} · {note}")
        for r in check['crafts']:
            case = '去掉 ' + r['omit'] if r['omit'] else '完整输入'
            lines.append(f"  - 工作台实测 `{r['chip']}` · {case} → {r['result'] or '未匹配'} × {r['count']}")
        lines.append('  - ' + ' · '.join(title + ('未核对' if check[k] is None else str(len(check[k])))
                     for k, title in [('rewards','任务奖励 '),('mobs','生物 '),('loot','战利品命中 '),('trades','交易样本命中 ')]))
    return lines + ['']
