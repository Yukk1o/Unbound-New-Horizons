"""Diagnostic detail independent of gate fingerprints and successful-run promotion."""
from collections import defaultdict

LABELS = {"issues": "未完整解析配方", "inputs": "无候选输入槽", "machines": "设备未知的启用配方"}


def snapshot(coverage, graph, aliases):
    def fields(row, names):
        rid = row["id"]
        return dict(id=aliases.get(rid, rid), type=row["type"],
                    **{key: row[key] for key in names if key in row})

    issues = [fields(row, ("reason",)) for row in coverage.get("issues", [])]
    inputs = []
    for row in coverage.get("unresolvedInputs", []):
        entry = fields(row, ("slot", "reason", "category", "triage"))
        entry["alternatives"] = sorted(row.get("alternatives", ()))
        inputs.append(entry)
    inactive = set(graph.get("solver", {}).get("inactive", []))
    machines = [fields(row, ()) for key, row in graph.get("recipes", {}).items()
                if key not in inactive and row.get("machineState") == "unknown"]
    result = dict(issues=issues, inputs=inputs, machines=machines)
    for rows in result.values():
        rows.sort(key=lambda r: (r["id"], r.get("slot", 0), r["type"], r.get("reason", "")))
    return result


def reference(data):
    return dict(pack=data["pack"], source=data["source"], counts=data["groups"]["unsupported"],
                details=data.get("coverageDetails"))


def validate(ref):
    if not isinstance(ref, dict) or not isinstance(ref.get("counts"), dict):
        raise ValueError("解析覆盖参考格式不兼容")
    if any(not isinstance(v, str) or not v.isdecimal() for v in ref["counts"].values()):
        raise ValueError("解析覆盖类型计数无效")
    details = ref.get("details")
    if details is None:
        return
    if not isinstance(details, dict) or set(details) != set(LABELS):
        raise ValueError("解析覆盖明细格式不兼容")
    for kind, rows in details.items():
        if not isinstance(rows, list):
            raise ValueError("解析覆盖明细不是列表")
        for row in rows:
            if (not isinstance(row, dict) or not isinstance(row.get("id"), str)
                    or not isinstance(row.get("type"), str)
                    or (kind == "inputs" and (type(row.get("slot")) is not int or row["slot"] < 1))
                    or (kind != "inputs" and "slot" in row)):
                raise ValueError("解析覆盖明细缺少配方 ID、类型或槽位")


def changes(current, prior):
    def index(rows):
        entries = defaultdict(list)
        for row in rows:
            entries[row["id"], row.get("slot")].append(row)
        return entries

    # Keep multiplicities: one raw recipe may have several normalized variants.
    now, old = index(current), index(prior)
    return dict(total=len(now), before=len(old),
                added=[now[k] for k in sorted(now.keys() - old.keys())],
                removed=[old[k] for k in sorted(old.keys() - now.keys())],
                changed=[dict(before=old[k], after=now[k]) for k in sorted(now.keys() & old.keys())
                         if old[k] != now[k]])


def compare(current, prior):
    validate(current)
    validate(prior)
    if any(current.get(k) != prior.get(k) for k in ("source", "pack")):
        raise ValueError("解析覆盖参考与本次整合包或图类型不一致")
    now, old = current["counts"], prior["counts"]
    counts = [dict(type=k, before=int(old.get(k, 0)), after=int(now.get(k, 0)))
              for k in sorted(now.keys() | old.keys()) if now.get(k) != old.get(k)]
    result = dict(types=counts, before=sum(map(int, old.values())), total=sum(map(int, now.values())))
    if current.get("details") and prior.get("details"):
        result["details"] = {k: changes(current["details"][k], prior["details"][k]) for k in LABELS}
    return result


def describe(delta, label):
    lines = [f"### 解析覆盖变化 · {label}", "", "仅供核对，不增加门禁条件。移出也可能是配方已移除。", ""]
    if "warning" in delta:
        return lines + [delta["warning"], ""]
    lines.append(f"- 未完整解析记录 {delta['before']} → {delta['total']}，数量变化的类型 {len(delta['types'])} 种。")
    lines.extend(f"  - `{r['type']}` · {r['before']} → {r['after']}" for r in delta["types"][:5])
    if "details" not in delta:
        return lines + ["- 旧版参考仅记录类型汇总，无法逐配方核对。", ""]
    for kind, rows in delta["details"].items():
        lines.append(f"- {LABELS[kind]} {rows['before']} → {rows['total']}，新增 {len(rows['added'])}，"
                     f"移出 {len(rows['removed'])}，内容变化 {len(rows['changed'])}。")
        for key, action in (("added", "新增"), ("removed", "移出"), ("changed", "变化")):
            for entry in rows[key][:3]:
                row = (entry["after"] if key == "changed" else entry)[0]
                slot = f" · 槽 {row['slot']}" if "slot" in row else ""
                lines.append(f"  - {action} `{row['id']}`{slot} · {row.get('category', row.get('reason', row['type']))}")
    return lines + [""]
