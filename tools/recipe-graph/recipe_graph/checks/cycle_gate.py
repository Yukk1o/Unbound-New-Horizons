"""Report closed recipe dependencies, quest loops and net-gain conversions."""
import argparse
from recipe_graph.adapters import PROBE
from collections import defaultdict, deque
import json
from pathlib import Path

from recipe_graph.checks.progression import classify
from recipe_graph.checks import coverage_trend, regression, first_copy
from recipe_graph.graph import assumptions, scan_plan


def components(edges):
    """Iterative Kosaraju. Only return components containing a cycle."""
    back = defaultdict(set)
    for x, targets in edges.items():
        for y in targets:
            back[y].add(x)
    done, order = set(), []
    for start in sorted(edges):
        stack = [(start, False)]
        while stack:
            x, leaving = stack.pop()
            if leaving:
                order.append(x)
            elif x not in done:
                done.add(x)
                stack.append((x, True))
                stack.extend((y, False) for y in edges[x])
    while order:
        start = order.pop()
        if start not in done:
            continue
        group, todo = set(), [start]
        while todo:
            x = todo.pop()
            if x in done:
                done.remove(x)
                group.add(x)
                todo.extend(back[x])
        if len(group) > 1 or start in edges[start]:
            yield group


def witness(edges, start):
    queue, prev = deque([start]), {start: None}
    while queue:
        x = queue.popleft()
        for y in sorted(edges[x]):
            if y == start:
                path = [start]
                while x is not None:
                    path.append(x)
                    x = prev[x]
                return path[::-1]
            if y not in prev:
                prev[y] = x
                queue.append(y)
    raise ValueError("缺少闭环证据")


def dependencies(graph):
    recipes, producers = graph["recipes"], graph["producers"]
    # Unknown producers cannot establish a mandatory dependency.
    possible = {x for x, ids in producers.items() if x not in graph["routes"] and ids
                and not graph.get("mobSources", {}).get(x)
                and all(not recipes[r].get("blockedReason") for r in ids)}
    todo = [possible]
    while todo:
        group = todo.pop()
        evidence = {}
        # Each producer needs at least one mandatory slot entirely inside the
        # group. Remove outside alternatives, then split and recheck each SCC.
        while group:
            evidence = {}
            for x in sorted(group):
                proof = []
                for rid in sorted(producers[x]):
                    slots = [{"slot": i, "machine": bool(slot.get("machine")), "choices": sorted(slot["alts"])}
                             for i, slot in enumerate(recipes[rid]["inputs"], 1)
                             if slot["alts"] and group.issuperset(slot["alts"])]
                    if not slots:
                        break
                    proof.append({"recipe": rid, "slots": slots})
                else:
                    evidence[x] = proof
            if len(evidence) == len(group):
                break
            group = set(evidence)
        if not group:
            continue
        edges = {x: {v for row in rows for slot in row["slots"] for v in slot["choices"]}
                 for x, rows in evidence.items()}
        for part in components(edges):
            if part != group:
                todo.append(part)
                continue
            start = min(group)
            path = witness(edges, start)
            steps = []
            for x, y in zip(path, path[1:]):
                steps.append(next({"output": x, "recipe": row["recipe"], "input": y, **slot}
                                  for row in evidence[x] for slot in row["slots"] if y in slot["choices"]))
            yield dict(kind="dependency", item=start, inputs=evidence, path=path, steps=steps,
                       recipes=sorted({r["recipe"] for rows in evidence.values() for r in rows}))


def required_loop(evidence, anchor, targets):
    """Propagate the absence of a first copy, not the presence of a free seed."""
    if anchor not in evidence:
        return
    depth, proof = {anchor: 0}, {}
    while True:
        added = {}
        for item, rows in evidence.items():
            if item in proof:
                continue
            checks = []
            for row in rows:
                choices = [s for s in row["slots"] if all(x in depth for x in s["choices"])]
                if not choices:
                    break
                slot = min(choices, key=lambda s: (max(depth[x] for x in s["choices"]),
                                                    len(s["choices"]), s["choices"]))
                checks.append({"output": item, "recipe": row["recipe"], **slot})
            else:
                proof[item] = checks
                if item != anchor:
                    added[item] = 1 + max(depth[x] for s in checks for x in s["choices"])
        if not added:
            break
        depth.update(added)
    if anchor not in proof:
        return
    # Keep the mandatory slots for every producer, including every tag choice.
    todo, seen, steps = deque([anchor]), set(), []
    while todo:
        item = todo.popleft()
        if item not in seen:
            seen.add(item)
            steps.extend(proof[item])
            for s in proof[item]:
                todo.extend(s["choices"])
    return {"anchor": anchor, "steps": steps, "targets": sorted(set(targets) & depth.keys())}


def dependency_key(identity, aliases):
    # Preserve original recipe IDs and slot numbers in the proof and links.
    # Only the whitelist key uses the canonical ID and unordered mandatory slots.
    inputs = {x: sorted((aliases.get(p["recipe"], p["recipe"]),
                         sorted((s["machine"], s["choices"]) for s in p["slots"])) for p in rows)
              for x, rows in identity["inputs"].items()}
    return {**identity, "inputs": inputs, "recipes": sorted(aliases.get(r, r) for r in identity["recipes"])}


def inspect(graph, quests, rules, aliases=None):
    def key(row, identity):
        return dependency_key(identity, aliases or {}) if row["kind"] == "dependency" else identity

    rows = list(dependencies(graph))
    health = graph.get("health", {})
    for row in rows:
        row["requiredLoops"] = [loop for anchor in health.get("cycleProbes", [])
                                if (loop := required_loop(row["inputs"], anchor, health.get("targets", {})))]
    book = quests["book"]["quests"]
    edges = {x: set(q["parents"]).intersection(book) for x, q in book.items()}
    for group in components(edges):
        internal = {x: sorted(edges[x] & group) for x in group}
        start = min(group)
        rows.append(dict(kind="quest_cycle", item=start, quest=start, inputs=internal, recipes=[],
                         path=witness(internal, start), titles={x: book[x].get("title", x) for x in group}))
    active, ignored = classify(sorted(rows, key=lambda r: r["item"]), rules, identity_key=key)
    inactive = set(graph.get("solver", {}).get("inactive", ()))
    for category, dest in (("active", active), ("ignored", ignored)):
        dest.extend(r for r in quests["audit"][category] if r["kind"] == "cycle")
    for row in active + ignored:
        if row["kind"] == "dependency":
            row["verification"] = "首件来源待核实"
            for step in row["steps"]:
                step["review"] = first_copy.review_step(graph, step, inactive)
        elif row["kind"] == "quest_cycle":
            row["verification"] = "任务配置存在回路"
        else:
            row["verification"] = "期望产量待核实" if row.get("uncertain") else "配方收支存在增殖"
    evidence = health.get("evidence", {})
    return {"active": active, "ignored": ignored, "interactions": health.get("interactions", {}),
            "evidence": {k: v for k, v in evidence.items() if k != "statuses"}}

TITLES = {"dependency": "缺少首件来源", "quest_cycle": "任务前置循环", "cycle": "往返净增殖"}


def markdown(report, name, limit=None):
    rows = report["active"]
    lines = [f"## 循环检查 · {name} · 发现 {len(rows)} 组 · 已豁免 {len(report['ignored'])} 组", "",
             "图谱缺少入口时需核对来源，尚不能据此断定游戏内无法取得。依赖箭头表示左侧需要右侧。每组展示一条回路，全部配方和必需槽位见 cycle_report.json。",
             "检查特殊来源时请核对任务奖励、遗迹、维度、掉落及模组交互。增殖按期望产量计算。", ""]
    evidence = report.get("evidence", {})
    if evidence:
        lines.extend(["### 来源证据", "", " · ".join(f"{k} {v}" for k, v in sorted(evidence["counts"].items())),
                      "", "实测只覆盖指定行为。区块生成、前置和替代取得途径需分别核实。", ""])
        for mod, reason in evidence.get("skipped", {}).items():
            lines.append(f"- `{mod}` · UNSUPPORTED · {reason}")
        for item, entries in evidence["observations"].items():
            for entry in entries:
                source = entry.get("machine") or f"{entry.get('dimension')}` · `{entry.get('biome')}"
                lines.append(f"- `{item}` · {entry['status']} · `{source}` · {entry['reason']}")
        for machine, gap in evidence["removedMachines"].items():
            outputs = sorted(gap["dependentOutputs"])
            lines.append(f"- `{machine}` 合成已移除，暂未找到其他机器来源。"
                         f"已知配方仅依赖该设备的未解锁产物 {len(outputs)} 项。")
            for entry in gap["removed"]:
                lines.append(f"  - `{entry['recipe']}` · `{entry.get('file')}`")
            for output in outputs[:limit]:
                lines.append(f"  - `{output}` · " + "、".join(gap["dependentOutputs"][output]))
        lines.append("")
    lines.extend(assumptions.describe(report.get("assumptions", {}), limit))
    trial = report.get("trial")
    if trial and not limit:
        lines.extend(["### 首件来源试算", "", "仅增加候选路线，保留其他原料和设备条件。试算不改变实际可达性和 CI 判定。", ""])
        for change in trial["alternatives"]:
            lines.append(f"- `{change['output']}` · `{change['from']}` → `{change['to']}`")
        if trial.get("skipped"):
            lines.append("跳过试算 · " + trial["skipped"])
        else:
            lines.extend(["", "| 模拟 | 新增可达资源 | 打通目标 | 仍缺目标 |", "| --- | ---: | --- | --- |"])
            for case in trial["cases"]:
                lines.append(f"| {case['label']} | {case['added']} | {'、'.join(case['unlocked']) or '—'} | "
                             f"{'、'.join(case['missing']) or '—'} |")
        lines.append("")
    for item in report.get("startupSearch", []):
        lines.extend([f"### 自动启动搜索 · `{item['target']}` · {item['pool']}", ""])
        if item.get("skipped"):
            lines.extend([item["skipped"], ""])
            continue
        outcome = f"最少 {item['minimum']} 项，命中 {item['count']} 组" if item['minimum'] else "搜索范围内未命中"
        lines.append(f"- 组内候选 {len(item['candidates'])} 项，试算 {item['tested']} 组，{outcome}"
                     + (" · 已达预算，未穷举" if item['truncated'] else ""))
        lines.append(f"- 已保存 {len(item['plans'])} 组，其中 {item['missingRebuild'].count([])} 组满足全部再制前置。")
        for example in item['examples']:
            lines.append(f"- {'、'.join(example['seeds'])} · 另解锁 {example['gain']} 项")
        lines.extend(["按当前宽松图计算，未验证首件可得、数量或持续供应。完整候选与方案见 cycle_report.json。", ""])
    for trial in report.get("jointTrials", []):
        lines.extend([f"### 联合试算 · `{trial['target']}`", ""])
        if trial.get("skipped"):
            lines.extend([trial["skipped"], ""])
            continue
        lines.extend([trial["scope"], "", "| 补入资源 | 目标可达 | 额外解锁 | 尚缺再制条件 |",
                      "|---|---|---:|---|"])
        for c in trial["cases"]:
            lines.append(f"| {'、'.join(c['seeds']) or '原图'} | {'是' if c['reached'] else '否'} "
                         f"| {c['gain']} | {'、'.join(c['gaps']) or '—'} |")
        lines.append("")
    if info := report.get("scanCoverage"):
        summary = (f"活动循环物品 {info['cycleItems']}，自动选择 {info['automatic']} 个物品，"
                   f"追查最深 {info['maxDepth']} 层。")
        if info.get("hasServer"):
            summary += (f"服务端同时定向扫描战利品和结构模板 {info['targeted']}，未覆盖 {len(info['missing'])}。"
                        f"战利品表读取失败 {info['lootErrors']}，模板读取失败 {info['structureErrors']}。")
        else:
            summary += "静态图独立求解，服务端实际扫描范围见双图对账。"
        lines.extend(["### 循环物品定向扫描", "", summary, "未扫描和扫描未命中都不能证明游戏内没有来源。", ""])
        if counts := info.get("cycleStatusCounts"):
            lines.extend(["活动循环物品核查结果为" + "、".join(
                f"{first_copy.SCAN_LABELS[x]} {counts[x]}" for x in first_copy.SCAN_LABELS if counts.get(x)) + "。", ""])
        if info.get("supplemented"):
            lines.append(f"同次服务端索引补查 {len(info['supplemented'])} 个静态清单以外的物品。")
        if info.get("indexWarning"):
            lines.append(info["indexWarning"])
        if info.get("hasServer") and info["missing"] and limit:
            lines.append("待扫描示例 " + "、".join(info["missing"][:limit]))
    if not limit:
        lines.extend(first_copy.describe(report.get("firstCopy", {})))
    events = report.get("interactions", {})
    if PROBE and events.get("server"):
        lines.extend(PROBE.lines(events["server"]))
    for stop in events.get("exits", []):
        lines.extend([f"**水锅交互中断** · `{stop['file']}` · {len(stop['inputs'])} 种输入在消耗及产出前执行 "
                      "`event.cancel()`，未计为可用路线。", ""])
    if not limit and events.get("registrations"):
        lines.extend(["### KubeJS 方块交互覆盖", ""])
        for entry in events["registrations"]:
            lines.append(f"- `{entry['file']}` · {entry['event']} {entry.get('block', '')} · {entry['status']}")
        lines.append("")
    for kind, title in TITLES.items():
        group = [r for r in rows if r["kind"] == kind]
        lines.extend([f"### {title}（{len(group)}）", ""])
        for r in group[:limit]:
            lines.append(f"- `{r['id']}` · {r['verification']}")
            heading = len(lines) - 1
            for rid, reason in r.get("runtimeDifferences", {}).items():
                lines.append(f"  - 涉及对账差异 `{rid}` · {reason}")
            if kind == "dependency":
                lines[heading] += f" · {len(r['inputs'])} 种资源 · {len(r['recipes'])} 条配方"
                for loop in r.get("requiredLoops", []):
                    lines.append(f"  - 首件核对 `{loop['anchor']}`，以下每条配方至少有一个槽位无法从组外满足。"
                                 "受影响目标 " + "、".join(loop["targets"]))
                    for slot in loop["steps"]:
                        lines.append(f"    - `{slot['output']}` → " + " 或 ".join(slot["choices"]) +
                                     f" · `{slot['recipe']}`" +
                                     (f" · `{slot['origin']}`" if slot.get("origin") else ""))
                lines.append("  - 组内回路示例")
                for step in r["steps"]:
                    tag = "机器" if step["machine"] else "原料"
                    origin = f" · `{step['origin']}`" if step.get("origin") else ""
                    lines.append(f"  - `{step['output']}` → `{step['input']}` · {tag}槽 {step['slot']} · `{step['recipe']}`{origin}")
                    review = step.get("review", {})
                    if review.get("alternatives"):
                        lines.append(f"    - {review['total']} 条启用配方中，{len(review['alternatives'])} 条"
                                     f"无需直接使用 `{step['input']}`，仍需核对上游前置。")
                        for choices in review["shared"][:limit]:
                            lines.append("    - 共同缺口 · " + " 或 ".join(choices[:limit]) +
                                         (" 等" if limit and len(choices) > limit else ""))
            elif kind == "quest_cycle":
                lines[heading] += " · " + " → ".join(f"{r['titles'][x]} (`{x}`)" for x in r["path"])
            else:
                lines[heading] += " · " + " → ".join(r["inputs"]) + f" · {r['factor']:.5g} 倍"
                if r["uncertain"]:
                    lines[heading] += "（含概率或标签产出，需核实）"
                lines.extend(f"  - `{rid}` · 单位产出 {rate}" for rid, rate in zip(r["recipes"], r["rates"]))
        if limit and len(group) > limit:
            lines.append("- 其余条目见 cycle_report.md")
        lines.append("")
    lines.extend(f"- 已豁免 `{r['id']}` · {r['item']} · {r['rule'].get('reason', '未备注')}" for r in report["ignored"])
    return "\n".join(lines) + "\n"


def annotate(report, graph, records, aliases, data):
    # Keep diagnostics out of the identity used for exceptions and trend comparison.
    origins = {r["id"]: r.get("file") or r.get("jar") or r.get("layer") for r in records}
    priorities = {r["id"]: r["json"]["priority"] for r in records
                  if isinstance(r.get("json"), dict) and "priority" in r["json"]}
    changes = {r["id"]: r.get("reason", "内容差异") for r in data.get("changed", [])}
    for key, label in (("staticOnly", "仅静态"), ("runtimeOnly", "仅运行时"), ("unverified", "编码无法核对")):
        changes.update(dict.fromkeys(data.get(key, []), label))
    for row in report["active"] + report["ignored"]:
        if row["kind"] == "dependency":
            details = {}
            for rid in row["recipes"]:
                recipe = graph["recipes"].get(rid, {})
                source = recipe.get("source", rid)
                tools = [s["raw"] for s in recipe.get("inputs", []) if s.get("tool")]
                if tools or source in priorities:
                    details[rid] = {"tools": tools, "priority": priorities.get(source)}
            row["recipeDetails"] = details
        steps = list(row.get("steps", []))
        for loop in row.get("requiredLoops", []):
            steps.extend(loop["steps"])
        for step in steps:
            rid = step["recipe"]
            source = graph["recipes"].get(rid, {}).get("source", rid)
            if origins.get(source):
                step["origin"] = origins[source]
        hits = {}
        for rid in row.get("recipes", []):
            source = graph["recipes"].get(rid, {}).get("source", rid)
            key = aliases.get(source, source)
            if key in changes:
                hits[rid] = changes[key]
        if hits:
            row["runtimeDifferences"] = hits


def runtime_aliases(folder):
    diff = folder / "runtime_diff.json"
    aliases, data = {}, {}
    if diff.is_file():
        data = json.loads(diff.read_text("utf8"))
        if data.get("graphSource", {}).get("source") == "runtime":
            aliases = {p["runtime"]: p["static"] for kind in ("matchedAuto", "renumbered")
                       for p in data.get(kind, [])}
    return aliases, data


def upgrade_control(graph):
    """Hold reachability fixed and isolate membership changes caused by upgrade alternatives."""
    upgrades = {row["recipe"] for row in graph.get("health", {}).get("upgradeTrials", [])
                if row.get("verified") and row.get("recipe")}
    if not upgrades:
        return None
    producers = {item: [rid for rid in ids if rid not in upgrades] for item, ids in graph["producers"].items()}
    groups = [sorted(group["inputs"]) for group in dependencies(dict(graph, producers=producers))]
    return dict(excluded=sorted(upgrades), members=sorted(groups))


def write_reports(folder, graph, quests, rules, records=()):
    aliases, data = runtime_aliases(folder)
    report = inspect(graph, quests, rules, aliases)
    quests["assumptions"] = report["assumptions"] = assumptions.quest_impact(
        graph.get("health", {}).get("assumptions", {}), graph["routes"], quests["book"]["quests"])
    quests["firstCopy"] = report["firstCopy"] = first_copy.collect(graph, quests)
    health = graph.get("health", {})
    quests["scanCoverage"] = report["scanCoverage"] = scan_plan.overview(
        health.get("scanPlan", {}), health.get("interactions", {}).get("server", {}), report["active"], report["firstCopy"])
    if control := upgrade_control(graph):
        quests["upgradeControl"] = report["upgradeControl"] = control
    report["conflicts"] = quests.get("audit", {}).get("conflicts", {})
    impact = quests.get("audit", {}).get("conflictImpact", {})
    if impact:
        report["conflictProbe"] = {"counts": impact["counts"], "lost": len(impact["lost"]) if "lost" in impact else None}
        if risk := impact.get("firstSource"):
            report["conflictProbe"]["firstSource"] = risk["counts"]
            report["conflictProbe"]["highRisk"] = [k for k, v in risk["items"].items() if v["status"] == "high"]
    from recipe_graph.graph.startup import search
    quests["startupSearch"] = report["startupSearch"] = []
    for spec in graph.get("health", {}).get("startupSearch", []):
        target = spec["target"]
        group = next((r for r in report["active"] if r["kind"] == "dependency" and target in r["inputs"]), None)
        if not group:
            report["startupSearch"].append(dict(spec, skipped="目标不在活动依赖组中"))
            continue
        solver = graph["solver"]
        inactive = set(solver["inactive"])
        rows = [r for k, r in graph["recipes"].items() if k not in inactive]
        phases = {x: route["phase"] for x, route in graph["routes"].items()}
        report["startupSearch"].append(search(rows, [*solver["roots"], solver["gates"]], phases,
                                              group["inputs"], target, spec["pool"], spec["depth"]))
    report["jointTrials"] = graph.get("health", {}).get("jointTrials", [])
    report["trial"] = graph.get("health", {}).get("cycleTrial", {})
    annotate(report, graph, records, aliases, data)
    regression.write_snapshot(folder, graph, report, quests["audit"], data, aliases)
    (folder / "cycle_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf8")
    (folder / "cycle_report.md").write_text(markdown(report, folder.name), encoding="utf8")
    quests["cycleMembers"] = {row["id"]: sorted(row["inputs"]) for row in report["active"]
                              if row["kind"] == "dependency"}
    quests["cycleGate"] = [{k: v for k, v in row.items() if k not in ("inputs", "recipes")}
                           for row in report["active"] if row["kind"] == "dependency"]
    return report


def dependency_changes(old, now):
    # SCCs are disjoint in a single graph. Record all overlaps, including splits and merges.
    previous = {item: key for key, row in old.items() if row["kind"] == "dependency"
                for item in row.get("inputs", {})}
    changes = []
    for key, row in sorted(now.items()):
        if key in old or row["kind"] != "dependency":
            continue
        members = set(row["inputs"])
        for prior in sorted({previous[x] for x in members if x in previous}):
            before = old[prior]["inputs"]
            added, removed = sorted(members - before.keys()), sorted(before.keys() - members)
            status = ("EXPANDED" if added and not removed else "SHRUNK" if removed and not added
                      else "RESHAPED" if added else "CHANGED")
            def by_id(inputs):
                return {(item, r["recipe"]): sorted((s["machine"], sorted(s["choices"])) for s in r["slots"])
                        for item, rows in inputs.items() for r in rows}
            a, b = by_id(before), by_id(row["inputs"])
            # Compare only the internal proof. Matching slots do not imply equivalent recipes.
            def candidates(keys, signatures):
                groups = defaultdict(list)
                for item, rid in keys:
                    slots = tuple((machine, tuple(options)) for machine, options in signatures[item, rid])
                    groups[item, slots].append(rid)
                return groups
            gone = candidates(a.keys() - b.keys(), a)
            fresh = candidates(b.keys() - a.keys(), b)
            replacements = []
            for pair in sorted(gone.keys() & fresh.keys()):
                if len(gone[pair]) != 1 or len(fresh[pair]) != 1:
                    continue
                left, right = gone[pair][0], fresh[pair][0]
                replacements.append(dict(item=pair[0], previous=left, current=right,
                                         before=old[prior].get("recipeDetails", {}).get(left),
                                         after=row.get("recipeDetails", {}).get(right)))
            changes.append(dict(previous=prior, current=key, item=row["item"], status=status,
                                sameSlotCandidates=replacements,
                                added=added, removed=removed, before=len(before), after=len(members),
                                recipesAdded=sorted(b.keys() - a.keys()), recipesRemoved=sorted(a.keys() - b.keys()),
                                slotsChanged=sorted(k for k in a.keys() & b.keys() if a[k] != b[k])))
    return changes


def cycle_trend(report, baseline):
    old = {r["id"]: r for r in baseline["active"]}
    now = {r["id"]: r for r in report["active"]}
    ignored = {r["id"] for r in report["ignored"]}

    def entries(keys, source):
        return [{k: source[key][k] for k in ("id", "kind", "item")} for key in sorted(keys)]

    return {"dependencyChanges": dependency_changes(old, now),
            "added": entries(now.keys() - old.keys(), now),
            "retained": entries(now.keys() & old.keys(), now),
            "removed": entries(old.keys() - now.keys() - ignored, old),
            "waived": entries(old.keys() & ignored, old)}


def trend_summary(folder, report, previous, run):
    path = previous / "cycle_report.json" if previous else None
    output = {"baseline": None}
    message = ""
    if path and path.is_file():
        prior = json.loads(path.read_text("utf8"))
        output.update(cycle_trend(report, prior))
        if "coverageReference" in report:
            if "coverageReference" not in prior:
                output["coverage"] = {"warning": "上次报告未记录解析覆盖明细，无法逐配方核对。"}
            else:
                try:
                    output["coverage"] = coverage_trend.compare(report["coverageReference"], prior["coverageReference"])
                except ValueError:
                    output["coverage"] = {"warning": "上次报告的整合包、图类型或解析覆盖格式不匹配，已跳过对比。"}
        graph_file = folder / "recipe_graph.json"
        if graph_file.is_file() and any(d["removed"] for d in output["dependencyChanges"]):
            graph = json.loads(graph_file.read_text("utf8"))
            known = graph["producers"].keys() | graph["consumers"].keys() | graph["routes"].keys()
            for change in output["dependencyChanges"]:
                removed = set(change["removed"])
                change["removedReachable"] = sorted(removed & graph["routes"].keys())
                change["removedUnreachable"] = sorted((removed & known) - graph["routes"].keys())
                change["removedUnknown"] = sorted(removed - known)
        output["baseline"] = run or previous.name
        message = f"### 循环变化 · {folder.name} · 对比 {output['baseline']}\n\n"
        for key, title in (("added", "新增"), ("retained", "延续"), ("removed", "移出"), ("waived", "转为豁免")):
            rows = output[key]
            message += f"- {title} {len(rows)} 组"
            if rows and key != "retained":
                message += " · " + "、".join(f"`{row['item']}`" for row in rows[:5])
            message += "\n"
        for delta in output["dependencyChanges"][:10]:
            message += (f"- {delta['status']} · `{delta['item']}` · {delta['before']} → {delta['after']} 个节点"
                        f" · 必需槽位变化 {len(delta['slotsChanged'])} 项\n")
            for k, label in (("added", "新增节点"), ("removed", "移出节点")):
                if delta[k]:
                    message += f"  - {label} · " + "、".join(delta[k][:10]) + "\n"
            if delta["removed"] and "removedReachable" in delta:
                message += (f"  - 移出该组后可达 {len(delta['removedReachable'])}，"
                            f"仍不可达 {len(delta['removedUnreachable'])}，当前图未收录 {len(delta['removedUnknown'])}\n")
            for match in delta["sameSlotCandidates"][:10]:
                message += (f"  - `{match['item']}` 组内必需槽相同，候选配方 `{match['previous']}` → "
                            f"`{match['current']}`，需另核对完整配方\n")
                if match["before"] or match["after"]:
                    def detail(side):
                        if not side:
                            return "无记录"
                        tools = "、".join(" 或 ".join(slot) for slot in side["tools"]) or "无"
                        priority = side["priority"] if side["priority"] is not None else "未记录"
                        return f"工具或催化剂 {tools}，优先级 {priority}"
                    message += f"    - {detail(match['before'])} → {detail(match['after'])}\n"
        message += "\n按阻断 ID 比较，证据变化可能同时产生移出和新增。\n\n"
    if "coverage" in output:
        message += "\n" + "\n".join(coverage_trend.describe(output["coverage"], "上次完成 " + str(output["baseline"]))) + "\n"
    (folder / "cycle_trend.json").write_text(json.dumps(output, ensure_ascii=False, indent=2), "utf8")
    return message


def enforce(folders, summary, previous=None, run=None, *, mode="strict", reference=None, reference_run=None):
    from recipe_graph.reporting import offline
    failed = False
    for folder in folders:
        report = json.loads((folder / "cycle_report.json").read_text("utf8"))
        baseline = previous
        if previous and len(folders) > 1:
            baseline = previous / ("live" if folder.name == "live" else "static")
        message = trend_summary(folder, report, baseline, run) + markdown(report, folder.name, 4)
        trend, ref, blocked = None, None, False
        if (folder / regression.FILE).is_file() or mode == "incremental":
            source = "live" if folder.name == "live" else "static"
            ref = reference / source if reference and len(folders) > 1 else reference
            blocked, details = regression.evaluate(folder, mode, ref, reference_run)
            message = details + message
            trend = json.loads((folder / "ci_trend.json").read_text("utf8"))
        if conflicts := report.get("conflicts"):
            message += (f"\n配方冲突 · {folder.name} · 已解析 {conflicts['parsed']}/{conflicts['total']} · "
                        f"完全相同 {conflicts['exact']} 对 · 部分重叠 {conflicts['partial']} 对 · "
                        f"额外策略命中 {len(conflicts['blocking'])} 对。详见异常检查和 audit_report.json。\n")
            blocked |= bool(conflicts["blocking"])
        if probe := report.get("conflictProbe"):
            message += "服务端冲突探针（MATCHED 仅表示输入匹配） · " + "、".join(f"{k} {n}" for k, n in probe["counts"].items())
            if probe["lost"] is not None:
                message += f" · 独立试算失去来源 {probe['lost']} 项（不参与阻断）"
            message += "\n"
            if counts := probe.get("firstSource"):
                message += (f"首件检查 · 高风险 {counts.get('high', 0)} · 待核实 {counts.get('review', 0)}"
                            f" · 试算仍可达 {counts.get('retained', 0)}（不参与阻断）\n")
                message += "".join(f"- `{x}`\n" for x in probe["highRisk"])
        print(message)
        if summary:
            with summary.open("a", encoding="utf8") as f:
                f.write(message)
        result = report.get("interactions", {}).get("server", {}).get("result")
        reason = PROBE.failure(result) if PROBE else None
        if reason:
            print(reason)
            blocked = True
        blocked |= mode == "strict" and bool(report["active"])
        failed |= blocked
        if (folder / "index.html").is_file():
            # Keep independent sources of failure separate, including stricter conflict policies.
            gate = dict(mode=mode, blocked=blocked, trend=trend, labels=regression.LABELS, probeFailure=reason,
                        identities=offline.trend_names(folder, ref, trend),
                        conflictBlocks=(conflicts or {}).get("blocking", []),
                        strictBlocks=[r["id"] for r in report["active"]] if mode == "strict" else [],
                        questCycles=[r for r in report["active"] if r["kind"] == "quest_cycle"],
                        cycles=json.loads((folder / "cycle_trend.json").read_text("utf8")))
            offline.attach(folder, "gate", gate, key="gateDigest", expected=offline.gate_digest(folder))
    return 5 if failed else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", nargs="+", type=Path)
    parser.add_argument("--summary", type=Path)
    parser.add_argument("--previous", type=Path, help="上次报告目录，双图模式下需包含 static 和 live 子目录")
    parser.add_argument("--run", help="用于摘要的基线标识")
    parser.add_argument("--mode", choices=("incremental", "strict"), default="strict")
    parser.add_argument("--baseline", type=Path, help="阻断基线目录，与循环趋势独立")
    parser.add_argument("--baseline-run")
    args = parser.parse_args()
    raise SystemExit(enforce(args.folders, args.summary, args.previous, args.run, mode=args.mode,
                             reference=args.baseline, reference_run=args.baseline_run))
