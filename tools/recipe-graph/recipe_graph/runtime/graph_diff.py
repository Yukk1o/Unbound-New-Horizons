"""Reconcile two offline graphs produced from the same server export."""
import argparse
from collections import Counter
import json
from pathlib import Path

from recipe_graph.graph.machines import check_access
from recipe_graph.graph.mobdrops import build_routes, index_graph
from recipe_graph.graph import scan_plan
from recipe_graph.reporting.diagnose import read_report


def delta(left, right):
    return [{'id': k, 'static': left.get(k), 'runtime': right.get(k)}
            for k in sorted(left.keys() | right.keys())
            if k not in left or k not in right or left[k] != right[k]]


def shape(doc, key):
    kind, inputs, outputs, chances, fluids, count = doc['recipes'][key]
    amounts = doc.get('inputCounts', {}).get(key, {})
    slots = []
    for i, (alts, raw, n, unit, machine, tool) in enumerate(inputs):
        slots.append(dict(options=sorted(alts), empty=[] if alts else sorted(raw), count=n,
                          unit=unit, machine=machine, tool=tool, amounts=amounts.get(str(i))))
    return dict(type=kind, slots=sorted(slots, key=lambda x: json.dumps(x, sort_keys=True)),
                outputs=sorted(outputs), chances=chances, fluids=fluids, count=count)


def default_count_only(a, b):
    def normalized(shape):
        values = [dict(s, count=1) if s['count'] is None and not (s['unit'] or s['machine'] or s['tool'] or s['amounts'])
                  else s for s in shape['slots']]
        return dict(shape, slots=sorted(values, key=lambda x: json.dumps(x, sort_keys=True)))
    return normalized(a) == normalized(b)


def canonical_routes(doc, aliases):
    # Only change tie breaking for the comparison. Keep original witnesses in the reports.
    solver = doc['diagnostics']['solver']
    inactive = set(solver['inactive'])
    all_rows = {key: dict(id=aliases.get(key, key), inputs=[dict(alts=s[0], machine=s[4]) for s in row[1]],
                          outputs=sorted(row[2])) for key, row in doc['recipes'].items()}
    rows = [row for key, row in all_rows.items() if key not in inactive]
    routes = build_routes(rows, index_graph(rows)[1], *solver['roots'], solver['gates'])
    if {k: v[0] for k, v in routes.items()} != doc['diagnostics']['phases'] or routes.keys() != doc['views']['graph'].keys():
        raise ValueError('统一排序后不能复现原图可达阶段')
    paths = {}
    if doc.get('machineCycles') or any(s['machine'] for r in all_rows.values() for s in r['inputs']):
        products = {x for row in all_rows.values() for x in row['outputs']}
        paths = check_access(sorted(all_rows.values(), key=lambda row: row['id']), products, routes)['possibleCycles']
        if paths.keys() != doc['machineCycles'].keys():
            raise ValueError('无法复现机器回路候选集合')
    return {k: (v[1], sorted(v[2])) for k, v in routes.items()}, paths


def world(doc, aliases):
    structures = {}
    for key, data in doc.get('structures', {}).items():
        structures[key] = dict(data)
        for field in ('uses', 'fluidInputRecipes'):
            if field in data:
                structures[key][field] = sorted(aliases.get(x, x) for x in data[field])
    solver = doc['diagnostics']['solver']
    return dict(structures=structures, drops=doc.get('drops', {}), counts=doc.get('dropCounts', {}),
                dimensions=doc.get('mobDimensions', {}), gates=solver['gates'],
                roots={str(i): sorted(group) for i, group in enumerate(solver['roots'])},
                unknownMachines={k: True for k in doc.get('unknownMachines', [])},
                mining=doc.get('mining', {}).get('sources', {}))


def audit_rows(doc, aliases):
    audit = doc['questReport']['audit']
    for bucket in ('active', 'review', 'ignored'):
        for row in audit[bucket]:
            # Local IDs hash raw recipe names. Compare findings with verified aliases, retaining multiplicity.
            finding = {k: row[k] for k in ('kind', 'quest', 'parent', 'item', 'overlap', 'domain', 'inputs',
                       'width', 'counts', 'outputs', 'process', 'scenario', 'rates', 'factor', 'uncertain',
                       'blocked', 'reviewReasons', 'referenceGate', 'unproven') if k in row}
            recipes = [aliases.get(x, x) for x in row['recipes']]
            if row['kind'] == 'bypass':
                recipes[1:] = sorted(recipes[1:])
            yield json.dumps(dict(finding, bucket=bucket, recipes=recipes), sort_keys=True, ensure_ascii=False)


def tasks(doc):
    return {f'{qid}/{i}': dict(item=t['item'], count=t.get('count'), reachable=t['reachable'],
                               members=sorted(t.get('members', [])), components=t.get('components'))
            for qid, q in doc['questReport']['book']['quests'].items()
            for i, t in enumerate(q['tasks'], 1) if t.get('item')}


def gap_evidence(doc, aliases):
    # Runtime registry and compatibility probes can narrow a gap without filling the slot.
    return {f'{aliases.get(rid, rid)}[{slot}]': {k: row.get(k) for k in
            ('category', 'triage', 'reason', 'explanation', 'itemHints', 'similarTags')}
            for rid, slots in doc['health'].get('inputGaps', {}).items() for slot, row in slots.items()}


def membership_changes(qa, qb, routes, known, upgrades):
    """Match groups by shared resources, preserving split and merge cases as distinct overlaps."""
    left, right = qa['cycleMembers'], qb['cycleMembers']
    control = qb.get("upgradeControl") or {}
    reproduced = set()
    if upgrades and sorted(upgrades) == control.get("excluded"):
        reproduced = {tuple(sorted(xs)) for xs in control.get("members", [])}
    old = {item: rid for rid, members in left.items() for item in members}
    result = []
    for rid, members in sorted(right.items()):
        for prior in sorted({old[x] for x in members if x in old}):
            before = set(left[prior])
            if before == set(members):
                continue
            removed = before.difference(members)
            result.append(dict(previous=prior, current=rid, anchor=min(before.intersection(members)),
                               before=len(before), after=len(members), added=sorted(set(members) - before),
                               removedReachable=sorted(removed & routes.keys()),
                               removedUnreachable=sorted((removed & known) - routes.keys()),
                               removedUnknown=sorted(removed - known),
                               reproducedWithoutUpgrades=tuple(sorted(before)) in reproduced))
    return result


def paired_scans(static, live, server, digest):
    """Measure both graphs against one bound scan, without changing static reachability."""
    if not digest or server.get("codecSnapshot") != digest or live["runtime"].get("probeWarning"):
        return {}
    result = {}
    for name, doc in (("static", static), ("runtime", live)):
        groups = [dict(kind="dependency", inputs=members) for members in doc["questReport"]["cycleMembers"].values()]
        coverage = scan_plan.overview(doc["health"].get("scanPlan", {}), server, groups)
        result[name] = {k: coverage[k] for k in ("targeted", "cycleItems", "missing", "automatic", "unscanned")}
    return result


def compare(static, live):
    diff = live['runtime']
    digest = diff.get('snapshotSha256')
    if (not digest or (static.get('runtime') or {}).get('snapshotSha256') != digest or not static.get('pack')
            or static['pack'] != live.get('pack') or static['diagnostics']['snapshot']['source'] != 'static-collect'
            or live['diagnostics']['snapshot']['source'] != 'runtime'
            or live['diagnostics']['snapshot'].get('exportedAt') != diff['exportedAt']
            or any(d['runtime'].get('status') != 'compared' for d in (static, live))):
        raise ValueError('需要相同整合包、相同服务端快照的静态图和运行时图')
    if any(static['runtime'][k] != diff[k] for k in ('matchedAuto', 'renumbered', 'exportedAt')):
        raise ValueError('两图的配方 ID 映射或导出时间不一致')
    pairs = diff['matchedAuto'] + diff['renumbered']
    aliases = {v['runtime']: v['static'] for v in pairs}
    right = {aliases.get(k, k): k for k in live['recipes']}
    if len(aliases) != len(pairs) or len(set(aliases.values())) != len(pairs) or len(right) != len(live['recipes']):
        raise ValueError('运行时配方 ID 映射不唯一')
    left = static['recipes']
    edits, defaults = [], []
    for key in sorted(left.keys() & right.keys()):
        a, b = shape(static, key), shape(live, right[key])
        if a != b:
            row = dict(id=key, runtimeId=right[key], fields=delta(a, b))
            (defaults if default_count_only(a, b) else edits).append(row)
    material = set(live['health'].get('specialSources', {}).get('materialVariants', []))
    upgrades = {t['recipe'] for t in live['health'].get('upgradeTrials', []) if t.get('recipe') and t['verified']}
    server = live['health'].get('interactions', {}).get('server', {})
    if upgrades and (server.get('codecSnapshot') != digest or diff.get('probeWarning')):
        raise ValueError('升级实测证据与运行时快照不一致')
    def evidence(rid):
        return 'upgrade_probe' if rid in upgrades else 'material_probe' if rid in material else 'review'
    if material and (server.get('codecSnapshot') != digest or diff.get('probeWarning')):
        raise ValueError('材料实测证据与运行时快照不一致')
    extra = [dict(id=right[k], source=live['diagnostics']['sources'].get(right[k]),
                  evidence=evidence(right[k]))
             for k in sorted(right.keys() - left.keys())]
    missing = [dict(id=k, evidence=diff['reconciliation'].get(k, {}).get('status', 'review'))
               for k in sorted(left.keys() - right.keys())]
    a, b = static['views']['graph'], live['views']['graph']
    (ca, ma), (cb, mb) = canonical_routes(static, {}), canonical_routes(live, aliases)
    wa, wb = world(static, {}), world(live, aliases)
    world_changes = {k: delta(wa[k], wb[k]) for k in wa}
    routes, witnesses = [], []
    for x in sorted(a.keys() | b.keys()):
        if x not in a or x not in b:
            doc = live if x in b else static
            rid = doc['views']['graph'][x]
            routes.append(dict(item=x, side='runtime' if x in b else 'static', recipe=rid,
                               source=doc['diagnostics']['sources'].get(rid, rid),
                               inputs=doc['diagnostics']['chosen'].get(x, []),
                               evidence=evidence(rid) if x in b else 'review'))
            continue
        sa, sb = [sorted(d['diagnostics']['chosen'].get(x, [])) for d in (static, live)]
        if a[x] != aliases.get(b[x], b[x]) or sa != sb:
            witnesses.append(dict(item=x, static=a[x], runtime=b[x], staticInputs=sa, runtimeInputs=sb,
                                  equalAfterOrdering=ca[x] == cb[x]))
    qa, qb = static['questReport'], live['questReport']
    # Compare audit outcomes separately from runtime-only probe observations.
    aa, ab = Counter(audit_rows(static, {})), Counter(audit_rows(live, aliases))
    task_a, task_b = tasks(static), tasks(live)
    shared = a.keys() & b.keys()
    phases = [{k: doc['diagnostics']['phases'][k] for k in shared} for doc in (static, live)]
    inactive = [set(d['diagnostics']['solver']['inactive']) for d in (static, live)]
    gaps = delta(gap_evidence(static, {}), gap_evidence(live, aliases))
    checks = Counter(row['kind'] for group in ('active', 'review', 'ignored') for row in qb['audit'][group])
    known = {x for row in live["recipes"].values() for x in row[2]}
    known.update(x for row in live["recipes"].values() for slot in row[1] for x in slot[0])
    known.update(live["views"]["graph"])
    return dict(snapshotSha256=digest, pack=live['pack'], exportedAt=diff['exportedAt'],
                pairedScans=paired_scans(static, live, server, digest),
                cycleMembership=membership_changes(qa, qb, live["views"]["graph"], known, upgrades),
                gapEvidence=gaps, gapTriage=[d['health'].get('inputGapTriage', {}) for d in (static, live)],
                auditCounts=dict(checks), cycleCounts=[len(q['cycleMembers']) for q in (qa, qb)],
                sharedRecipes=len(left.keys() & right.keys()), recipeChanges=edits, implicitCounts=defaults,
                staticOnly=missing, runtimeOnly=extra, reachable=[len(a), len(b)], routeChanges=routes,
                phaseChanges=delta(*phases), witnesses=witnesses, worldChanges=world_changes,
                machineCycles=delta(ma, mb), machineCounts=[len(ma), len(mb)],
                activityChanges=[k for k in sorted(left.keys() & right.keys()) if (k in inactive[0]) != (right[k] in inactive[1])],
                targets=delta(static['health']['targets'], live['health']['targets']),
                cycles=delta(qa['cycleMembers'], qb['cycleMembers']), tasks=delta(task_a, task_b),
                questIssues=[qa['issues'], qb['issues']] if qa['issues'] != qb['issues'] else [],
                taskCounts=[len(task_a), len(task_b)],
                auditStatic=[json.loads(v) for v in sorted((aa-ab).elements())],
                auditRuntime=[json.loads(v) for v in sorted((ab-aa).elements())],
                resolutionCounts=diff.get("resolutionCounts", {}),
                evidence={k: {f: v[f] for f in ("status", "note", "resolution", "resolutionLabel") if f in v}
                          for k, v in diff['reconciliation'].items()},
                warnings=[v for v in [diff.get('probeWarning'), '本地脚本比快照新' if diff.get('stale') else None,
                          *diff.get('skippedTags', [])] if v])


def markdown(result):
    r = result
    checks = r['auditCounts']
    materials = sum(v['evidence'] == 'material_probe' for v in r['runtimeOnly'])
    upgrades = sum(v['evidence'] == 'upgrade_probe' for v in r['runtimeOnly'])
    empty = sum(v['evidence'] == 'empty_output' for v in r['staticOnly'])
    world_changes = r['worldChanges']
    lines = ['## 静态图与运行时图对账', '', f"服务端快照 `{r['exportedAt']}` · `{r['snapshotSha256']}`", '',
             f"共有图配方 {r['sharedRecipes']}，输入或产出差异 {len(r['recipeChanges'])}，仅缺省与显式 1 不同 {len(r['implicitCounts'])}，启停差异 {len(r['activityChanges'])}。",
             f"仅静态图 {len(r['staticOnly'])}，仅运行时图 {len(r['runtimeOnly'])}。其中静态保留的实测空产出 {empty}，运行时材料实测分支 {materials}，升级采回实测分支 {upgrades}。",
             f"无候选槽位的证据变化 {len(r['gapEvidence'])}，其中复核优先级变化不代表槽位已满足。",
             f"可达资源 {r['reachable'][0]} / {r['reachable'][1]}，单侧可达 {len(r['routeChanges'])}，共有资源阶段差异 {len(r['phaseChanges'])}。",
             f"首选路线或选料不同 {len(r['witnesses'])}，统一排序后仍不同 {sum(not w['equalAfterOrdering'] for w in r['witnesses'])}。",
             f"机器回路候选 {r['machineCounts'][0]} / {r['machineCounts'][1]}，统一顺序后路径差异 {len(r['machineCycles'])}。",
             f"结构差异 {len(world_changes['structures'])}，采掘与遗迹来源记录差异 {len(world_changes['mining'])}，其余来源与设备差异 {sum(len(v) for k,v in world_changes.items() if k not in ('structures', 'mining'))}。",
             f"任务物品条件 {r['taskCounts'][0]} / {r['taskCounts'][1]}，必需循环组 {r['cycleCounts'][0]} / {r['cycleCounts'][1]}。",
             f"目标差异 {len(r['targets'])}，必需循环组差异 {len(r['cycles'])}，任务物品条件差异 {len(r['tasks'])}，任务结构告警是否变化 {'是' if r['questIssues'] else '否'}。",
             f"运行时图含冲突 {checks.get('conflict', 0)}、倍率 {checks.get('ratio', 0)}、增殖 {checks.get('cycle', 0)}、任务绕行线索 {checks.get('bypass', 0)}、专项旁路 {checks.get('scenario', 0)}。",
             '逐项比较配方路径和复核原因，重复记录分别计数。服务端独有的实测结论见冲突报告。',
             '两图一致仍可能存在共同的循环、缺失来源和不完整解析。门禁结论见 ci_trend.md。', '']
    if counts := r.get("resolutionCounts"):
        from recipe_graph.runtime.runtime_diff import RESOLUTIONS
        lines.extend(["同 ID 配方差异核查结果为" + "、".join(
            f"{label} {counts.get(k, 0)}" for k, label in RESOLUTIONS.items()) + "。原始差异与数量告警保留。", ""])
    if scans := r.get("pairedScans"):
        lines.extend(["同次服务端定向扫描循环物品，" + "，".join(
            f"{title} {scans[k]['targeted']}/{scans[k]['cycleItems']}" for k, title in
            (("static", "静态图"), ("runtime", "运行时图"))) + "。扫描覆盖不等于首件可得。", ""])
    for group in r.get("cycleMembership", [])[:10]:
        control = ("固定可达集合，仅移除已实测的原地升级路线后能复现静态分组。"
                   if group["reproducedWithoutUpgrades"] else "")
        lines.extend([f"共同成员 `{group['anchor']}` 所在循环 {group['before']} → {group['after']} 个节点。"
                      f"移出后可达 {len(group['removedReachable'])}，仍不可达 {len(group['removedUnreachable'])}，"
                      f"未出现在新图 {len(group['removedUnknown'])}。{control}", ""])
    for name, label in [('auditStatic', '仅静态'), ('auditRuntime', '仅运行时')]:
        counts = Counter(v['kind'] for v in r[name])
        lines.append(f"- {label}审计项 {len(r[name])} · " + ('、'.join(f'{k} × {v}' for k,v in sorted(counts.items())) or '无'))
    for row in r['recipeChanges'][:12]:
        lines.append(f"- 图配方差异 `{row['id']}` · " + '、'.join(v['id'] for v in row['fields']))
    lines.extend(f"- 注意 · {warning}" for warning in r['warnings'])
    for row in world_changes['mining'][:10]:
        a, b = row['static'], row['runtime']
        if a and b and {d['id'] for d in delta(a, b)} == {'conditions'}:
            lines.append(f"- `{row['id']}` · 条件记录变化 · " + ' → '.join('、'.join(v['conditions']) for v in (a, b)))
    for row in r['gapEvidence']:
        hints = (row['runtime'] or {}).get('itemHints') or []
        if hints:
            lines.append(f"- `{row['id']}` · 注册表有同名物品 " + '、'.join(h['item'] for h in hints) + '，未补入标签')
    for row in r['routeChanges'][:12]:
        lines.append(f"- `{row['item']}` · {row['side']} · {row['evidence']} · `{row['source']}`")
    lines += ['', '### 原始差异证据', '', '| 配方 | 状态 | 核对结果 |', '|---|---|---|']
    lines.extend(f"| `{k}` | {v['status']} | {v['note']} |" for k,v in sorted(r['evidence'].items()))
    return '\n'.join(lines) + '\n\n'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='双图目录，静态图可位于 static 子目录')
    parser.add_argument('--summary', type=Path)
    args = parser.parse_args()
    folder = args.folder
    static = folder / 'static' if (folder / 'static/index.html').is_file() else folder
    result = compare(read_report(static / 'index.html'), read_report(folder / 'live/index.html'))
    text = markdown(result)
    (folder / 'graph_diff.json').write_text(json.dumps(result, ensure_ascii=False, indent=1), 'utf8')
    (folder / 'graph_diff.md').write_text(text, 'utf8')
    from recipe_graph.reporting.offline import attach
    for directory in (static, folder / 'live'):
        attach(directory, 'paired', result, key='snapshotSha256', expected=result['snapshotSha256'])
    print(text)
    if args.summary:
        with args.summary.open('a', encoding='utf8') as f:
            f.write(text)
