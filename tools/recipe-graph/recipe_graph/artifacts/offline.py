"""Keep post-render CI evidence in the same offline file as the graph it describes."""
import hashlib
import json
import mmap
from pathlib import Path
import tempfile

from recipe_graph.artifacts import BASELINE_FILE


START = b'<script id="reportData" type="application/json">'
GRAPH = b'<script id="data" type="application/json">'
END = b'</script>'


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')


def read_block(path, marker):
    """Read just one JSON payload, without decoding the viewer or its textures."""
    with path.open("rb") as f:
        if not f.read(1):
            return None
        with mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as page:
            start = page.find(marker)
            if start == -1:
                return None
            start += len(marker)
            end = page.find(END, start)
            if end == -1:
                raise ValueError("离线报告中的数据不完整")
            return json.loads(page[start:end])


def read_report(path):
    data = read_block(path, GRAPH)
    if data is None:
        raise ValueError("缺少配方图谱数据")
    if not isinstance(data, dict) or not isinstance(data.get("recipes"), dict) or "graph" not in data.get("views", {}):
        raise ValueError("图谱格式不兼容")
    return data


def gate_digest(folder):
    # The same dependency cycles can accompany a different set of targets,
    # conflicts or audit results. Bind both inputs of the gate to the viewer.
    digest = hashlib.sha256()
    for path in (folder / "cycle_report.json", folder / BASELINE_FILE):
        if path.is_file():
            digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def trend_names(folder, baseline, trend):
    """Use the matching baseline's labels for IDs no longer in this graph."""
    if not trend:
        return {}
    groups = json.loads((folder / BASELINE_FILE).read_text("utf8"))["groups"]
    if baseline:
        old = json.loads((baseline / BASELINE_FILE).read_text("utf8"))["groups"]
        for kind, delta in trend["changes"].items():
            for key in delta["removed"]:
                groups[kind][key] = old[kind][key]
    return groups


def initial(folder, *, quests, strict_drops):
    """Do not inherit a previous run's verdict from a reused output directory."""
    result = {}
    coverage = folder / 'normalization_coverage.json'
    if coverage.is_file():
        rows = json.loads(coverage.read_text('utf8'))
        result['coverage'] = {k: rows[k] for k in ('inputRecords', 'recognizedRecords', 'issuesByType',
                                                  'issues', 'unresolvedTags') if k in rows}
    drops = folder / 'mob_drops_report.json'
    if drops.is_file():
        scan = json.loads(drops.read_text('utf8'))
        result['drops'] = dict(strict=strict_drops, pending=scan.get('pendingItems', []),
                               stats=scan.get('stats', {}))
    cycles = folder / 'cycle_report.json'
    if quests and quests.parent == folder and cycles.is_file():
        result['gateDigest'] = gate_digest(folder)
    return result


def attach(folder, field, value, *, key, expected):
    """Only touch the dedicated section in a compatible, matching export.

    The graph payload read by the CLI and MCP stays byte-for-byte identical.
    Older HTML and directories without a viewer remain valid inputs.
    """
    path = folder / 'index.html'
    if not path.is_file() or not expected:
        return
    page = path.read_bytes()
    start = page.find(START)
    if start == -1:
        return
    start += len(START)
    end = page.index(END, start)
    result = json.loads(page[start:end])
    if result.get(key) != expected:
        print(f'[html] {path} 与当前检查不匹配，未写入 {field}')
        return
    result[field] = value
    # The worker may archive the page even when the gate fails.
    with tempfile.NamedTemporaryFile(dir=folder, prefix='.report-', delete=False) as f:
        temp = Path(f.name)
    try:
        with temp.open('wb') as f:
            f.write(memoryview(page)[:start])
            f.write(encode(result).encode('utf8'))
            f.write(memoryview(page)[end:])
        temp.chmod(path.stat().st_mode & 0o777)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
