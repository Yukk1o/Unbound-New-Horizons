"""Identify classes reported by ART and check the installed NeoForge launch libraries."""
import json
import os
from pathlib import Path
import re
import argparse
import zipfile

from recipe_graph.ci_profile import library, load


def inspect(base, lines, args):
    art = False
    missing = set()
    for line in lines:
        if line.startswith('Processor:'):
            art = 'AutoRenamingTool' in line
        if art and line.startswith("Can't Find Class: "):
            missing.add(line.split(': ', 1)[1].strip())
    launch = set(re.findall(r'libraries/[^:\s";]+?\.jar(?=[:\s";]|$)', args))
    jars = {p.relative_to(base).as_posix(): p for p in (base / 'libraries').rglob('*.jar')}
    found = {}
    for name in sorted(jars, key=lambda k: (k not in launch, k)):
        if len(found) == len(missing):
            break
        with zipfile.ZipFile(jars[name]) as jar:
            for cls in missing - found.keys():
                if cls + '.class' in jar.NameToInfo:
                    found[cls] = name
    return dict(reported=len(missing), launchJars=len(launch),
                onLaunchPath={k: v for k, v in sorted(found.items()) if v in launch},
                otherLibraries={k: v for k, v in sorted(found.items()) if v not in launch},
                absent=sorted(missing - found.keys()))


def main(root):
    args = (root / library(load()) / 'unix_args.txt').read_text('utf8')
    lines = (root / 'installer.log').read_text('utf8', errors='replace').splitlines()
    report = inspect(root, lines, args)
    (root / 'installer_check.json').write_text(json.dumps(report, indent=2), 'utf8')
    summary = ['## NeoForge 安装核对', '',
               f"重映射阶段提示 {report['reported']} 个类，启动参数列出的 JAR 中找到 {len(report['onLaunchPath'])} 个，"
               f"仅其他安装库中找到 {len(report['otherLibraries'])} 个，未找到 {len(report['absent'])} 个。",
               '按 JAR 目录核对，实际类加载结果请结合服务端日志查看。']
    summary.extend('- `' + x + '`' for x in report['absent'][:30])
    print('\n'.join(summary))
    if os.getenv('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf8') as f:
            f.write('\n'.join(summary) + '\n')
    if not report['launchJars'] or not any('The server installed successfully' in s for s in lines):
        raise SystemExit('未解析到启动库或 NeoForge 安装成功标志')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("server", type=Path)
    args = parser.parse_args()
    main(args.server)
