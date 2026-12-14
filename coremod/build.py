# -*- coding: utf-8 -*-
"""UNBOUND: New Horizon Core —— 独立 jar 构建脚本（不依赖 Gradle）。

为什么不用标准 ModDevGradle 工程：
    本机到 maven.neoforged.net 的 CONNECT 被代理挡掉（502），拉不到 neoforge userdev，
    Gradle 工程会在依赖解析阶段卡死。这里复用 jarpatch/rebuild.py 已验证可行的老办法：
    直接拿 .minecraft/libraries 里的 NeoForge / MC(srg) / 全部 mod jar 当 compileOnly
    classpath，javac 编完手工打 jar。

用法：
    python build.py            # 编译 + 打包到 dist/
    python build.py --dry      # 只编译，不打包
    python build.py --install  # 编译 + 打包 + 复制进 mods/
"""
import os
import json
import shutil
import subprocess
import sys
import zipfile

ROOT = 'F:/Unbound/new_horizoncore'
MODID = 'new_horizoncore'
VERSION = '0.1.0-poc'

JDK = 'D:/java msi/bin'
JAVAC = os.path.join(JDK, 'javac.exe')

MCJAR = ('F:/Unbound/.minecraft/libraries/net/minecraft/client/1.21.1-20240808.144430/'
         'client-1.21.1-20240808.144430-srg.jar')

# NeoForge 打好补丁的客户端 jar（游戏实际加载的那份）。
# 必须排在 classpath 最前面：部分内部类的**访问标志**与 srg 版不同 ——
# 例如 BlockEntityType$BlockEntitySupplier 在 srg 版是 package-private（javac 直接拒绝
# BlockEntityType.Builder.of 的调用），在补丁版是 public。补丁版只含被改过的 1600 多个类，
# 其余类仍由上面的 srg 版补位。
PATCHED_JAR = ('F:/Unbound/.minecraft/libraries/net/neoforged/neoforge/21.1.267/'
               'neoforge-21.1.267-client.jar')
MODS_DIR = 'F:/Unbound/.minecraft/versions/1.21.1-NeoForge_21.1.267/mods'

LIB_ROOTS = [
    'F:/Unbound/.minecraft/libraries',
    MODS_DIR,
    'F:/Unbound/jarpatch/libs',
]

SRC_JAVA = os.path.join(ROOT, 'src/main/java')
SRC_RES = os.path.join(ROOT, 'src/main/resources')
WORK = os.path.join(ROOT, 'build')
OUT_JAR = os.path.join(ROOT, 'dist', '%s-%s.jar' % (MODID, VERSION))


def collect_jars(roots):
    found = []
    for root in roots:
        if not os.path.isdir(root):
            continue
        for dirpath, _, files in os.walk(root):
            for f in sorted(files):
                if f.endswith('.jar') and not f.endswith('-sources.jar') and not f.endswith('-javadoc.jar'):
                    found.append(os.path.join(dirpath, f))
    return found


def list_files(base, suffix):
    out = []
    for dirpath, _, files in os.walk(base):
        for f in sorted(files):
            if f.endswith(suffix):
                out.append(os.path.join(dirpath, f))
    return out


# ── MBD2 配方字段门槛 ────────────────────────────────────────────────
# 1.21.1 的 Recipe 接口没有 id，MBD2 把配方 id 存在 JSON 自己身上
# （MBDRecipeSerializer.CODEC 里是 lenientOptionalFieldOf("id")）。
# 缺了不报错 → MBDRecipe.id = null → 服务器给客户端同步配方时
# toNetwork() 无条件 writeResourceLocation(id) → NPE → 配方包编码失败
# → 客户端被踢「无法连接至服务器」→ 关服时连带着一大片 chunk 保存失败。
# 2026-12-09 20:00 就是这个把新建存档炸掉的。
MBD_RECIPE_TYPES = {'new_horizoncore:coking', 'new_horizoncore:combustion',
                    'new_horizoncore:tree_yard', 'new_horizoncore:aluminothermic',
                    'new_horizoncore:electron_beam', 'new_horizoncore:oxygen_field',
                    'new_horizoncore:engine_combustion', 'new_horizoncore:solar_steam',
                    'new_horizoncore:steam_power'}   # 新增 MBD 配方类型时往这里加
MBD_REQUIRED = ('type', 'id', 'priority', 'duration')


def check_mbd_recipes():
    bad = []
    for dirpath, _, files in os.walk(SRC_RES):
        for f in files:
            if not f.endswith('.json'):
                continue
            full = os.path.join(dirpath, f)
            if '/recipe/' not in full.replace('\\', '/'):
                continue
            try:
                data = json.load(open(full, encoding='utf-8'))
            except Exception as e:
                bad.append((full, 'JSON 解析失败：%s' % e))
                continue
            if not isinstance(data, dict) or data.get('type') not in MBD_RECIPE_TYPES:
                continue
            miss = [k for k in MBD_REQUIRED if k not in data]
            if miss:
                bad.append((full, '缺少字段：%s' % ', '.join(miss)))
    return bad


def main():
    dry = '--dry' in sys.argv
    install = '--install' in sys.argv

    bad_recipes = check_mbd_recipes()
    if bad_recipes:
        for p, why in bad_recipes:
            print('MBD 配方不合规：%s（%s）' % (p, why))
        print('MBD2 配方必须带 type / id / priority / duration；'
              '缺 id 会让所有人进不了世界（配方同步 NPE）。')
        return 1

    if not os.path.isfile(MCJAR):
        print('找不到 MC srg jar：%s' % MCJAR)
        return 1

    shutil.rmtree(WORK, ignore_errors=True)
    out_cls = os.path.join(WORK, 'classes')
    os.makedirs(out_cls, exist_ok=True)

    libs = collect_jars(LIB_ROOTS)
    head = [PATCHED_JAR] if os.path.isfile(PATCHED_JAR) else []
    cp = ';'.join(head + [MCJAR] + libs)
    srcs = list_files(SRC_JAVA, '.java')
    print('源文件 %d 个 / classpath jar %d 个' % (len(srcs), len(head) + len(libs) + 1))

    argfile = os.path.join(WORK, 'javac.args')
    # argfile 里反斜杠会被当转义吞掉（\n \t 等），必须全部换成正斜杠
    cp_arg = cp.replace('\\', '/')
    with open(argfile, 'w', encoding='utf-8') as fh:
        fh.write('-nowarn\n-proc:none\n-encoding\nUTF-8\n')
        fh.write('-cp\n"%s"\n' % cp_arg)
        fh.write('-d\n"%s"\n' % out_cls.replace('\\', '/'))
        for s in srcs:
            fh.write('"%s"\n' % s.replace('\\', '/'))

    env = dict(os.environ, MSYS2_ARG_CONV_EXCL='*')
    r = subprocess.run([JAVAC, '@' + argfile], capture_output=True, text=True,
                       encoding='gbk', errors='replace', env=env)
    if r.returncode != 0:
        print(r.stdout)
        print(r.stderr)
        print('javac 失败')
        return 1
    print('编译通过')

    if dry:
        print('--dry：未打包')
        return 0

    # 资源复制到 classes 根（与 class 同层打包）
    for dirpath, _, files in os.walk(SRC_RES):
        rel = os.path.relpath(dirpath, SRC_RES)
        dst = out_cls if rel == '.' else os.path.join(out_cls, rel)
        os.makedirs(dst, exist_ok=True)
        for f in files:
            # 备份/编辑器残留不进 jar（.bak_时间戳、~ 结尾）
            if '.bak' in f or f.endswith('~'):
                continue
            shutil.copyfile(os.path.join(dirpath, f), os.path.join(dst, f))

    os.makedirs(os.path.dirname(OUT_JAR), exist_ok=True)
    entries = []
    with zipfile.ZipFile(OUT_JAR, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('META-INF/MANIFEST.MF',
                   'Manifest-Version: 1.0\r\n'
                   'Implementation-Title: %s\r\n'
                   'Implementation-Version: %s\r\n'
                   'Implementation-Vendor: moltea\r\n\r\n' % (MODID, VERSION))
        for dirpath, _, files in os.walk(out_cls):
            for f in sorted(files):
                if '.bak' in f or f.endswith('~'):
                    continue
                full = os.path.join(dirpath, f)
                arc = os.path.relpath(full, out_cls).replace('\\', '/')
                z.write(full, arc)
                entries.append(arc)

    print('已输出：%s（%d 条目）' % (OUT_JAR, len(entries)))

    # 回读校验
    with zipfile.ZipFile(OUT_JAR) as z:
        bad = z.testzip()
        names = z.namelist()
        if bad:
            print('zip 损坏：%s' % bad)
            return 1
        need = ['META-INF/neoforge.mods.toml',
                'assets/%s/blockstates/poc_frame.json' % MODID,
                'assets/%s/textures/block/poc_frame.png' % MODID]
        for n in need:
            if n not in names:
                print('缺少条目：%s' % n)
                return 1
        if not any(n.endswith('NewHorizonCore.class') for n in names):
            print('缺少主类')
            return 1
    print('校验通过（toml / 资源 / 主类 均在位）')

    if install:
        dst = os.path.join(MODS_DIR, os.path.basename(OUT_JAR))
        shutil.copyfile(OUT_JAR, dst)
        print('已安装到：%s' % dst)
    else:
        print('未安装（要装请加 --install，或手动复制到 mods/）')
    return 0


if __name__ == '__main__':
    sys.exit(main())
