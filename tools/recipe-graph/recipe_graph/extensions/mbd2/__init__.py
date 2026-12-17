"""MBD2 serializes the machine ID inside a common recipe envelope."""
from dataclasses import dataclass

from recipe_graph.graph.balance_shapes import Unsupported
from recipe_graph.graph.process import MachineProbe, Process, positive

CONFLICT_MACHINE = MachineProbe(
    handler="rgMBDSearch", method="mbd2.lookup", label="运行时索引首选", mode="ticks",
    completed=lambda run: (run.get("status") == "IDLE" and run.get("duration", 0) > 0
                           and run.get("ticks") == run["duration"]),
    materials=frozenset({"item", "fluid"}), cached_trials=True,
)


def configure_probe(cases, config, doc):
    """Only a uniquely bound machine can support a controller execution test."""
    for case in cases:
        if case["domain"].startswith("mbd2:"):
            blocks = config.get("machinesByType", {}).get(case["domain"][5:], [])
            if isinstance(blocks, list) and len(blocks) == 1 and isinstance(blocks[0], str):
                case["block"] = blocks[0]
                ports = config.get("probePorts", {}).get(blocks[0])
                if ports:
                    case["ports"] = ports
    if config.get("firstMachineProbes"):
        return {"/*RG_FIRST_MACHINES*/[]": first_machine_cases(doc["recipes"], doc["tags"], config)}
    return {}

SERIALIZER = "mbd2:mbd_recipe_serializer"
CHANNELS = {"item": "item", "fluid": "fluid", "mek_chemical": "chemical", "forge_energy": "energy"}


def matches(kind, raw):
    if kind == SERIALIZER:
        return True
    if not isinstance(raw, dict) or "priority" not in raw or "duration" not in raw:
        return False
    inputs = raw.get("inputs")
    return isinstance(inputs, dict) and any(
        isinstance(stacks, list) and any(isinstance(x, dict) and "content" in x for x in stacks)
        for stacks in inputs.values())


@dataclass(frozen=True)
class Entry:
    kind: str
    content: object
    output: bool
    chance: float
    per_tick: bool

    @property
    def catalyst(self):
        return not self.output and self.chance == 0

    def batch(self, duration):
        field = "count" if self.kind == "item" else "amount"
        value = self.content
        if not isinstance(value, dict):
            raise ValueError("invalid_stack")
        amount = positive(value.get(field, 1 if self.kind == "item" else None))
        if self.per_tick and not self.catalyst:
            try:
                amount *= positive(duration)
            except (ValueError, OverflowError) as exc:
                raise ValueError("invalid_tick_duration") from exc
        return {**value, field: amount}


def decode(kind, raw):
    machine = raw.get("type", kind)
    if (not isinstance(machine, str) or not machine or machine == SERIALIZER
            or kind not in (machine, SERIALIZER)):
        raise ValueError("machine_type")
    if raw.keys() - {"id", "type", "duration", "priority", "inputs", "outputs", "isXEIHidden",
                     "data", "neoforge:conditions"}:
        raise ValueError("unknown_fields")
    data = raw.get("data", {})
    if not isinstance(data, dict) or data.keys() - {"htr_tier"}:
        raise ValueError("unknown_conditions")
    conditions = {"priority": raw["priority"]}
    if "htr_tier" in data:
        conditions["tier"] = positive(data["htr_tier"])
    duration = raw["duration"]
    if type(duration) not in (int, float) or not 0 < duration < float("inf"):
        raise ValueError("invalid_duration")
    entries = []
    for side in ("inputs", "outputs"):
        channels = raw.get(side, {})
        if not isinstance(channels, dict):
            raise ValueError("invalid_channels")
        for channel, stacks in channels.items():
            if channel not in CHANNELS or not isinstance(stacks, list):
                raise ValueError("unknown_channel")
            for stack in stacks:
                if not isinstance(stack, dict) or stack.keys() - {"content", "chance", "perTick"}:
                    raise ValueError("unknown_stack_fields")
                chance, tick = stack.get("chance", 1), stack.get("perTick", False)
                if type(tick) is not bool or type(chance) not in (float, int) or not 0 <= chance <= 1:
                    raise ValueError("invalid_modifiers")
                entries.append(Entry(CHANNELS[channel], stack["content"], side == "outputs", chance, tick))
    return machine, duration, conditions, entries


def conflict_process(kind, raw, tags):
    if not matches(kind, raw):
        return
    machine, _, conditions, entries = decode(kind, raw)
    process = Process("mbd2:" + machine, tags, **conditions)
    for entry in entries:
        if entry.kind == "energy":
            if entry.output or not entry.per_tick or entry.chance != 1:
                raise ValueError
            process.conditions["fePerTick"] = positive(entry.content)
            continue
        if entry.per_tick or (entry.chance != 1 and not entry.catalyst):
            raise ValueError
        process.add(entry.content, entry.kind, role="catalyst" if entry.catalyst else "input",
                    output=entry.output)
    return process


def first_machine_cases(records, tags, rules):
    """Bounded recipe witnesses, including comparison on another configured machine."""
    from itertools import islice, product
    targets = rules.get("firstMachineProbes", {})
    cases = {}
    for row in records:
        raw = row.get("json")
        if not isinstance(raw, dict) or not matches(row["type"], raw):
            continue
        try:
            process = conflict_process(row["type"], raw, tags)
            process.finish()
        except (KeyError, TypeError, ValueError):
            continue
        if len(process.outputs) != 1 or any(s.role != "input" for s in process.slots):
            continue
        target, count = process.outputs[0]
        domains = targets.get(target, [])
        if process.domain[5:] not in domains:
            continue
        choices = [sorted(s.choices) for s in process.slots]
        # The detached machine probe fills one tank per capability.
        if any(sum(xs[0].startswith(prefix) for xs in choices) > 1 for prefix in ("chem:", "fluid:")):
            continue
        for materials in islice(product(*choices), 8):
            for domain in domains:
                blocks = rules.get("machinesByType", {}).get(domain, [])
                if len(blocks) == 1 and isinstance(blocks[0], str):
                    key = (target, domain, materials, tuple(s.count for s in process.slots))
                    if key in cases and process.domain[5:] != domain:
                        continue
                    # Prefer the machine's own FE rate and recipe over an otherwise
                    # identical comparison sample from a different machine.
                    cases[key] = dict(target=target, count=count, template=row["id"], block=blocks[0],
                                      domain="mbd2:" + domain, materials=list(materials),
                                      amounts=[s.count for s in process.slots], energy=process.conditions.get("fePerTick", 0))
    return list(cases.values())


def balance(typ, raw, add):
    if not isinstance(raw, dict) or not matches(typ, raw):
        return False
    try:
        _, duration, _, entries = decode(typ, raw)
        consumed = produced = False
        for entry in entries:
            if entry.kind == "energy":
                positive(entry.content)
                continue
            value = entry.batch(duration)
            if "components" in value or "nbt" in value:
                raise Unsupported("mbd2.components")
            field = "count" if entry.kind == "item" else "amount"
            keys = value.keys() - {field}
            if len(keys) != 1 or not keys <= {entry.kind, "id", "tag"}:
                raise Unsupported("mbd2.invalid_stack")
            resource = value[next(iter(keys))]
            if not isinstance(resource, str) or not resource or resource.startswith("#"):
                raise Unsupported("mbd2.invalid_stack")
            if not entry.output and not entry.catalyst and entry.chance != 1:
                raise Unsupported("mbd2.probabilistic_input")
            if entry.output and not entry.chance:
                raise Unsupported("mbd2.zero_chance_output")
            try:
                add(value, out=entry.output, kind="chem" if entry.kind == "chemical" else entry.kind,
                    chance=entry.chance or 1, catalyst=entry.catalyst)
            except Unsupported as exc:
                raise Unsupported("mbd2.unresolved_tag" if "tag" in value else "mbd2.invalid_stack") from exc
            consumed |= not entry.output and not entry.catalyst
            produced |= entry.output
        if not produced:
            raise Unsupported("mbd2.no_material_output")
        if not consumed:
            raise Unsupported("mbd2.no_consumed_input")
    except (ValueError, KeyError, TypeError, OverflowError) as exc:
        code = str(exc) if isinstance(exc, ValueError) and str(exc).isidentifier() else "invalid_record"
        raise Unsupported("mbd2." + code) from exc
    return True


def variants(rid, typ, raw, parse_slot, dedupe):
    if not matches(typ, raw):
        return
    try:
        machine, duration, _, entries = decode(typ, raw)
        slots, outputs, chances, fluids = [], [], {}, {}
        for entry in entries:
            if entry.kind == "energy":
                continue
            value = entry.batch(duration)
            kind = "chem" if entry.kind == "chemical" else entry.kind
            ids = parse_slot(value, kind, entry.output)
            if not ids:
                return
            count = value["count" if kind == "item" else "amount"]
            if entry.output:
                if not entry.chance:
                    continue
                outputs.extend(ids)
                for resource in ids:
                    if entry.chance < 1:
                        chances[resource] = entry.chance
                    if kind == "fluid":
                        fluids[resource] = fluids.get(resource, 0) + count
            else:
                slot = {"raw": dedupe(ids), "alts": [], "count": count}
                if entry.catalyst:
                    slot["tool"] = True
                slots.append(slot)
    except (ValueError, KeyError, TypeError, OverflowError):
        return  # Preserve generic graph extraction for unsupported shapes.
    row = dict(id=rid, type=machine, inputs=slots, outputs=dedupe(outputs), ok=True)
    if chances:
        row["outputChances"] = chances
    if fluids:
        row["fluidOutputs"] = fluids
    return [row]
