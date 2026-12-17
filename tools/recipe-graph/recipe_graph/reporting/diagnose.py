"""Read an offline report as bounded JSON, without executing any pack or page code."""
import argparse
from collections import Counter, deque
import json
from pathlib import Path
import sys

from recipe_graph.paths import OUT_DIR
from recipe_graph.graph.input_gaps import TRIAGE
from recipe_graph.reporting import offline

SCHEMA = "recipe-graph.diagnose/v1"
PHASES = ("strict", "exploration_or_assumed", "accepted_drop", "pending_drop")


def read_report(path):
    data = offline.read_block(path, offline.GRAPH)
    if data is None:
        raise ValueError("缺少配方图谱数据")
    if not isinstance(data, dict) or not isinstance(data.get("recipes"), dict) or "graph" not in data.get("views", {}):
        raise ValueError("图谱格式不兼容")
    return data


class Report:
    def __init__(self, data, limit=6, offset=0, *, reports=None):
        self.data, self.limit, self.offset = data, limit, offset
        self.reports = reports or {}
        self.recipes = data["recipes"]
        self.routes = data["views"]["graph"]
        self.health = data.get("health") or {}
        self.reconciliation = (data.get("runtime") or {}).get("reconciliation", {})
        self.info = data.get("diagnostics", {})
        self.evidence = self.health.get("evidence", {})
        self.travel_gaps = self.evidence.get("removedTravel", {})
        self.machine_gaps = self.evidence.get("removedMachines", {})
        self.quests = data.get("questReport") or {}
        self.yields = self.quests.get("audit", {}).get("coverage", {})
        self.conflict_impact = self.quests.get("audit", {}).get("conflictImpact", {})
        self.trade_checks = self.quests.get("audit", {}).get("stats", {}).get("tradeChecks", [])
        self.indirect = self.quests.get("audit", {}).get("stats", {}).get("indirectTrades", [])
        self.book = self.quests.get("book", {})
        self.names = data.get("names", {})
        self.producers, self.consumers = {}, {}
        self.items = set(self.routes) | set(data.get("drops", {}))
        for rid, row in self.recipes.items():
            for x in row[2]:
                self.producers.setdefault(x, set()).add(rid)
            for slot in row[1]:
                for x in slot[0]:
                    self.consumers.setdefault(x, set()).add(rid)
        self.items.update(self.producers)
        self.items.update(self.consumers)
        self.trade_scan = self.health.get("interactions", {}).get("server", {}).get("trades")
        self.sales = {}
        for offer in (self.trade_scan or {}).get("offers", []):
            self.sales.setdefault(offer["result"][0], []).append(offer)
        self.items.update(self.sales)

    def page(self, values):
        return {"total": len(values), "offset": self.offset,
                "rows": values[self.offset:self.offset + self.limit]}

    def scan_coverage(self):
        scan = self.quests.get("scanCoverage")
        if not scan:
            return None
        result = {k: self.page(v) if isinstance(v, list) else v for k, v in scan.items()}
        if preflight := result.get("staticPlan"):
            result["staticPlan"] = {k: self.page(v) if isinstance(v, list) else v for k, v in preflight.items()}
        return result

    def scan(self, key, members=None):
        from recipe_graph.checks.first_copy import SCAN_LABELS
        status = (key or "").upper()
        if status and status not in SCAN_LABELS:
            raise ValueError("未知扫描结论，可用 " + "、".join(SCAN_LABELS))
        rows = []
        for item, check in sorted(self.quests.get("firstCopy", {}).items()):
            if members is not None and item not in members:
                continue
            scan = check.get("sourceScan", {})
            if status and status != scan.get("status"):
                continue
            rows.append(dict(item=item, verdict=check.get("status"), status=scan.get("status"),
                             label=scan.get("label"), coverage=scan.get("coverage"),
                             supplemented=scan.get("supplemented"), depth=len(check.get("scanPath", [])) - 1
                             if check.get("scanPath") else None))
        return self.page(rows)

    def label(self, x):
        return {k: table[x] for k, table in self.names.items() if x in table}

    def state(self, x):
        phase = self.info.get("phases", {}).get(x)
        return {"status": self.evidence.get("statuses", {}).get(x),
                "observations": self.evidence.get("observations", {}).get(x, []),
                "removedRecipes": self.evidence.get("removedRoots", {}).get(x) or
                                  self.machine_gaps.get(x, self.travel_gaps.get(x, {})).get("removed", []),
                "assumptions": {k: check["items"][x] for k, check in self.health.get("assumptions", {}).items()
                                if x in check["items"]},
                "simulatedConflictLoss": self.conflict_impact.get("causes", {}).get(x),
                "missingTravelItems": [k for k, v in self.travel_gaps.items() if x in v["destinations"]],
                "missingMachines": [m for m, gap in self.machine_gaps.items() if x in gap["dependentOutputs"]],
                "id": x, "reachable": x in self.routes, "via": self.routes.get(x),
                "phase": PHASES[phase] if phase is not None else None}

    def recipe(self, rid, chosen=None):
        row = self.recipes[rid]
        slots = []
        for i, (alts, raw, count, unit, machine, tool) in enumerate(row[1]):
            available = [x for x in alts if x in self.routes]
            amounts = self.data.get("inputCounts", {}).get(rid, {}).get(str(i))
            if amounts is not None:
                count = amounts.get(chosen[i]) if chosen and i < len(chosen) else None
            gap = self.health.get("inputGaps", {}).get(rid, {}).get(str(i + 1))
            slots.append({**({"inputGap": gap} if gap else {}), "slot": i + 1, "role": "machine" if machine else "tool" if tool else "input",
                          "raw": raw[:self.limit], "count": count, "unit": unit,
                          **({"countByInput": self.page(sorted(amounts.items()))} if amounts is not None else {}),
                          "choices": len(alts), "examples": alts[:self.limit],
                          "reachableChoices": len(available), "witness": next(iter(available), None),
                          "chosen": chosen[i] if chosen and i < len(chosen) else None})
        source = self.info.get("sources", {}).get(rid, rid)
        evidence = self.data.get("mining", {}).get("sources", {}).get(rid)
        if evidence:
            evidence = dict(evidence, sources=self.page(sorted(evidence.get("sources", {}).items())))
        return {"id": rid, "type": row[0], "mining": evidence, "bee": self.data.get("bees", {}).get(rid), "source": source, "origin": self.info.get("origins", {}).get(source),
                "yieldSkipReason": self.yields.get("skipDetails", {}).get(source),
                "runtimeEvidence": self.reconciliation.get(source),
                "blockedReason": self.health.get("blockedRecipes", {}).get(rid),
                "missingSlots": [s["slot"] for s in slots if not s["reachableChoices"]],
                "blockYield": self.data.get("blockYields", {}).get(rid),
                "inputs": slots, "outputs": row[2], "outputCount": row[5], "chances": row[3]}

    def quest(self, key):
        q = self.book["quests"][key]
        return {"id": key, "title": q.get("title"), "chapter": self.book["chapters"].get(q["chapter"]),
                "tradeChecks": self.page([r for r in self.trade_checks if r["quest"] == key]),
                "indirectTrades": self.page([r for r in self.indirect if key in (r["quest"], r["parent"])]),
                "parents": q["parents"], "tasks": [{"item": t.get("item"), "type": t["type"],
                 "reachable": t.get("reachable"), "count": t.get("count")} for t in q["tasks"]]}

    def cycles(self, x):
        hits = []
        for row in self.quests.get("cycleGate", []):
            members = self.quests.get("cycleMembers", {}).get(row["id"])
            known = row["path"] + [s["output"] for loop in row.get("requiredLoops", []) for s in loop["steps"]]
            if x in (members if members is not None else known):
                hits.append(row["id"])
        return hits

    def item(self, x):
        if x not in self.items:
            raise KeyError(x)
        ids = sorted(self.producers.get(x, ()), key=lambda key: (key != self.routes.get(x), key))
        producers = self.page(ids)
        producers["rows"] = [self.recipe(key, self.info.get("chosen", {}).get(x) if key == self.routes.get(x)
                                         else None) for key in producers["rows"]]
        quests = [key for key, q in self.book.get("quests", {}).items()
                  if any(t.get("item") == x or x in t.get("members", []) for t in q["tasks"])]
        cold = self.conflict_impact.get("coldStart", {})
        return {**self.state(x),
                "dropCounts": self.page([{"mob": m, "entries": self.data["dropCounts"][m][x]}
                                         for m in self.data.get("drops", {}).get(x, [])
                                         if x in self.data.get("dropCounts", {}).get(m, {})]),
                "tradeOffers": self.page(self.sales.get(x, [])) if self.trade_scan else None,
                "tradeChecks": self.page([r for r in self.trade_checks if r["item"] == x]),
                "indirectTrades": self.page([r for r in self.indirect if x == r["item"] or x in r["used"]]),
                "firstSourceRisk": self.conflict_impact.get("firstSource", {}).get("items", {}).get(x),
                "coldStartLoss": cold.get("causes", {}).get(x),
                "firstSourceEvidence": cold.get("firstSources", {}).get(x),
                "dependentOutputs": self.page(sorted(self.machine_gaps.get(x, {}).get("dependentOutputs", {}))),
                "names": self.label(x), "cycles": self.cycles(x),
                "producers": producers, "consumers": self.page(sorted(self.consumers.get(x, ()))),
                "quests": self.page(quests), "drops": self.page(sorted(self.data.get("drops", {}).get(x, []))),
                "audit": self.page([{"id": row["id"], "kind": row["kind"], "status": category}
                                    for category in ("active", "review", "ignored")
                                    for row in self.quests.get("audit", {}).get(category, []) if row.get("item") == x
                                    or (row["kind"] == "conflict" and any(v[0] == x for v in row["outputs"]))
                                    or any(v[0] == x for group in row.get("process", {}).get("results", []) for v in group)])}

    def trace(self, target):
        if target not in self.items:
            raise KeyError(target)
        queue, seen, rows = deque([target]), {target}, []
        while queue and len(rows) < self.limit:
            x = queue.popleft()
            node = self.state(x)
            node["cycles"] = self.cycles(x)
            if x in self.routes:
                if "chosen" not in self.info:
                    raise ValueError("旧版报告没有记录实际选用的前置，请重新生成图谱")
                inputs = self.info["chosen"].get(x, [])
                node["inputs"] = inputs
            else:
                gaps = []
                for key in sorted(self.producers.get(x, ())):
                    rec = self.recipe(key)
                    missing = [s for s in rec["inputs"] if not s["reachableChoices"]]
                    gaps.append({"recipe": key, "blocked": rec["blockedReason"],
                                 "missing": [{"role": s["role"], "slot": s["slot"], "choices": s["choices"],
                                              "examples": s["examples"], **({"inputGap": s["inputGap"]} if "inputGap" in s else {})} for s in missing]})
                gaps.sort(key=lambda g: (bool(g["blocked"]), len(g["missing"])))
                node.update(producerCount=len(gaps), candidates=gaps[:self.limit])
                inputs = [i for g in node["candidates"] if not g["blocked"]
                          for slot in g["missing"] for i in slot["examples"]]
            rows.append(node)
            for item in inputs:
                if item not in seen:
                    seen.add(item)
                    queue.append(item)
        return {"nodes": rows, "queued": len(queue)}

    def ci(self):
        gate = self.reports.get("gate") or {}
        trend = gate.get("trend") or {}
        cycles = gate.get("cycles") or {}
        drops = self.reports.get("drops") or {}
        pending = drops.get("pending", []) if drops.get("strict") else []
        findings = {rid: kind for kind, ids in trend.get("blocking", {}).items() for rid in ids}
        for rid in gate.get("strictBlocks", []):
            findings.setdefault(rid, "cycle" if rid not in self.quests.get("cycleMembers", {}) else "dependency")
        for row in gate.get("questCycles", []):
            if row["id"] in findings:
                findings[row["id"]] = "quest_cycle"
        for rid in gate.get("conflictBlocks", []):
            findings.setdefault(rid, "conflict")

        def coverage(delta):
            if not delta or "warning" in delta:
                return delta
            result = dict(before=delta["before"], total=delta["total"], types=self.page(delta["types"]))
            if "details" in delta:
                result["details"] = {k: dict(before=v["before"], total=v["total"],
                                             **{action: self.page(v[action]) for action in ("added", "removed", "changed")})
                                     for k, v in delta["details"].items()}
            return result

        return dict(executed=bool(gate), mode=gate.get("mode"), blocked=True if pending else gate.get("blocked"),
                    blocking=self.page([dict(id=rid, kind=kind, item=gate.get("identities", {}).get(kind, {}).get(rid))
                                        for rid, kind in sorted(findings.items())]),
                    probeFailure=gate.get("probeFailure"), strictDrops=self.page(pending),
                    scanCoverage=self.scan_coverage(),
                    baseline=trend.get("baseline"), coverage=coverage(trend.get("coverage")),
                    previous=cycles.get("baseline"), recentCoverage=coverage(cycles.get("coverage")))

    def query(self, action, key):
        if action == "ci":
            return self.ci()
        if action == "scan":
            return dict(coverage=self.scan_coverage(), items=self.scan(key))
        if action == "summary":
            audit = self.quests.get("audit", {})
            diff = self.data.get("runtime") or {}
            gaps = [{"recipe": rid, "slot": int(i), **gap}
                    for rid, slots in self.health.get("inputGaps", {}).items() for i, gap in slots.items()]
            rank = {name: i for i, name in enumerate(TRIAGE)}
            gaps.sort(key=lambda g: (rank.get(g.get("triage"), 0), g["recipe"], g["slot"]))
            return {"recipes": len(self.recipes), "reachable": len(self.routes),
                    "phases": dict(Counter(PHASES[n] for n in self.info.get("phases", {}).values())),
                    "inputGapCounts": self.health.get("inputGapCounts", {}),
                    "inputGapTriage": self.health.get("inputGapTriage", {}),
                    "inputGaps": self.page(gaps),
                    "yieldCoverage": {"parsed": self.yields.get("parsed"), "total": self.yields.get("total"),
                                      "skipReasons": self.yields.get("skipReasons", {}),
                                      "classifiedSkips": self.page([{"recipe": rid, "reason": reason} for rid, reason in
                                                                    sorted(self.yields.get("skipDetails", {}).items())])},
                    "skippedExtensions": self.evidence.get("skipped"),
                    "evidenceCounts": self.evidence.get("counts"),
                    "removedMachines": sorted(self.machine_gaps),
                    "assumptions": self.quests.get("assumptions", {}),
                    "firstProbes": sorted(self.quests.get("firstCopy", {})),
                    "scanCoverage": self.scan_coverage(),
                    "repairRules": self.health.get("repairRules", []),
                    "targets": self.health.get("targets"), "extensions": self.health.get("extensions"),
                    "runtimeEvidenceCounts": diff.get("evidenceCounts", {}),
                    "runtimeResolutionCounts": diff.get("resolutionCounts", {}),
                    "runtimeEvidence": self.page([{"id": k, "status": v["status"], "note": v["note"],
                                                   "resolution": v.get("resolution")}
                                                  for k, v in self.reconciliation.items()]),
                    "runtime": diff.get("message"), "dependencyCycles": self.page([
                        {"id": r["id"], "item": r["item"], "anchors": [s["anchor"] for s in r.get("requiredLoops", [])]}
                        for r in self.quests.get("cycleGate", [])]),
                    "conflictProbe": self.conflict_impact.get("counts", {}),
                    "firstSourceRisk": self.conflict_impact.get("firstSource", {}).get("counts", {}),
                    "simulatedConflictLosses": self.page(self.conflict_impact.get("lost", [])),
                    "audit": {k: dict(Counter(r["kind"] for r in audit.get(k, []))) for k in ("active", "review", "ignored")}}
        if action == "first":
            check = self.quests.get("firstCopy", {}).get(key)
            if check is None:
                raise ValueError("该报告未预计算此首件，请用 scan 查看自动核查范围，或用 item 和 trace 查询")
            return {**check, "item": key, "cycles": self.cycles(key)}
        if action == "trial":
            return self.health.get("cycleTrial") or None
        if action == "search":
            term = key.casefold()
            hits = []
            for x in self.items:
                names = [x.casefold()] + [v.casefold() for v in self.label(x).values()]
                if any(term in n for n in names):
                    hits.append((term not in names, x))
            page = self.page(sorted(hits))
            page["rows"] = [{**self.state(x), "names": self.label(x)} for _, x in page["rows"]]
            return page
        if action == "cycle":
            row = next((r for r in self.quests.get("cycleGate", []) if r["id"] == key), None)
            if not row:
                raise KeyError(key)
            steps = [dict(s, anchor=loop["anchor"]) for loop in row.get("requiredLoops", []) for s in loop["steps"]]
            return {"id": key, "verification": row["verification"], "path": row["path"],
                    "sourceScan": self.scan(None, set(self.quests.get("cycleMembers", {}).get(key, []))),
                    "members": self.page(self.quests["cycleMembers"][key]) if key in self.quests.get("cycleMembers", {}) else None,
                    "exampleSteps": self.page(row["steps"]),
                    "steps": self.page(steps or row["steps"]), "differences": row.get("runtimeDifferences", {})}
        if action == "recipe" and key not in self.recipes and key in self.reconciliation:
            return {"id": key, "runtimeEvidence": self.reconciliation[key], "inGraph": False}
        if action == "recipe" and key not in self.recipes and key in self.yields.get("skipDetails", {}):
            return {"id": key, "yieldSkipReason": self.yields["skipDetails"][key], "inGraph": False}
        if action == "audit":
            for group in ("active", "review", "ignored"):
                for row in self.quests.get("audit", {}).get(group, []):
                    if row["id"] == key:
                        return {**{k: self.page(v) if isinstance(v, list) else v for k, v in row.items()},
                                "status": group}
            raise KeyError(key)
        return {"item": self.item, "recipe": self.recipe, "quest": self.quest, "trace": self.trace}[action](key)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("summary", "ci", "startup", "joint", "impact", "suggest", "search", "item", "recipe", "trace", "cycle", "quest", "audit", "first", "scan", "trial"))
    parser.add_argument("key", nargs="?")
    parser.add_argument("--out", type=Path, default=OUT_DIR, help="报告目录或 index.html")
    parser.add_argument("--pool", choices=("machines", "items"))
    parser.add_argument("--depth", type=int)
    parser.add_argument("--seed", action="append", help="联合试算补入资源，可重复")
    parser.add_argument("--changes", help="impact 专用的 JSON 文件，- 表示从 stdin 读取")
    parser.add_argument("--rules", type=Path, help="suggest 专用的替换规则数组，默认读取报告")
    parser.add_argument("--max-changes", type=int, help="suggest 最多调整几处，默认 4")
    parser.add_argument("--limit", type=int, default=6)
    parser.add_argument("--offset", type=int, default=0)
    args = parser.parse_args()
    path = args.out / "index.html" if args.out.is_dir() else args.out
    result = {"schema": SCHEMA, "report": str(path), "action": args.action, "key": args.key}
    try:
        if args.action not in ("impact", "scan") and ((args.action in ("summary", "ci", "trial")) != (args.key is None)):
            raise ValueError("summary、ci、trial 无需 ID，impact 可选目标 ID，scan 可选状态，其他命令需要查询词或 ID")
        if not 1 <= args.limit <= 50 or args.offset < 0:
            raise ValueError("limit 应为 1 到 50，offset 应为非负数")
        data = read_report(path)
        reports = offline.read_block(path, offline.START) if args.action == "ci" else None
        report = Report(data, args.limit, args.offset, reports=reports)
        result.update(pack=data.get("pack"), snapshot=report.info.get("snapshot"),
                      warnings=[] if report.info else ["旧报告缺少来源、可达阶段和完整循环成员，空结果不能排除遗漏"])
        if not report.quests:
            result["warnings"].append("缺少任务与循环报告")
        if args.action != "suggest" and (args.rules is not None or args.max_changes is not None):
            raise ValueError("--rules 和 --max-changes 仅用于 suggest")
        if args.seed and args.action != "joint":
            raise ValueError("--seed 仅用于 joint")
        if args.action != "startup" and (args.pool or args.depth is not None):
            raise ValueError("--pool 和 --depth 仅用于 startup")
        if args.action == "startup":
            from recipe_graph.graph.startup import from_report
            if args.changes is not None:
                raise ValueError("startup 自动选择候选，无需 --changes")
            result["result"] = from_report(report, args.key, args.pool or "machines", 4 if args.depth is None else args.depth)
        elif args.action == "joint":
            from recipe_graph.graph.joint import from_report
            if args.changes is not None:
                raise ValueError("joint 使用 --seed")
            result["result"] = from_report(report, args.seed, args.key)
        elif args.action == "suggest":
            from recipe_graph.graph.suggest import suggest
            if args.changes is not None:
                raise ValueError("suggest 使用 --rules，已有方案请用 impact")
            rules = json.loads(args.rules.read_bytes()) if args.rules else None
            result["result"] = suggest(report, args.key, rules, 4 if args.max_changes is None else args.max_changes)
        elif args.action == "impact":
            from recipe_graph.graph.impact import impact
            if not args.changes:
                raise ValueError("impact 需要 --changes 文件路径或 -")
            raw = sys.stdin.buffer.read() if args.changes == "-" else Path(args.changes).read_bytes()
            result["result"] = impact(report, json.loads(raw), focus=args.key)
        elif args.changes is not None:
            raise ValueError("--changes 仅用于 impact")
        else:
            result["result"] = report.query(args.action, args.key)
    except (KeyError, ValueError, OSError, TypeError, IndexError, RuntimeError) as exc:
        result["error"] = {"type": type(exc).__name__, "message": str(exc)}
        if isinstance(exc, KeyError):
            result["error"]["hint"] = "本报告未找到对应记录。可先用 search 检索资源，不能据此认定游戏内不可获取。"
    sys.stdout.buffer.write((json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf8"))
    if "error" in result:
        raise SystemExit(2)


if __name__ == "__main__":
    main()
