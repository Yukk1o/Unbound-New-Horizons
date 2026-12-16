"""Group actual server errors by resource, including repeated RecipeManager diagnostics."""
from collections import defaultdict
import json
import os
from pathlib import Path
import re
import argparse


def analyze(lines):
    groups = defaultdict(dict)
    for line in lines:
        if '/ERROR]' not in line and '/FATAL]' not in line:
            continue
        message = line.split(']: ', 1)[-1]
        hit = re.search(r'(?:Error parsing recipe|Parsing error loading recipe|Skipping recipe) ([\w.-]+:[\w./-]+)', message)
        if hit:
            kind = '条件跳过' if 'Skipping recipe' in message else '配方解析失败'
            key = hit[1]
        elif hit := re.search(r'minecraft:loot_table\]:\s*([\w.-]+:[\w./-]+)', message):
            kind, key = '掉落表解析失败', hit[1]
        elif 'DISTXFORM' in line:
            kind, key = '服务端加载客户端类', message
        else:
            kind, key = '其他错误', message
        entry = groups[kind].setdefault(key, {'message': message, 'count': 0})
        entry['count'] += 1
    return dict(groups)


def main(base, out):
    path = base / 'logs/latest.log'
    if not path.is_file():
        raise SystemExit('缺少服务端日志')
    groups = analyze(path.read_text('utf8', errors='replace').splitlines())
    out.mkdir(exist_ok=True, parents=True)
    (out / 'server_errors.json').write_text(json.dumps(groups, ensure_ascii=False, indent=2), 'utf8')
    summary = ['## 服务端日志', '']
    for name, rows in groups.items():
        summary.append(f'- {name} {len(rows)} 项，共 {sum(x["count"] for x in rows.values())} 条日志')
        if name in ('配方解析失败', '掉落表解析失败'):
            summary.extend('  - `' + key + '`' for key in sorted(rows))
    if not groups:
        summary.append('未发现 ERROR 或 FATAL 日志。')
    print('\n'.join(summary))
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf8') as f:
            f.write('\n'.join(summary) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("server", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    main(args.server, args.out)
