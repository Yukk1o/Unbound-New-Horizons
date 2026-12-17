"""Compare like-for-like snapshots. Only CI orchestration promotes successful runs."""
import json

from recipe_graph.paths import SETTINGS
from recipe_graph.artifacts import BASELINE_FILE as FILE
from recipe_graph.checks import coverage_trend
from recipe_graph.runtime.runtime_trend import LABELS as DIFF_LABELS, entries

LABELS = {
    "dependency": "必需依赖循环", "quest_cycle": "任务循环", "confirmed": "默认匹配冲突",
    "target": "主线目标不可达", "conflict": "其他输入重叠", "cycle": "往返增殖",
    "ratio": "产出倍率", "bypass": "任务绕行", "review": "待核对绕行",
    "scenario": "专项旁路", "unsupported": "未完整解析的配方类型", "runtime": "静态与运行时差异",
}
BLOCK = {"dependency", "quest_cycle", "confirmed", "target"}


def snapshot(source, targets, cycles, audit, coverage, diff, *, graph=None, aliases=None):
    groups = {key: {} for key in LABELS}
    for row in cycles["active"]:
        if row["kind"] in ("dependency", "quest_cycle"):
            groups[row["kind"]][row["id"]] = row["item"]
    for category in ("active", "review"):
        for row in audit.get(category, []):
            kind = row["kind"]
            if kind == "conflict" and source == "live" and row.get("probe", {}).get("status") == "CONFIRMED":
                kind = "confirmed"
            if category == "review":
                kind = "review"
            groups[kind][row["id"]] = row["item"]
    groups["target"] = {item: item for item, ok in targets.items() if not ok}
    groups["unsupported"] = {key: str(count) for key, count in coverage.get("issuesByType", {}).items() if count}
    if source == "live" and diff.get("status") == "compared":
        for kind, label in DIFF_LABELS.items():
            for rid in entries(diff, kind):
                groups["runtime"][kind + "/" + rid] = label
    data = {"version": 1, "pack": SETTINGS.get("name"), "source": source,
            "targets": targets, "groups": groups}
    if "issues" in coverage:
        data["coverageDetails"] = coverage_trend.snapshot(coverage, graph or {}, aliases or {})
    return data


def write_snapshot(folder, graph, report, audit, diff, aliases=None):
    coverage = folder / "normalization_coverage.json"
    source = "live" if graph.get("snapshot", {}).get("source") == "runtime" else "static"
    data = snapshot(source, graph.get("health", {}).get("targets", {}), report, audit,
                    json.loads(coverage.read_text("utf8")) if coverage.is_file() else {}, diff,
                    graph=graph, aliases=aliases)
    # The previous run can be red. Only its diagnostic fields travel with the cycle artifact.
    report["coverageReference"] = coverage_trend.reference(data)
    (folder / FILE).write_text(json.dumps(data, ensure_ascii=False, sort_keys=True, indent=1), "utf8")


def validate(data):
    if (not isinstance(data, dict) or data.get("version") != 1 or data.get("source") not in ("static", "live")
            or data.get("pack") != SETTINGS.get("name") or not isinstance(data.get("groups"), dict)
            or set(data["groups"]) != set(LABELS) or not isinstance(data.get("targets"), dict)
            or not all(type(ok) is bool for ok in data["targets"].values())
            or not all(isinstance(group, dict) and all(isinstance(v, str) for v in group.values())
                       for group in data["groups"].values())):
        raise ValueError("CI 基线格式、版本或整合包不匹配")


def compare(now, old, mode):
    validate(now)
    if mode not in ("strict", "incremental"):
        raise ValueError("未知 CI 检查模式")
    if old is not None:
        validate(old)
        if old["source"] != now["source"]:
            raise ValueError("静态图和运行时图不能互作基线")
    elif mode == "incremental":
        raise ValueError("增量模式缺少可用的 CI 基线")
    changes, blocking = {}, {}
    for kind, group in now["groups"].items():
        prior = old["groups"][kind] if old else {}
        added = sorted(group.keys() - prior.keys())
        changes[kind] = {"added": added, "retained": sorted(group.keys() & prior.keys()),
                         "removed": sorted(prior.keys() - group.keys())}
        if kind in BLOCK or (mode == "strict" and kind == "cycle"):
            failures = sorted(group) if mode == "strict" else added
            if mode == "incremental" and kind == "target":
                failures = [x for x in added if old["targets"].get(x) is True]
            if failures:
                blocking[kind] = failures
    result = {"mode": mode, "source": now["source"], "changes": changes, "blocking": blocking}
    if old:
        try:
            result["coverage"] = coverage_trend.compare(coverage_trend.reference(now), coverage_trend.reference(old))
        except ValueError:
            # Version 1 allowed arbitrary labels, including nonnumeric type counts.
            result["coverage"] = {"warning": "基线缺少有效的解析覆盖计数或明细，已跳过覆盖对比。"}
    return result


def evaluate(folder, mode, baseline, run):
    current = json.loads((folder / FILE).read_text("utf8"))
    previous = json.loads((baseline / FILE).read_text("utf8")) if baseline else None
    result = compare(current, previous, mode)
    result["baseline"] = (run or baseline.name) if baseline else None
    if previous and previous.get("revision"):
        result["baseline"] += " · " + previous["revision"]
    (folder / "ci_trend.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), "utf8")
    title = "增量" if mode == "incremental" else "全量严格"
    lines = [f"## CI {title}检查 · {current['source']}", "",
             "基线 " + (result["baseline"] or "无，本次全量检查"), "",
             "| 检查 | 当前 | 新增 | 延续 | 移出 | 阻断 |", "|---|---:|---:|---:|---:|---:|"]
    for kind, label in LABELS.items():
        delta = result["changes"][kind]
        values = [str(len(delta[k])) if previous else "—" for k in ("added", "retained", "removed")]
        lines.append(f"| {label} | {len(current['groups'][kind])} | " + " | ".join(values) +
                     f" | {len(result['blocking'].get(kind, []))} |")
    lines += ["", "移出包括豁免、分类变化或扫描证据变化。默认匹配仅代表实测样本。", ""]
    for kind, ids in result["blocking"].items():
        lines.append("- " + LABELS[kind] + " · " + "、".join(
            f"`{current['groups'][kind][key]}` (`{key}`)" for key in ids[:6]))
    if previous:
        lines += [""] + coverage_trend.describe(result["coverage"], "门禁基线 " + result["baseline"])
    text = "\n".join(lines) + "\n\n"
    (folder / "ci_trend.md").write_text(text, "utf8")
    return bool(result["blocking"]), text
