"""First-copy evidence for cycle members, unmet prerequisites and explicit probes."""
from recipe_graph.paths import REPO_ROOT
from recipe_graph.graph import scan_plan


SCAN_LABELS = {
    "UNSCANNED": "未扫描", "INCOMPLETE": "扫描不完整", "NO_HIT": "已扫描未命中",
    "SELF_ONLY": "仅自身掉落", "HIT": "来源待核实", "CONDITIONAL": "存在条件来源",
    "BLOCKED": "已实测阻塞", "NOT_APPLICABLE": "非物品节点",
}


def source_scan(item, check, server):
    """Scan coverage is orthogonal to reachability and to a single blocked operation."""
    if not scan_plan.is_item(item):
        return dict(status="NOT_APPLICABLE", label=SCAN_LABELS["NOT_APPLICABLE"])
    scan, hits = check["structureScan"], check["loot"]
    loot = server.get("loot", {})
    incomplete = (bool(loot.get("failed") or loot.get("error") or server.get("result", {}).get("unknownTags"))
                  or bool(scan and (scan["failed"] or scan["error"])))
    tables = hits is not None
    templates = bool(scan and scan["checked"])
    if not (tables or templates):
        coverage = "UNSCANNED"
    elif incomplete or not (tables and templates):
        coverage = "INCOMPLETE"
    elif scan["hits"] or len(hits) > check.get("confirmedSelfDrops", 0):
        coverage = "HIT"
    elif hits:
        coverage = "SELF_ONLY"
    else:
        coverage = "NO_HIT"
    status = coverage
    conditional = [x["recipe"] for x in check["containers"] if x.get("recipe")]
    conditional += [s["recipe"] for s in check.get("sources", []) if s.get("world") and not s["inactive"]]
    if conditional or check.get("mobGates"):
        status = "CONDITIONAL"
    elif check["status"] == "BLOCKED":
        confirmed = {r.get("recipe") for r in check["observations"]
                     if r.get("observed") is True and r.get("status") == "BLOCKED"}
        if check.get("sources") and all(r["recipe"] in confirmed for r in check["sources"]):
            status = "BLOCKED"
    return dict(status=status, label=SCAN_LABELS[status], coverage=coverage, coverageLabel=SCAN_LABELS[coverage],
                loot=tables, structures=templates, supplemented=item in server.get("supplemented", []),
                conditional=sorted(set(conditional)))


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


def machine_trial(row):
    sample = row['sample']
    run = row.get('execution') or {}
    status = 'UNVERIFIED'
    chemical = [i for i, x in enumerate(sample['materials']) if x.startswith('chem:')]
    if chemical:
        empty = row.get('withoutChemical') or {}
        if (len(chemical) != 1 or run.get('chemicalInput') != sample['amounts'][chemical[0]]
                or run.get('chemicalRemaining') != 0 or empty.get('chemicalInput') != 0
                or empty.get('chemicalRemaining') != 0 or empty.get('status') != 'IDLE'
                or empty.get('ticks') != 0 or empty.get('outputs') != [] or empty.get('id') != 'null'):
            return dict(row, status=status, controlError='化学品消耗或空罐对照不符合预期')
    if not (row.get('error') or row.get('executionError')) and run.get('status') == 'IDLE':
        if (run.get('outputs') == [[sample['target'], sample['count']]] and run.get('id') not in (None, 'null', '')
                and run.get('ticks', 0) > 0):
            status = 'PRODUCED'
        elif run.get('ticks') == 0 and run.get('outputs') == [] and run.get('id') == 'null':
            status = 'NO_START'
    return dict(row, status=status)


def structure_scan(server, item):
    scan = server.get('structureScan', {})
    if item not in scan.get('targets', []):
        return None
    failed = len(scan.get('failed', []))
    return dict(checked=scan.get('checked', 0), failed=failed,
                error=scan.get('error') or scan.get('firstError') or scan.get('worldError'),
                hits=[x for x in scan.get('hits', []) if x['item'] == item])


def access_path(dimension, travel, routes):
    """Show each gate once, preserving OR slots rather than requiring every possible vehicle."""
    steps, seen = [], set()
    todo = [dimension]
    while todo:
        key = todo.pop()
        if key in seen:
            continue
        seen.add(key)
        rule = travel.get(key, {})
        required, choices = rule.get("requires", []), rule.get("requiresAny", [])
        steps.append(dict(dimension=key, reachable="@dim/" + key in routes, start=bool(rule.get("start")),
                          requires=required, missing=[v for v in required if v not in routes],
                          alternatives=[dict(choices=xs, satisfied=any(x in routes for x in xs)) for xs in choices],
                          progress=rule.get("progress"), note=rule.get("note")))
        todo.extend(v[5:] for v in reversed(required) if v.startswith("@dim/"))
    return steps


def missing_slots(row, routes):
    return [{'slot': i, 'machine': bool(s.get('machine')), 'tool': bool(s.get('tool')), 'choices': sorted(set(s['alts'])),
             'raw': s.get('raw', [])} for i, s in enumerate(row['inputs'], 1)
            if not any(x in routes for x in s['alts'])]


def shared_slots(branches):
    """Intersect whole slots, keeping A OR B distinct from A AND B."""
    if not branches:
        return [], []
    requirements = [{tuple(s['choices']) for s in slots if s['choices']} for slots in branches]
    shared = [list(c) for c in sorted(set.intersection(*requirements))]
    machines = [{x for s in slots if s['machine'] for x in s['choices']} for slots in branches]
    # If every branch lacks a machine, at least one of these is necessary.
    # Some branches can have further prerequisites, including other machines.
    return shared, sorted(set.union(*machines)) if all(machines) else []


def review_step(graph, step, inactive):
    """Explain the example edge against all active producers, including slots outside this SCC."""
    routes = graph['routes']
    branches = {rid: missing_slots(graph['recipes'][rid], routes)
                for rid in sorted(graph['producers'][step['output']]) if rid not in inactive}
    shared, machines = shared_slots(list(branches.values()))
    alternatives = [rid for rid, slots in branches.items()
                    if not any(s['choices'] == [step['input']] for s in slots)]
    return dict(total=len(branches), alternatives=alternatives, shared=shared, machines=machines)


def collect(graph, quests):
    health = graph.get('health', {})
    server = health.get('interactions', {}).get('server', {})
    loot, result = server.get('loot', {}), server.get('result', {})
    trials = {r['item']: r for r in health.get('trials', [])}
    inactive = set(graph.get('solver', {}).get('inactive', []))
    routes = graph['routes']
    checks = {}
    dependencies = required_probes(graph, inactive, health.get('firstProbes', []))
    plan = health.get("scanPlan", {})
    containers = graph.get("mining", {}).get("containers", {})
    gates = graph.get("solver", {}).get("gates", {})
    travel = graph.get("mining", {}).get("travelRules", {})
    for item in health.get('firstProbes', []):
        sources, branches = [], []
        for rid in sorted(graph['producers'].get(item, [])):
            recipe = graph['recipes'][rid]
            origin = graph.get('origins', {}).get(recipe.get('source', rid), {}).get('file')
            missing = missing_slots(recipe, routes)
            sources.append(dict(recipe=rid, type=recipe['type'], origin=origin, literalLines=references(origin, item),
                                missing=missing, inactive=rid in inactive, blockedReason=recipe.get('blockedReason')))
            if recipe.get("mining"):
                sources[-1]["world"] = recipe["mining"]
            if rid not in inactive:
                branches.append(missing)
        shared, machines = shared_slots(branches)
        must = {xs[0] for xs in shared if len(xs) == 1}
        evidence = health.get('evidence', {})
        status = evidence.get('statuses', {}).get(item)
        observations = evidence.get('observations', {}).get(item, [])
        blocked = {entry.get('recipe') for entry in observations if entry['status'] == 'BLOCKED'}
        if item in routes:
            verdict = 'ESCAPABLE'
        elif sources and all(r['inactive'] and r['recipe'] in blocked for r in sources):
            verdict = 'BLOCKED'
        else:
            verdict = 'UNSUPPORTED' if status == 'UNSUPPORTED' or not branches else 'UNRESOLVED'
        hits = ([r for r in loot.get('hits', []) + result.get('tagHits', []) if r['item'] == item]
                if item in server.get('targets', []) and loot.get('checked') else None)
        namespace, _, path = item.partition(':')
        owners = loot.get("owners", {})
        confirmed_self = sum(owners.get(h["table"], {}).get("blocks") == [{"block": item, "item": item}]
                             and owners[h["table"]].get("parents") == [] for h in hits or ())
        dimensions = {r["dimension"] for r in containers.get(item, [])}
        dimensions.update(x.removeprefix("@dim/") for x in gates.get(item, []))
        dimensions.update(s["world"]["dimension"] for s in sources if s.get("world", {}).get("dimension"))
        checks[item] = dict(
            status=verdict,
            scanPath=scan_plan.trace(plan, item),
            access={dim: access_path(dim, travel, routes) for dim in sorted(dimensions)},
            containers=[dict(r, dimensionReachable="@dim/" + r["dimension"] in routes,
                             missing=[x for x in r["requires"] if x not in routes])
                        for r in containers.get(item, [])],
            route=routes.get(item), trial=trials.get(item), sources=sources,
            removed=evidence.get('removedRoots', {}).get(item, []),
            observations=observations,
            upstreamProbes=sorted(dependencies.get(item, set()) - {item} - must),
            commonMissing=sorted(must), commonChoices=[xs for xs in shared if len(xs) > 1],
            machineChoices=machines,
            rewards=[qid for qid, q in quests['book']['quests'].items()
                     if any(r.get('item') == item for r in q.get('rewards', []))],
            mobs=sorted(graph.get('mobSources', {}).get(item, [])),
            mobGates=[dict(dimension=x, reachable=x in routes,
                           missing=[v for v in travel.get(x.removeprefix("@dim/"), {}).get("requires", []) if v not in routes])
                      for x in gates.get(item, [])],
            loot=hits, selfDrops=(sum(r.get('table') == f'{namespace}:blocks/{path}' for r in hits)
                                 if hits is not None else None),
            confirmedSelfDrops=confirmed_self if hits is not None else None,
            upgradeTrials=[dict(t, missing=[x for x in t['inputs'] if x not in routes])
                           for t in health.get('upgradeTrials', []) if t['target'] == item],
            trades=([r for r in server['trades']['offers'] if r['result'][0] == item]
                    if server.get('trades', {}).get('complete') else None),
            placement=graph.get('mining', {}).get('placements', {}).get(item),
            structureScan=structure_scan(server, item),
            machineTrials=[machine_trial(r) for r in server.get('firstMachines', []) if r['sample']['target'] == item],
            crafts=[r for r in server.get('firstCrafts', []) if r['target'] == item] +
                   [dict(r, chip=r['circuit'], omit='传感器' if r['sensor'] == 'minecraft:air' else None)
                    for r in server.get('crafts', []) if r.get('target') == item])
        checks[item]["sourceScan"] = source_scan(item, checks[item], server)
    return checks


def describe(checks):
    if not checks:
        return []
    lines = ['### 首件来源核对', '', '按当前图检查全部启用配方。补入试算排除补入项，不计消耗。试配只验证给定原料。行号为脚本中物品 ID 的引用位置。', '']
    for item, check in checks.items():
        trial = check['trial']
        gain = f" · 补入后另解锁 {trial['gain']} 项" if trial else ''
        lines.append(f"- `{item}` · {check['status']}{gain} · {check.get('sourceScan', {}).get('label', '未记录')}")
        if len(check.get("scanPath", [])) > 1:
            lines.append("  - 追查路径 " + " → ".join(x["item"] for x in check["scanPath"]))
        for box in check.get("containers", []):
            note = box.get("pending") or ("缺少 " + "、".join(box["missing"]) if box["missing"] else "维度前置已满足，概率产出")
            lines.append(f"  - `{box['dimension']}` · `{box['structure']}` · `{box['template']}` · "
                         f"{' → '.join(box['chain'])} · {note}")
        if trial and trial.get('examples'):
            lines.append('  - 试算解锁示例 ' + '、'.join(f"`{e['item']}`（`{e['recipe'] or '维度掉落'}`）" for e in trial['examples']))
        for removed in check.get('removed', []):
            lines.append(f"  - 已移除 `{removed['recipe']}` · `{removed.get('file')}`，不假设为天然来源")
        if check['commonMissing']:
            lines.append('  - 各路线共同缺少 ' + '、'.join(check['commonMissing']))
        for choices in check.get('commonChoices', []):
            lines.append('  - 各路线共同缺少一个可选槽位 · ' + ' 或 '.join(choices))
        if len(check.get('machineChoices', [])) > 1:
            lines.append('  - 每条路线都缺少设备，至少需要其中一种 · ' + ' 或 '.join(check['machineChoices']))
        if check.get('upstreamProbes'):
            lines.append('  - 所有启用路线还需经过的上游核对项 ' + '、'.join(check['upstreamProbes']))
        for r in check['sources']:
            hint = '、'.join(map(str, r['literalLines']))
            origin = (r['origin'] or r['type']) + (f' 第 {hint} 行' if hint else '')
            missing = ['机器 ' + ' 或 '.join(s['choices']) if s['machine'] else ' 或 '.join(s['choices']) or '空槽' for s in r['missing']]
            note = (r.get('blockedReason') or '未启用') if r['inactive'] else '缺少 ' + '、'.join(missing) if missing else '槽位已满足'
            lines.append(f"  - `{r['recipe']}` · {origin} · {note}")
        if (placement := check.get('placement')) is not None:
            lines.append(f"  - 生成位置 {len(placement['locations'])}，生成配置与结构引用 {len(placement['references'])}")
        if scan := check.get('structureScan'):
            lines.append(f"  - 服务端结构模板 {scan['checked']}，失败 {scan['failed']}，方块与固定物品命中 {len(scan['hits'])}"
                         + ('，扫描不完整' if scan['error'] or not scan['checked'] else ''))
            lines.extend(f"    - `{row['template']}` · {row['kind']}" for row in scan['hits'][:8])
        if check.get('selfDrops'):
            lines.append(f"  - 其中 {check['selfDrops']} 条来自同名方块掉落表，不能单独证明首件可得")
        for t in check.get('upgradeTrials', []):
            outcome = '成功' if t['verified'] else '待核实'
            missing = '缺少 ' + '、'.join(t['missing']) if t['missing'] else '图中前置齐备'
            state = '已入图' if t.get('recipe') else t.get('excluded', '仅供参考')
            lines.append(f"  - 原地升级与采回实测 · {outcome} · {state} · {' + '.join(t['inputs'])} · {missing}")
        for obs in check.get('machineTrials', []):
            sample = obs['sample']
            inputs = '、'.join(f"{x} × {n}" for x, n in zip(sample['materials'], sample['amounts']))
            lines.append(f"  - 机器实测 `{sample['block']}` · {obs['status']} · {inputs}")
            if obs.get('controlError'):
                lines.append('    - ' + obs['controlError'])
            elif obs.get('withoutChemical') and obs['status'] == 'PRODUCED':
                lines.append(f"    - 加工 {obs['execution']['ticks']} 刻，化学品耗尽，空罐对照未启动")
        for r in check['crafts']:
            case = '去掉 ' + r['omit'] if r['omit'] else '电路槽为空' if r['chip'] == 'minecraft:air' else '完整输入'
            quantity = f" × {r['count']}" if r.get('count') else ''
            lines.append(f"  - 工作台实测 `{r['chip']}` · {case} → {r['result'] or '未匹配'}{quantity}")
        lines.append('  - ' + ' · '.join(title + ('未核对' if check[k] is None else str(len(check[k])))
                     for k, title in [('rewards','任务奖励 '),('mobs','生物 '),('loot','战利品命中 '),('trades','交易样本命中 ')]))
    return lines + ['']
