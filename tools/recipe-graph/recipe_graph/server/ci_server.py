"""Prepare an isolated CI instance, then wait for the live recipe export."""
from recipe_graph.paths import EXPORT_FILE, REPO_ROOT, MACHINES
from recipe_graph.adapters import PROBE
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import zipfile

from recipe_graph.ci_profile import load, library
from recipe_graph.collection.collect import declared_mods
from recipe_graph.runtime.runtime_diff import index

ROOT = REPO_ROOT


def plan_targets(folder, targets):
    """Always solve the matching static export before starting the server."""
    from recipe_graph.graph.mobdrops import main as analyze
    cfg = load()
    output = folder / "probe_plan.json"
    analyze(["--input", str(folder / EXPORT_FILE), "--out", str(folder),
             "--config", str(cfg["graph"]), "--audit-config", str(cfg["audit"]),
             "--scan-plan", str(output)])
    plan = json.loads(output.read_text("utf8"))
    targets.update(plan["targets"])
    return {k: plan[k] for k in ("groups", "members", "targets")}


def ids(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as jar:
        for name in ('META-INF/neoforge.mods.toml', 'META-INF/mods.toml'):
            if name in jar.namelist():
                return set(declared_mods(jar.read(name).decode('utf8')))
    return set()


def install_mods(pack, patches, dest, client_only=None):
    if client_only is None:
        client_only = load()["clientOnly"]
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
        if mods.intersection(client_only):
            continue
        if mods.intersection(seen) or (dest / path.name).exists():
            raise ValueError('模组重复 ' + name)
        seen.update(mods)
        (dest / path.name).write_bytes(raw)
    print(len(list(dest.glob('*.jar'))), 'server jars')


def prepare(archive, base):
    cfg = load()
    with archive.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != cfg['release']['sha256']:
            raise ValueError('整合包 SHA-256 不匹配')
    with zipfile.ZipFile(archive) as pack:
        deps = json.loads(pack.read('modrinth.index.json'))['dependencies']
        if deps['neoforge'] != cfg['neoforge'] or deps['minecraft'] != cfg['minecraft']:
            raise ValueError('加载器版本不匹配')
        install_mods(pack, ROOT / cfg.get('patches', 'patched-mods'), base / 'mods', cfg['clientOnly'])
    shutil.copytree(ROOT / 'kubejs', base / 'kubejs', ignore=shutil.ignore_patterns('exported', 'logs'))
    if PROBE:
        PROBE.install_probe(base)
    for folder in cfg.get('serverFolders', []):
        if (ROOT / folder).is_dir():
            shutil.copytree(ROOT / folder, base / folder)
    # Use the shipped world generation settings unless overridden by the repository.
    with zipfile.ZipFile(archive) as pack:
        for name in cfg['serverConfigs']:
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
    target = base / 'kubejs/exported' / EXPORT_FILE
    probe = target.with_name('interaction_probe.json')
    testing = PROBE and (base / 'kubejs/server_scripts/zzzz_interaction_probe.js').is_file()
    if target.exists() or probe.exists():
        raise ValueError('必须使用无旧快照的新实例')
    (base / 'eula.txt').write_text('eula=true\n', 'utf8')
    command = ['java', '-Xms1G', '-Xmx5G', '-Dfile.encoding=UTF-8',
               f'@{library(load()).as_posix()}/unix_args.txt', 'nogui']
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
                    try:
                        results = json.loads(probe.read_text('utf-8-sig'))
                    except (FileNotFoundError, json.JSONDecodeError, UnicodeDecodeError):
                        time.sleep(1)
                        continue
                    PROBE.verify(results)
                    if results.get('codecEvidence') or results.get('firstMachines') or results.get('structureScan'):
                        # Bind the sidecar to the exact bytes exported by this disposable server.
                        results['codecSnapshot'] = hashlib.sha256(target.read_bytes()).hexdigest()
                        probe.write_text(json.dumps(results, ensure_ascii=False), 'utf8')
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
    parser.add_argument('--conflicts', type=Path, help='静态导出目录，生成临时只读匹配样本')
    args = parser.parse_args()
    if args.prepare:
        prepare(args.prepare, args.base)
    else:
        if args.conflicts and PROBE:
            from recipe_graph.checks.conflicts import samples
            script = args.base / "kubejs/server_scripts/zzzz_interaction_probe.js"
            text = script.read_text("utf8")
            if "/*RG_CASES*/[]" in text:
                doc = json.loads((args.conflicts / EXPORT_FILE).read_text("utf8"))
                if hasattr(PROBE, "codec_cases"):
                    text = text.replace("/*RG_CODEC*/[]", json.dumps(PROBE.codec_cases(doc["recipes"])))
                targets = set()
                cases = samples(doc["recipes"], doc["tags"]["item"],
                                registries=doc["tags"], enabled=doc.get("extensions", ()), targets=targets)
                if hasattr(PROBE, "prepare_cases"):
                    text = PROBE.prepare_cases(text, doc, targets)
                if "/*RG_SCAN_PLAN*/null" in text:
                    plan = plan_targets(args.conflicts, targets)
                    text = text.replace("/*RG_SCAN_PLAN*/null", json.dumps(plan))
                text = text.replace("/*RG_TARGETS*/[]", json.dumps(sorted(targets)))
                if MACHINES.is_file():
                    config = json.loads(MACHINES.read_text("utf-8-sig"))
                    if config.get("firstMachineProbes"):
                        from recipe_graph.extensions.mbd2 import first_machine_cases
                        witnesses = first_machine_cases(doc["recipes"], doc["tags"], config)
                        text = text.replace("/*RG_FIRST_MACHINES*/[]", json.dumps(witnesses))
                    machines = config.get("machinesByType", {})
                    for case in cases:
                        if case["domain"].startswith("mbd2:"):
                            blocks = machines.get(case["domain"][5:], [])
                            if isinstance(blocks, list) and len(blocks) == 1 and isinstance(blocks[0], str):
                                case["block"] = blocks[0]
                                ports = config.get("probePorts", {}).get(blocks[0])
                                if ports:
                                    case["ports"] = ports
                script.write_text(text.replace("/*RG_CASES*/[]", json.dumps(cases)), "utf8")
        run(args.base)
