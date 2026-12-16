"""Repair the temporary TEST-0.2.2 server only. Never edit downloaded archives or custom replacements."""
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import argparse
import zipfile

from recipe_graph.server.ci_server import ids

# Pin each patch to the original binary. Replacement mods must be checked independently.
ORIGINAL = {
    'ldlib2': '5b0330f38e4a68f6c585b387c6f2f31ba7e5af0dc07a69ccdc98731379acbeeb',
    'ltxi': '6fa08372d6b19ac0e4af560a2a11eecd0bacb101d85cbdacbc10cb4e16877bd1',
    'mmcr': '4a58bd2274618a8021c9b29bc32a042ce5fccd65172d3db850f6258770c1b56b',
    'mekanism_extras': 'e2dedb74e2d498774c0d2e7fee8de2a064877d326e81d007686739dba0d3da25',
    'enderio_evolution': 'eb42c81fc44ddd6d9159691bd90fd138fa10bde165f31eb55dc5d8331fb83020',
    'endersdelight': 'dbc7622fa6e3a7168e222ccd70eb1c37dfb71bf935efb5bae4dd60b06978ad48',
    'spaceploitation': '9dba54578affbb9e2cba3a6498b64b82438e9538a17db3f01e7afce7cc32a6d2',
}
RENDERER = 'com/lowdragmc/lowdraglib2/editor/resource/IRendererResource.class'
LEGACY = {'endersdelight:chorus_pie_slice', 'spaceploitation:grinding'}


def omit(name, installed):
    if name.startswith('data/productivebees/recipe/') and '/enderio_evolution/' in name:
        return 'productivebees' not in installed
    if name.startswith('data/mmcr/loot_table/blocks/'):
        for prefix, dependency in [('create_stress_', 'create'), ('eae_me_', 'extendedae'),
                                   ('appflux_me_', 'appflux')]:
            if Path(name).stem.startswith(prefix):
                return dependency not in installed
    if re.fullmatch(r'data/mekanism_extras/loot_table/blocks/(absolute|cosmic|infinite|supreme)_chemical_infusing_factory\.json', name):
        return 'mekaf' not in installed and 'mekmm' not in installed
    # Ender's Delight already supplies cutting/chorus_pie. Grinding has no registered serializer.
    return any(name == 'data/' + key.replace(':', '/recipe/') + '.json' for key in LEGACY)


def patch(raw, installed, asm):
    changes = []
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(raw)) as src, zipfile.ZipFile(out, 'w') as dst:
        for entry in src.infolist():
            name = entry.filename
            if name.endswith('.json') and omit(name, installed):
                changes.append(name)
                continue
            data = src.read(entry)
            if name == 'ltxi.mixins.json':
                cfg = json.loads(data)
                cfg['mixins'].remove('ModelBlockRendererMixin')
                cfg['client'].append('ModelBlockRendererMixin')
                data = json.dumps(cfg).encode()
                changes.append(name)
            if name == RENDERER:
                source = Path(__file__).with_name('RendererBinding.java')
                data = subprocess.check_output(['java', '-cp', str(asm), str(source)], input=data)
                if not data.startswith(bytes.fromhex('cafebabe')):
                    raise ValueError('LDLib class output invalid')
                changes.append(name)
            dst.writestr(entry, data)
    return out.getvalue(), changes


def stage(base, asm):
    installed, pending = set(), {}
    for path in sorted((base / 'mods').glob('*.jar')):
        raw = path.read_bytes()
        mods = ids(raw)
        installed.update(mods)
        for mod in mods.intersection(ORIGINAL):
            if hashlib.sha256(raw).hexdigest() == ORIGINAL[mod]:
                pending[path] = raw
            else:
                print('跳过不同版本或自定义模组', path.name)
    report = {}
    for path, raw in pending.items():
        result, changes = patch(raw, installed, asm)
        if changes:
            temp = path.with_suffix('.jar.tmp')
            temp.write_bytes(result)
            temp.replace(path)
            report[path.name] = changes
            print(path.name, len(changes))
    (base / 'compat.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), 'utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("server", type=Path)
    args = parser.parse_args()
    root = args.server
    library = next((root / 'libraries/org/ow2/asm/asm').glob('*/asm-*.jar'))
    stage(root, library)
