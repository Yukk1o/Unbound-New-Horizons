"""Compare discrepancy identities against a successful run on the same branch."""
import argparse
from collections import Counter
import json
from pathlib import Path


LABELS = {'staticOnly': '仅静态', 'runtimeOnly': '仅运行时', 'changed': '同 ID 内容差异',
          'unverified': '无法核实', 'tags': '标签差异'}


def entries(doc, kind):
    if kind == 'tags':
        return {registry + ':' + name for registry, changes in doc['tags'].items()
                for name in changes}
    if kind == 'changed':
        return {row['id'] for row in doc[kind]}
    return set(doc[kind])


def trend(current, previous=None):
    result = {}
    for kind in LABELS:
        now = entries(current, kind)
        row = {'count': len(now)}
        if previous is not None:
            old = entries(previous, kind)
            if kind == 'tags':
                skipped = set(previous.get('skippedTags', [])) | set(current.get('skippedTags', []))
                now, old = ({k for k in group if k.partition(':')[0] not in skipped} for group in (now, old))
                row['excludedRegistries'] = sorted(skipped)
            row.update(added=sorted(now - old), removed=sorted(old - now))
        result[kind] = row
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('current', type=Path)
    parser.add_argument('--previous', type=Path)
    parser.add_argument('--run')
    parser.add_argument('--summary', type=Path, required=True)
    args = parser.parse_args()
    current = json.loads(args.current.read_text('utf8'))
    prev = None
    if args.previous and args.previous.is_file():
        prev = json.loads(args.previous.read_text('utf8'))
        if prev.get('status') != 'compared':
            prev = None
    rows = trend(current, prev)
    baseline = args.run if prev is not None else None
    output = {'baseline': baseline, 'categories': rows}
    lines = ['### 静态与运行时对账', '',
             f'与同分支成功运行 {baseline} 按 ID 比较，移出表示该 ID 不再属于原分类。'
             if baseline else '没有可用的上次报告，本次仅列出当前数量。', '',
             '| 差异 | 当前 | 新增 | 移出 |', '| --- | ---: | ---: | ---: |']
    for kind, row in rows.items():
        plus, minus = (len(row['added']), len(row['removed'])) if prev is not None else ('—', '—')
        lines.append(f"| {LABELS[kind]} | {row['count']} | {plus} | {minus} |")
    lines.append('')
    if rows['tags'].get('excludedRegistries'):
        lines.append('标签变化跳过缺少快照的注册表 ' + '、'.join(rows['tags']['excludedRegistries']))
    for kind, row in rows.items():
        if row.get('added'):
            lines.append(f"- {LABELS[kind]}新增示例 " + '、'.join(f"`{i}`" for i in row['added'][:4]))
    for kind in ('staticOnly', 'runtimeOnly', 'changed'):
        counts = Counter(i.partition(':')[0] for i in entries(current, kind))
        if counts:
            lines.append(f"- {LABELS[kind]}主要来源 " + '、'.join(f"`{k}` × {v}" for k, v in counts.most_common(4)))
    if current.get('quantityWarnings'):
        lines.extend(['', '#### 数量告警', '', '保留原始内容差异。副产数量按每次触发计算。', '',
                      '| 配方 | 资源 | 字段 | 声明 | 计算 | 触发概率 | 快照核对 |',
                      '| --- | --- | --- | ---: | ---: | ---: | --- |'])
        for w in current['quantityWarnings']:
            status = {True: '一致', False: '不一致', None: '未核对'}[w['verified']]
            lines.append(f"| `{w['id']}` | `{w['resource']}` | `{w['field']}` | {w['declared']} | "
                         f"{w['effective']} | {w['chance']:.4g} | {status} |")
    reasons = Counter(row.get('reason') for row in current['changed'] if row.get('reason'))
    if reasons:
        lines.extend(['', '#### 差异判读', ''])
        lines.extend(f'- {reason} · {count} 条' for reason, count in reasons.most_common())
    evidence = current.get('reconciliation', {})
    if evidence:
        lines.extend(['', '#### 实测与计算核对', '', '保留原始差异。试配仅代表指定输入，额外能耗不含机器基础消耗。', ''])
        for note, count in Counter('证据不足，详见 runtime_diff.json' if v['status'] == 'review' else v['note']
                                   for v in evidence.values()).most_common():
            lines.append(f'- {note} · {count} 条')
    groups = Counter((r['staticType'], tuple(r['fields'])) for r in current['changed'])
    if groups:
        lines.extend(['', '#### 内容差异按配方类型与字段分组', '',
                      '| 配方类型 | 差异字段 | 数量 |', '| --- | --- | ---: |'])
        for (kind, fields), count in groups.most_common(10):
            lines.append(f"| `{kind}` | {'、'.join(fields) or '配方类型'} | {count} |")
        lines.extend(['', '逐条归一化后的字段值见 `runtime_diff.json` 中的 `changed[].static` 和 `changed[].runtime`。'])
        empty = sum(bool(r.get('emptyRuntimeBody')) for r in current['changed'])
        if empty:
            lines.append(f'- 其中 {empty} 条运行时仅编码为空对象，不能据此推断原料或产物已被删除。')
    if current.get('renumbered'):
        lines.append(f"- 压板机镜像有 {len(current['renumbered'])} 条仅编号互换，逐条对应见 `runtime_diff.json` 的 `renumbered`。")
    lines.append('完整增减清单见 `runtime_trend.json`。')
    args.current.with_name('runtime_trend.json').write_text(json.dumps(output, ensure_ascii=False, indent=2), 'utf8')
    with args.summary.open('a', encoding='utf8') as f:
        f.write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    main()
