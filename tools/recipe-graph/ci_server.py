"""Prepare an isolated CI instance, then wait for the live recipe export."""
import argparse
import hashlib
import io
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import time
import zipfile

from collect import declared_mods
from runtime_diff import index

ROOT = Path(__file__).resolve().parents[2]
PACK_HASH = 'd4211c2dbf467b5d4a085e69c248909197a5e5af6641617fa22ac1d5b5c40505'
CLIENT_ONLY = set('sodium mousetweaks sound_physics_remastered inventoryprofilesnext libipn xaerominimap '
                  'jecharacters immediatelyfast entityculling betteradvancedtooltips'.split())


def ids(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as jar:
        for name in ('META-INF/neoforge.mods.toml', 'META-INF/mods.toml'):
            if name in jar.namelist():
                return set(declared_mods(jar.read(name).decode('utf8')))
    return set()


def install_mods(pack, patches, dest):
    replacements = {}
    dest.mkdir()
    for path in sorted(patches.glob('*.jar')):
        mods = ids(path.read_bytes())
        if not mods or mods.intersection(replacements):
            raise ValueError('覆盖包 ID 缺失或重复 ' + path.name)
        replacements.update(dict.fromkeys(mods, path.name))
        shutil.copyfile(path, dest / path.name)
    seen = set(replacements)
    for name in sorted(pack.namelist()):
        path = Path(name)
        if path.parent.as_posix() != 'overrides/mods' or path.suffix != '.jar':
            continue
        raw = pack.read(name)
        mods = ids(raw)
        if mods.intersection(replacements):
            if not mods.issubset(replacements):
                raise ValueError('覆盖包未包含原 JAR 的全部模组 ' + name)
            print('使用魔改版本', path.name)
            continue
        if mods.intersection(CLIENT_ONLY):
            continue
        if mods.intersection(seen) or (dest / path.name).exists():
            raise ValueError('模组重复 ' + name)
        seen.update(mods)
        (dest / path.name).write_bytes(raw)
    print(len(list(dest.glob('*.jar'))), 'server jars')


def install_probe(base):
    """Install in the disposable copy only. Parse literal input/output pairs, never execute source here."""
    scripts = base / 'kubejs/server_scripts'
    source = (scripts / 'unbound_ore_chain.js').read_text('utf8')
    table = re.search(r'(?ms)^\s*const\s+CAULDRON_WASH\s*=\s*\{(.*?)^\s*\}', source)
    if not table:
        raise ValueError('未找到炼药锅输入表，请核对测试用例')
    cases = {}
    for line in table[1].splitlines():
        line = line.split('//', 1)[0].strip()
        if not line:
            continue
        pair = re.fullmatch(r"""['"]([a-z0-9_.:/-]+)['"]\s*:\s*['"]([a-z0-9_.:/-]+)['"],?""", line)
        if not pair or pair[1] in cases:
            raise ValueError('炼药锅测试无法识别 ' + line)
        cases[pair[1]] = pair[2]
    if not cases:
        raise ValueError('炼药锅测试用例为空')
    template = Path(__file__).with_name('js').joinpath('interaction_probe.js').read_text('utf8')
    with (scripts / 'zzzz_interaction_probe.js').open('x', encoding='utf8') as f:
        f.write(template.replace('__WASHING__', json.dumps(cases)))


def prepare(archive, base):
    with archive.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != PACK_HASH:
            raise ValueError('整合包 SHA-256 不匹配')
    with zipfile.ZipFile(archive) as pack:
        deps = json.loads(pack.read('modrinth.index.json'))['dependencies']
        if deps['neoforge'] != '21.1.267' or deps['minecraft'] != '1.21.1':
            raise ValueError('加载器版本不匹配')
        install_mods(pack, ROOT / 'patched-mods', base / 'mods')
    shutil.copytree(ROOT / 'kubejs', base / 'kubejs', ignore=shutil.ignore_patterns('exported', 'logs'))
    install_probe(base)
    for folder in ('config', 'defaultconfigs'):
        if (ROOT / folder).is_dir():
            shutil.copytree(ROOT / folder, base / folder)
    # Use the shipped world generation settings unless overridden by the repository.
    with zipfile.ZipFile(archive) as pack:
        for name in ("config/immersiveengineering-server.toml", "config/Mekanism/world.toml"):
            target = base / name
            if not target.exists() and "overrides/" + name in pack.namelist():
                target.parent.mkdir(exist_ok=True, parents=True)
                target.write_bytes(pack.read("overrides/" + name))
    (base / 'server.properties').write_text(
        'server-ip=127.0.0.1\nserver-port=25565\nwhite-list=true\nonline-mode=true\n'
        'view-distance=3\nsimulation-distance=3\nmax-players=1\n', 'utf8')


def run(base, timeout=600):
    if os.environ.get('MINECRAFT_EULA') != 'true':
        raise SystemExit('未配置 MINECRAFT_EULA=true，跳过服务端启动')
    target = base / 'kubejs/exported/ubnh_recipes.json'
    probe = target.with_name('interaction_probe.json')
    testing = (base / 'kubejs/server_scripts/zzzz_interaction_probe.js').is_file()
    if target.exists() or probe.exists():
        raise ValueError('必须使用无旧快照的新实例')
    (base / 'eula.txt').write_text('eula=true\n', 'utf8')
    command = ['java', '-Xms1G', '-Xmx5G', '-Dfile.encoding=UTF-8',
               '@libraries/net/neoforged/neoforge/21.1.267/unix_args.txt', 'nogui']
    proc = subprocess.Popen(command, cwd=base, stdin=subprocess.PIPE, text=True)
    try:
        deadline = time.monotonic() + timeout
        while proc.poll() is None and time.monotonic() < deadline:
            if target.is_file():
                try:
                    doc = json.loads(target.read_text('utf-8-sig'))
                except (json.JSONDecodeError, UnicodeDecodeError):
                    time.sleep(1)
                    continue
                rows = index(doc)
                if doc['meta'].get('source') != 'runtime' or not doc['meta'].get('encodedCount'):
                    raise ValueError('运行时导出无有效编码记录')
                if testing:
                    results = json.loads(probe.read_text('utf-8-sig'))
                    if results['errors'] or not results['loot']['checked']:
                        raise ValueError(f"交互测试导出失败 {results['errors']}")
                    print('Interaction probes:', len(results['clicks']), 'crafts:', len(results['crafts']))
                print('Runtime recipes:', len(rows))
                break
            time.sleep(2)
        else:
            raise RuntimeError(f'服务端未生成快照，退出码 {proc.poll()}')
    finally:
        if proc.poll() is None:
            try:
                proc.communicate('stop\n', timeout=90)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
                raise
    if proc.returncode:
        raise RuntimeError(f'服务端异常退出 {proc.returncode}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('base', type=Path)
    parser.add_argument('--prepare', type=Path)
    args = parser.parse_args()
    if args.prepare:
        prepare(args.prepare, args.base)
    else:
        run(args.base)
