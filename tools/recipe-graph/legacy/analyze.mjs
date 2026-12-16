// Unbound 合成配方超图分析器
// 输入：kubejs/exported/ubnh_recipes.json（由 /ubnh_export_recipes 生成）
// 输出：out/report.md、out/result.json、out/unobtainable_list.json
//
// 用法：
//   node tools/recipe-graph/legacy/analyze.mjs
//   node tools/recipe-graph/legacy/analyze.mjs --input <导出文件或目录> --config tools/recipe-graph/profiles/ubnh/config.json --out tools/recipe-graph/out
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractRestrictions } from './extract-restrictions.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      args[k] = v;
    }
  }
  return args;
}
const args = parseArgs(process.argv);
const profilePath = path.resolve(process.env.RECIPE_CI_PROFILE || path.join(__dirname, '../profiles/ubnh/ci_profile.json'));
const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8').replace(/^\uFEFF/, ''));
const project = path.resolve(path.dirname(profilePath), profile.projectRoot || '.');
const CONFIG_PATH = args.config ? path.resolve(ROOT, args.config) : path.resolve(path.dirname(profilePath), profile.graph);
const OUT_DIR = path.resolve(ROOT, args.out || path.join('tools', 'recipe-graph', 'out'));
let INPUT_PATH = args.input ? path.resolve(ROOT, String(args.input)) : path.resolve(project, 'kubejs', 'exported', profile.exportFile || 'recipes.json');
if (!args.input && !fs.existsSync(INPUT_PATH)) {
  const alt = path.resolve(project, 'kubejs', 'exported', 'recipes');
  if (fs.existsSync(alt)) INPUT_PATH = alt;
}
const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

// ---------- 读取导出数据 ----------
function loadExport() {
  if (!fs.existsSync(INPUT_PATH)) {
    console.error(`找不到导出文件：${INPUT_PATH}`);
    console.error('请先在游戏内执行 /ubnh_export_recipes （或将 /kubejs export debug 生成的 kubejs/exported/recipes 目录作为 --input）');
    process.exit(2);
  }
  const st = fs.statSync(INPUT_PATH);
  const recipes = [];
  let tags = {};
  let meta = {};
  if (st.isDirectory()) {
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(p);
        else if (ent.name.endsWith('.json')) {
          const json = JSON.parse(fs.readFileSync(p, 'utf8'));
          const rel = path.relative(INPUT_PATH, p).split(path.sep).join('/').replace(/\.json$/, '');
          recipes.push({ id: rel, type: json.type || 'unknown', json });
        }
      }
    };
    walk(INPUT_PATH);
  } else {
    const data = JSON.parse(fs.readFileSync(INPUT_PATH, 'utf8'));
    if (data.meta) meta = data.meta;
    tags = data.tags || {};
    if (Array.isArray(data.recipes)) recipes.push(...data.recipes);
  }
  return { meta, tags, recipes };
}

const { meta: exportMeta, tags: rawTags, recipes: rawRecipes } = loadExport();

// ---------- 标签展开 ----------
// 支持 exporter 的新格式 { item: {...}, fluid: {...} } 与旧的扁平格式 {...}
const tagMembersByKind = { item: new Map(), fluid: new Map(), chemical: new Map() };
function ingestTagMap(kind, map) {
  if (!map || typeof map !== 'object') return;
  const target = tagMembersByKind[kind] || (tagMembersByKind[kind] = new Map());
  for (const [tag, arr] of Object.entries(map)) {
    if (!Array.isArray(arr)) continue;
    const set = new Set();
    for (const id of arr) if (typeof id === 'string') set.add(kind + ':' + id);
    target.set(tag, [...set]);
  }
}
if (rawTags && (rawTags.item || rawTags.fluid || rawTags.chemical)) {
  ingestTagMap('item', rawTags.item);
  ingestTagMap('fluid', rawTags.fluid);
  ingestTagMap('chemical', rawTags.chemical);
} else {
  ingestTagMap('item', rawTags);
}
function tagItems(tag, kind = 'item') {
  const m = tagMembersByKind[kind] || tagMembersByKind.item;
  return m.get(tag) || [];
}
function countTagKeys() {
  let n = 0;
  for (const m of Object.values(tagMembersByKind)) n += m.size;
  return n;
}

// ---------- 配方 JSON → 标准化输入/输出 ----------
const META_KEYS = new Set([
  'type', 'category', 'group', 'priority', 'duration', 'energy', 'energy_required', 'processing_time', 'processingtime',
  'craft_time', 'tick_time', 'time', 'experience', 'chance', 'per_tick', 'perTick', 'pertick', 'temperature',
  'cooling_time', 'heat_capacity', 'conditions', 'neoforge:conditions', 'recipe_pool', 'pattern', 'mirror',
  'show_notification', 'keep_ingredients', 'criterion', 'requirements_type', 'sound', 'blueprint', 'is_simple',
  'heat', 'heat_required', 'min_heat', 'max_heat', 'fuel', 'burn_time', 'processing', 'recipe_type', 'id',
]);
const OUTPUT_KEY_RE = /^(result|results|output|outputs|item_results?|item_outputs?|fluid_results?|fluid_outputs?|chemical_results?|chemical_outputs?|gas_outputs?|gas_results?|byproducts?|primary_output)$/i;
const INPUT_KEY_RE = /^(ingredients?|inputs?|item_inputs?|item_ingredients?|fluid_inputs?|fluid_ingredients?|chemical_inputs?|chemical_ingredients?|gas_inputs?|gas_ingredients?|left_input|right_input|main_input|extra_input|additives?|catalysts?|base_ingredient|molds?|cast|fluid|item|items|chemical|chemicals|gas|gases|stack)$/i;
const KIND_KEY_RE = /(fluid|liquid)/i;
const CHEM_KEY_RE = /(chemical|chem|gas|slurry|infuse)/i;
const ENERGY_KEY_RE = /(energy|forge_energy|^fe$|power)/i;

function toCount(v, d = 1) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
}
function normKind(k) {
  return k === 'fluid' || k === 'chemical' ? k : 'item';
}

function extractRecipe(rec) {
  const json = rec.json || rec.fallback || {};
  const inputs = []; // {kind, id, tag, altsKey, count}
  const outputs = []; // {kind, id, count}
  const inputMap = new Map();
  const outputMap = new Map();

  function resolveAlts(kind, id, isTag) {
    if (!isTag) return [kind + ':' + id];
    const cleanTag = String(id).replace(/^#/, '');
    return tagItems(cleanTag, kind);
  }
  function addInput(kind, id, isTag, count) {
    if (typeof id !== 'string' || !id) return;
    kind = normKind(kind);
    let cleanId = id.trim();
    if (!cleanId) return;
    if (cleanId.startsWith('#')) { isTag = true; cleanId = cleanId.slice(1); }
    const key = (isTag ? 'tag:' : 'id:') + kind + ':' + cleanId;
    const alts = resolveAlts(kind, cleanId, isTag);
    if (inputMap.has(key)) {
      inputMap.get(key).count += toCount(count, 1);
      return;
    }
    const r = { kind, id: cleanId, tag: isTag ? cleanId : null, key, alts, count: toCount(count, 1) };
    inputMap.set(key, r);
    inputs.push(r);
  }
  function addOutput(kind, id, count) {
    if (typeof id !== 'string' || !id) return;
    kind = normKind(kind);
    let cleanId = id.trim();
    if (!cleanId || cleanId.startsWith('#')) return;
    const key = kind + ':' + cleanId;
    if (outputMap.has(key)) {
      outputMap.get(key).count += toCount(count, 1);
      return;
    }
    const o = { kind, id: cleanId, key, count: toCount(count, 1) };
    outputMap.set(key, o);
    outputs.push(o);
  }

  function kindFromKey(key, hint) {
    const k = String(key);
    if (ENERGY_KEY_RE.test(k) && !KIND_KEY_RE.test(k) && !CHEM_KEY_RE.test(k)) return 'energy';
    if (KIND_KEY_RE.test(k)) return 'fluid';
    if (CHEM_KEY_RE.test(k)) return 'chemical';
    return hint || null;
  }

  function leafOf(obj, role, kindHint) {
    if (typeof obj === 'string') {
      if ((role === 'input' || role === 'output') && obj.length <= 200 && !/\s/.test(obj)) {
        return { kind: kindHint || 'item', id: obj, isTag: obj.startsWith('#'), count: 1 };
      }
      return null;
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    const count = obj.count ?? obj.amount ?? obj.amount_mb ?? 1;
    if (typeof obj.fluid === 'string') return { kind: 'fluid', id: obj.fluid, isTag: false, count: toCount(obj.amount ?? count) };
    if (typeof obj.fluid_tag === 'string') return { kind: 'fluid', id: obj.fluid_tag, isTag: true, count: toCount(obj.amount ?? count) };
    if (typeof obj.chemical === 'string') return { kind: 'chemical', id: obj.chemical, isTag: false, count: toCount(obj.amount ?? count) };
    if (typeof obj.gas === 'string') return { kind: 'chemical', id: obj.gas, isTag: false, count: toCount(obj.amount ?? count) };
    if (typeof obj.item === 'string') return { kind: 'item', id: obj.item, isTag: false, count: toCount(count) };
    if (typeof obj.tag === 'string') {
      let kind = kindHint || 'item';
      const tp = typeof obj.type === 'string' ? obj.type.toLowerCase() : '';
      if (tp.includes('fluid')) kind = 'fluid';
      else if (tp.includes('chem') || tp.includes('gas')) kind = 'chemical';
      else if (tp.includes('item')) kind = 'item';
      if (!['item', 'fluid', 'chemical'].includes(kind)) kind = 'item';
      return { kind, id: obj.tag, isTag: true, count: toCount(count) };
    }
    if (typeof obj.id === 'string' && role === 'output') {
      return { kind: kindHint || 'item', id: obj.id, isTag: false, count: toCount(count) };
    }
    if (typeof obj.id === 'string' && role === 'input' && kindHint) {
      return { kind: kindHint, id: obj.id, isTag: false, count: toCount(count) };
    }
    return null;
  }

  function visit(node, role, kindHint, depth) {
    if (node == null || depth > 14) return;
    if (Array.isArray(node)) {
      for (const el of node) visit(el, role, kindHint, depth + 1);
      return;
    }
    if (typeof node === 'string') {
      const lf = leafOf(node, role, kindHint);
      if (lf) {
    if (role === 'output') addOutput(lf.kind, lf.id, lf.count);
    else addInput(lf.kind, lf.id, lf.isTag, lf.count);      }
      return;
    }
    if (typeof node !== 'object') return;

    // mmcr:machine_recipe requirements: {type, io, stack:{id,count}, chance}
    if (typeof node.io === 'string' && node.io.toLowerCase().includes('out')) {
      const tp = typeof node.type === 'string' ? node.type.toLowerCase() : '';
      const kind = tp.includes('fluid') ? 'fluid' : (tp.includes('chem') || tp.includes('gas')) ? 'chemical' : tp.includes('energy') ? 'energy' : 'item';
      if (kind !== 'energy') {
        const target = node.stack ?? node.content ?? node.ingredient ?? node.item ?? node.fluid ?? node.chemical ?? node.id;
        const lf = leafOf(target, 'output', kind);
        if (lf) addOutput(lf.kind, lf.id, lf.count ?? node.count ?? node.amount ?? 1);
        else visit(target, 'output', kind, depth + 1);
      }
      return;
    }
    if (typeof node.io === 'string' && node.io.toLowerCase().includes('in')) {
      const tp = typeof node.type === 'string' ? node.type.toLowerCase() : '';
      const kind = tp.includes('fluid') ? 'fluid' : (tp.includes('chem') || tp.includes('gas')) ? 'chemical' : tp.includes('energy') ? 'energy' : 'item';
      if (kind !== 'energy') {
        const target = node.stack ?? node.content ?? node.ingredient ?? node.item ?? node.fluid ?? node.chemical ?? node.id;
        const lf = leafOf(target, 'input', kind);
        if (lf) addInput(lf.kind, lf.id, lf.isTag, lf.count ?? node.count ?? node.amount ?? 1);
        else visit(target, 'input', kind, depth + 1);
      }
      return;
    }

    // 叶子结构（item/tag/fluid/chemical/id）
    const lf = leafOf(node, role, kindHint);
    if (lf) {
      if (role === 'output') addOutput(lf.kind, lf.id, lf.count);
      else addInput(lf.kind, lf.id, lf.isTag, lf.count);
      return;
    }

    for (const [k, v] of Object.entries(node)) {
      if (v == null) continue;
      if (META_KEYS.has(k)) continue;
      if (k === 'key' || k === 'pattern') continue; // 工作台 pattern/key 另行处理
      let childRole = role;
      const isBucketKey = /^(items?|fluids?|chemicals?|gases?|mek_chemical|forge_energy)$/i.test(k);
      if (OUTPUT_KEY_RE.test(k)) childRole = 'output';
      else if (role === 'output' && isBucketKey) childRole = 'output';
      else if (INPUT_KEY_RE.test(k)) childRole = 'input';
      else if (ENERGY_KEY_RE.test(k)) continue;
      else if (!role) childRole = 'input';

      let childKind = kindHint;
      if (ENERGY_KEY_RE.test(k) && !KIND_KEY_RE.test(k) && !CHEM_KEY_RE.test(k)) continue;
      if (KIND_KEY_RE.test(k)) childKind = 'fluid';
      else if (CHEM_KEY_RE.test(k)) childKind = 'chemical';
      else if (/^(item|items)$/i.test(k)) childKind = 'item';
      else if (/^(stack)$/i.test(k)) childKind = childKind || null;
      visit(v, childRole, childKind, depth + 1);
    }
  }

  // 工作台 shaped：按 pattern 字符出现次数重复计入数量
  const isShaped = json && typeof json.pattern !== 'undefined' && json.key && typeof json.key === 'object';
  if (isShaped) {
    const counts = {};
    const pat = Array.isArray(json.pattern) ? json.pattern : [];
    for (const row of pat) for (const ch of String(row)) if (ch !== ' ') counts[ch] = (counts[ch] || 0) + 1;
    for (const [ch, n] of Object.entries(counts)) {
      if (!(ch in json.key)) continue;
      for (let rep = 0; rep < n; rep++) visit(json.key[ch], 'input', null, 2);
    }
  }
  // 其余字段（含结果、非工作台配方；工作台跳过 pattern/key）
  for (const [k, v] of Object.entries(json)) {
    if (v == null) continue;
    if (META_KEYS.has(k)) continue;
    if (k === 'key' || k === 'pattern') continue;
    let role = null;
    if (OUTPUT_KEY_RE.test(k)) role = 'output';
    else if (INPUT_KEY_RE.test(k)) role = 'input';
    else if (ENERGY_KEY_RE.test(k)) continue;
    let kind = null;
    if (KIND_KEY_RE.test(k)) kind = 'fluid';
    else if (CHEM_KEY_RE.test(k)) kind = 'chemical';
    else if (/^(item|items)$/i.test(k)) kind = 'item';
    if (k === 'result' || k === 'results') kind = kind || 'item';
    visit(v, role || 'input', kind, 1);
  }

  return { inputs, outputs };
}

// ---------- 构建超图 ----------
const stdRecipes = [];
const syntaxStats = { total: 0, withOutputs: 0, withInputs: 0, noOutputs: 0, noInputs: 0, parseFailed: 0 };
const outputIndex = new Map(); // output item id -> [{recipe, outCount}]
const allNodes = new Map(); // nodeId -> {nodeId, kind, id}
const nodeLabels = new Map();

function registerNode(kind, id) {
  const nodeId = kind + ':' + id;
  if (!allNodes.has(nodeId)) allNodes.set(nodeId, { nodeId, kind, id });
  return nodeId;
}

for (let ri = 0; ri < rawRecipes.length; ri++) {
  const rec = rawRecipes[ri];
  syntaxStats.total++;
  let parsed;
  try {
    parsed = extractRecipe(rec);
  } catch (e) {
    syntaxStats.parseFailed++;
    continue;
  }
  const inputs = [];
  for (const r of parsed.inputs) {
    if (r.tag) {
      for (const alt of r.alts) {
        const p = alt.indexOf(':');
        if (p > 0) registerNode(alt.slice(0, p), alt.slice(p + 1));
      }
    } else {
      r.alts = [r.kind + ':' + r.id];
      registerNode(r.kind, r.id);
    }
    inputs.push(r);
  }
  const outputs = [];
  for (const o of parsed.outputs) {
    const nodeId = registerNode(o.kind, o.id);
    const out = { kind: o.kind, id: o.id, nodeId, count: o.count };
    outputs.push(out);
    if (o.kind === 'item') {
      const arr = outputIndex.get(o.id) || [];
      arr.push({ id: rec.id, type: rec.type || (rec.json && rec.json.type) || 'unknown', recipeIndex: ri });
      outputIndex.set(o.id, arr);
    }
  }
  const sr = {
    index: ri,
    id: rec.id || `unknown:${ri}`,
    type: rec.type || (rec.json && rec.json.type) || 'unknown',
    inputs,
    outputs,
    raw: rec,
  };
  stdRecipes.push(sr);
  if (outputs.length) syntaxStats.withOutputs++; else syntaxStats.noOutputs++;
  if (inputs.length) syntaxStats.withInputs++; else syntaxStats.noInputs++;
}

// ---------- 限制清单（从 KubeJS 脚本静态模拟得出）----------
const restrictions = extractRestrictions(project, {});
const bannedOutputs = restrictions.bannedOutputs || {};
const bannedIds = restrictions.bannedIds || {};
const bannedTypes = restrictions.bannedTypes || {};
const bannedOutputSet = new Set(Object.keys(bannedOutputs));
const scriptAddedIds = new Set((restrictions.addedIds || []).filter(x => typeof x === 'string' && x.length > 0));
function isPackAddedRecipe(id) {
  return scriptAddedIds.has(id) || String(id).startsWith('kubejs:');
}

// ---------- 基础来源判定 ----------
const suspiciousNamespaces = new Set(config.suspiciousNamespaces || ['unbound', 'unboundmm', 'new_horizoncore', 'kubejs', 'ltxi']);
const rawPatterns = (config.rawNamePatterns || ['(^|_)raw_', '_ore$', '^ore_', 'deepslate', 'stone$', 'basalt', 'blackstone', 'end_stone', 'dirt', 'gravel', 'sand', 'clay', 'ice', 'snow', 'leaves', '_sapling$', 'seed', 'spore', 'flora', 'crop', 'plant', 'wood', 'log', 'sapling']).map(p => new RegExp(p, 'i'));
const nonSourcePatterns = (config.nonSourcePatterns || ['(^|:)air$', 'bedrock', 'barrier', 'structure_void', 'command_block', 'jigsaw', 'light$', 'spawn_egg', 'infested', 'debug_stick', 'knowledge_book', 'creative', 'budding', 'spawner', 'portal', 'end_portal', 'nether_portal', 'reinforced_deepslate', 'petrified']).map(p => new RegExp(p, 'i'));

const explicitSourceNodes = new Set();
const explicitSourceLabels = [];
function addExplicitSource(s) {
  let v = String(s).trim();
  if (!v) return;
  if (v.startsWith('#')) {
    const t = v.slice(1);
    for (const node of tagItems(t)) { explicitSourceNodes.add(node); explicitSourceLabels.push({ spec: s, node }); }
    return;
  }
  let kind = 'item';
  if (v.startsWith('item:') || v.startsWith('fluid:') || v.startsWith('chemical:')) {
    const p = v.indexOf(':'); kind = v.slice(0, p); v = v.slice(p + 1);
  }
  const node = kind + ':' + v;
  explicitSourceNodes.add(node);
  explicitSourceLabels.push({ spec: s, node });
}
for (const s of (config.sources?.items || [])) addExplicitSource(s);
for (const s of (config.sources?.tags || [])) addExplicitSource(String(s).startsWith('#') ? s : '#' + s);

const excludedSourceSet = new Set();
for (const s of (config.excludeSources || [])) {
  let v = String(s);
  let kind = 'item';
  if (v.startsWith('item:') || v.startsWith('fluid:') || v.startsWith('chemical:')) { const p = v.indexOf(':'); kind = v.slice(0, p); v = v.slice(p + 1); }
  excludedSourceSet.add(kind + ':' + v);
}

function namespaceOf(id) { const p = String(id).indexOf(':'); return p >= 0 ? id.slice(0, p) : 'minecraft'; }

// 每个节点是否有产出者
const producersByNode = new Map(); // nodeId -> [recipe]
for (const r of stdRecipes) for (const o of r.outputs) {
  const arr = producersByNode.get(o.nodeId) || [];
  arr.push(r);
  producersByNode.set(o.nodeId, arr);
}

const baseSourceNodes = new Set();
const sourceReasons = new Map();
function markBase(node, reason) {
  baseSourceNodes.add(node);
  if (!sourceReasons.has(node)) sourceReasons.set(node, reason);
}
for (const node of explicitSourceNodes) markBase(node, 'explicit');
if (config.autoSource !== false) {
  for (const [nodeId, info] of allNodes) {
    if (baseSourceNodes.has(nodeId)) continue;
    if (producersByNode.has(nodeId)) continue;
    if (excludedSourceSet.has(nodeId)) continue;
    const id = info.id;
    if (nonSourcePatterns.some(re => re.test(id))) continue;
    if (info.kind !== 'item') continue; // 流体/化学品不做自动来源，按需在 config.sources 列出
    const ns = namespaceOf(id);
    if (bannedOutputSet.has(id)) continue;
    if (suspiciousNamespaces.has(ns)) {
      if (!rawPatterns.some(re => re.test(id))) continue;
      markBase(nodeId, 'auto-raw-pattern');
    } else {
      markBase(nodeId, 'auto-no-producer');
    }
  }
}

// ---------- 可达性传播（超图 AND-OR）----------
const availability = new Map(); // nodeId -> {step, recipeIndex|null, sourceReason|null}
const recipeState = stdRecipes.map(() => ({ sat: 0, fired: false, satisfiedReqs: new Set() }));
const watchers = new Map(); // nodeId -> [{ri, reqIndex}]
function addWatcher(nodeId, ri, reqIndex) {
  const arr = watchers.get(nodeId) || [];
  arr.push({ ri, reqIndex });
  watchers.set(nodeId, arr);
}

// 初始化：req 计数与 watcher
const initReadyRecipes = [];
for (const r of stdRecipes) {
  const reqs = r.inputs;
  if (reqs.length === 0) { initReadyRecipes.push(r.index); continue; }
  for (let qi = 0; qi < reqs.length; qi++) {
    const req = reqs[qi];
    if (req.tag && req.alts.length === 0) {
      if (config.assumeUnknownTagsAvailable) {
        recipeState[r.index].satisfiedReqs.add(qi);
      }
      continue;
    }
    for (const alt of req.alts) addWatcher(alt, r.index, qi);
  }
  // 已经在基础来源里的 req 预先计数（在后面统一触发）
}

let q = [];
let stepCounter = 0;
function setAvailable(nodeId, info) {
  if (availability.has(nodeId)) return;
  availability.set(nodeId, info);
  q.push(nodeId);
}

function satisfyReq(ri, qi) {
  const st = recipeState[ri];
  if (st.satisfiedReqs.has(qi)) return;
  st.satisfiedReqs.add(qi);
}

const seenSatisfied = new Set();
function propagate() {
  // 先用当前 available 打底
  for (const nodeId of baseSourceNodes) setAvailable(nodeId, { step: 0, recipeIndex: null, sourceReason: sourceReasons.get(nodeId) });
  // 初始检查每个未发射配方的已满足 req
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 200) {
    changed = false;
    for (const r of stdRecipes) {
      const st = recipeState[r.index];
      if (st.fired) continue;
      let sat = 0;
      for (let qi = 0; qi < r.inputs.length; qi++) {
        const req = r.inputs[qi];
        let ok = false;
        if (req.tag && req.alts.length === 0 && config.assumeUnknownTagsAvailable) ok = true;
        else for (const alt of req.alts) if (availability.has(alt)) { ok = true; break; }
        if (ok) { st.satisfiedReqs.add(qi); sat++; }
      }
      if (sat === r.inputs.length) {
        st.fired = true;
        let outAdded = false;
        for (const o of r.outputs) {
          if (!availability.has(o.nodeId)) {
            setAvailable(o.nodeId, { step: stepCounter + 1, recipeIndex: r.index, sourceReason: null });
            outAdded = true;
          }
        }
        if (outAdded) changed = true;
      }
    }
    if (changed) stepCounter++;
  }
}
propagate();

// ---------- 推荐链路 ----------
function pickAlt(req) {
  let best = null;
  for (const alt of req.alts) {
    if (!availability.has(alt)) continue;
    const a = availability.get(alt);
    if (!best || a.step < best.step) best = { nodeId: alt, step: a.step };
  }
  return best ? best.nodeId : null;
}

function buildRequirementTree(req, demandQty, stack, budget) {
  const chosenNode = pickAlt(req);
  if (!chosenNode) {
    return { kind: req.kind, id: req.tag ? '#' + req.tag : req.id, missing: true, reason: req.tag && req.alts.length === 0 ? 'tag-empty' : 'unsatisfied-tag' };
  }
  return buildNodeTree(chosenNode, req.count * demandQty, stack, budget, req.tag ? '#' + req.tag : null);
}

function buildNodeTree(nodeId, demandQty, stack, budget, viaTag) {
  if (budget.nodes++ > (config.maxChainNodes || 12000)) return { node: nodeId, truncated: true };
  const info = availability.get(nodeId);
  if (!info) return { node: nodeId, missing: true };
  const base = { node: nodeId, qty: Math.ceil(demandQty), viaTag: viaTag || undefined };
  if (info.recipeIndex == null) {
    return { ...base, source: info.sourceReason || 'base' };
  }
  if (stack.has(nodeId)) return { ...base, cycle: true };
  if (stack.size > (config.maxChainDepth || 48)) return { ...base, truncated: true };
  const r = stdRecipes[info.recipeIndex];
  stack.add(nodeId);
  let outCount = 1;
  for (const o of r.outputs) if (o.nodeId === nodeId) { outCount = o.count || 1; break; }
  const factor = demandQty / outCount;
  const children = [];
  for (const req of r.inputs) {
    children.push(buildRequirementTree(req, factor, stack, budget));
  }
  stack.delete(nodeId);
  return { ...base, recipe: { id: r.id, type: r.type }, children };
}

function aggregateRaw(tree) {
  const rawQty = new Map();
  let recipeNodes = 0;
  let maxDepth = 0;
  let truncated = false;
  function walk(t, depth) {
    if (!t || typeof t !== 'object') return;
    if (t.truncated) truncated = true;
    if (t.recipe) {
      recipeNodes++;
      if (depth > maxDepth) maxDepth = depth;
      for (const c of t.children || []) walk(c, depth + 1);
    } else if (t.node && t.source) {
      rawQty.set(t.node, (rawQty.get(t.node) || 0) + (t.qty || 1));
    }
  }
  walk(tree, 0);
  return {
    rawMaterials: [...rawQty.entries()].sort((a, b) => b[1] - a[1]).map(([node, qty]) => ({ node, qty })),
    recipeNodes, maxDepth, truncated,
  };
}

function renderTreeLines(tree, maxLines = 400) {
  const lines = [];
  function nodeLabel(t) {
    if (t.recipe) return `${t.node} ×${t.qty || 1}` + (t.viaTag ? ` (via ${t.viaTag})` : '') + `  ⇐ [${t.recipe.type}] ${t.recipe.id}`;
    if (t.missing) return `${t.node || ('#' + t.id) || '?'}  ✗ 缺失` + (t.reason ? ` (${t.reason})` : '');
    if (t.source) return `${t.node} ×${t.qty || 1}  ← 源(${t.source})` + (t.viaTag ? ` (via ${t.viaTag})` : '');
    if (t.cycle) return `${t.node} ×${t.qty || 1}  ↺ 循环`;
    if (t.truncated) return `${t.node} ...（截断）`;
    return `${t.node || '?'}`;
  }
  let cut = false;
  function walk(t, depth, prefix, isLast) {
    if (!t || typeof t !== 'object') return;
    if (lines.length >= maxLines) { cut = true; return; }
    lines.push(prefix + (depth === 0 ? '' : (isLast ? '└─ ' : '├─ ')) + nodeLabel(t));
    const kids = t.children || [];
    for (let i = 0; i < kids.length; i++) {
      if (lines.length >= maxLines) { cut = true; return; }
      walk(kids[i], depth + 1, prefix + (depth === 0 ? '' : (isLast ? '   ' : '│  ')), i === kids.length - 1);
    }
  }
  walk(tree, 0, '', true);
  if (cut) lines.push(`...（输出超过 ${maxLines} 行，完整结构见 result.json）`);
  return lines;
}

// ---------- 目标分析 ----------
function parseNodeSpec(s) {
  const v = String(s);
  if (v.startsWith('fluid:')) return { kind: 'fluid', id: v.slice(6), nodeId: v };
  if (v.startsWith('chemical:')) return { kind: 'chemical', id: v.slice(9), nodeId: v };
  if (v.startsWith('item:')) return { kind: 'item', id: v.slice(5), nodeId: v };
  return { kind: 'item', id: v, nodeId: 'item:' + v };
}

function reqSatisfied(req) {
  if (req.tag && req.alts.length === 0 && config.assumeUnknownTagsAvailable) return true;
  return req.alts.some(a => availability.has(a));
}

function diagnoseNode(nodeId, depth, stack, memo) {
  if (availability.has(nodeId)) return { node: nodeId, available: true };
  if (depth > (config.diagnoseDepth || 12)) return { node: nodeId, truncated: true };
  if (stack.has(nodeId)) return { node: nodeId, cycle: true };
  const producers = producersByNode.get(nodeId) || [];
  if (producers.length === 0) {
    const info = allNodes.get(nodeId);
    return { node: nodeId, reason: 'no-producer', namespace: info ? namespaceOf(info.id) : null };
  }
  stack.add(nodeId);
  const out = { node: nodeId, recipes: [] };
  for (const r of producers.slice(0, config.maxProducersPerNode || 12)) {
    const missing = [];
    for (let qi = 0; qi < r.inputs.length; qi++) {
      const req = r.inputs[qi];
      if (reqSatisfied(req)) continue;
      const item = { req: req.tag ? '#' + req.tag : req.id, kind: req.kind, count: req.count };
      if (req.tag && req.alts.length === 0) {
        item.reason = 'tag-empty（导出数据里该标签没有成员）';
      } else if (req.tag) {
        item.reason = 'tag-no-available-member';
        const subs = [];
        for (const alt of req.alts.slice(0, 8)) {
          if (availability.has(alt)) continue;
          const d = diagnoseNode(alt, depth + 1, stack, memo);
          subs.push(d);
        }
        item.blocked = subs;
      } else {
        const alt = req.alts[0] || (req.kind + ':' + req.id);
        item.blocked = [diagnoseNode(alt, depth + 1, stack, memo)];
      }
      missing.push(item);
    }
    out.recipes.push({ id: r.id, type: r.type, missing });
  }
  stack.delete(nodeId);
  return out;
}

function collectRootCauses(diag, causes, tagsSeen) {
  if (!diag || typeof diag !== 'object') return;
  if (diag.reason === 'no-producer') causes.add(diag.node);
  if (diag.reason && String(diag.reason).includes('tag')) tagsSeen.add(diag.node + ':' + diag.reason);
  for (const r of diag.recipes || []) for (const m of r.missing || []) {
    if (m.reason && String(m.reason).includes('tag')) tagsSeen.add(m.req + ':' + m.reason);
    for (const b of m.blocked || []) collectRootCauses(b, causes, tagsSeen);
  }
}

const targetResults = [];
for (const spec of (config.targets || [])) {
  const t = parseNodeSpec(spec);
  const result = { target: spec, nodeId: t.nodeId, node: allNodes.get(t.nodeId) || { nodeId: t.nodeId, kind: t.kind, id: t.id }, reachable: false };
  result.recipeCount = (producersByNode.get(t.nodeId) || []).length;
  if (availability.has(t.nodeId)) {
    result.reachable = true;
    const info = availability.get(t.nodeId);
    result.step = info.step;
    result.sourceReason = info.sourceReason;
    const budget = { nodes: 0 };
    const tree = buildNodeTree(t.nodeId, 1, new Set(), budget, null);
    const agg = aggregateRaw(tree);
    result.chain = { tree, rawMaterials: agg.rawMaterials, recipeNodes: agg.recipeNodes, maxDepth: agg.maxDepth, truncated: agg.truncated, lines: renderTreeLines(tree, config.maxReportLines || 500) };
  } else {
    const causes = new Set();
    const tagsSeen = new Set();
    const memo = new Map();
    const diag = diagnoseNode(t.nodeId, 0, new Set(), memo);
    collectRootCauses(diag, causes, tagsSeen);
    result.diagnosis = diag;
    result.directProducers = (producersByNode.get(t.nodeId) || []).map(r => ({ id: r.id, type: r.type, missing: (diag.recipes || []).find(x => x.id === r.id)?.missing || [] }));
    result.rootCauses = [...causes].sort();
    result.missingTags = [...tagsSeen].sort();
  }
  targetResults.push(result);
}

// ---------- 全局不可达清单 ----------
const unreachableProduced = [];
for (const [nodeId, producers] of producersByNode) {
  if (availability.has(nodeId)) continue;
  const blockedBy = new Set();
  for (const r of producers) {
    let any = false;
    for (const req of r.inputs) {
      if (reqSatisfied(req)) continue;
      any = true;
      const rep = req.tag ? '#' + req.tag : (req.alts[0] || (req.kind + ':' + req.id));
      blockedBy.add(rep);
    }
    if (!any) blockedBy.add('(配方输入均可达但未触发)');
  }
  unreachableProduced.push({
    node: nodeId,
    kind: allNodes.get(nodeId)?.kind || 'item',
    id: allNodes.get(nodeId)?.id || nodeId,
    producers: producers.map(r => ({ id: r.id, type: r.type })),
    blockedBy: [...blockedBy].slice(0, 12),
  });
}
unreachableProduced.sort((a, b) => a.node.localeCompare(b.node));

const missingBaseNodes = [];
for (const [nodeId, info] of allNodes) {
  if (availability.has(nodeId)) continue;
  if (producersByNode.has(nodeId)) continue;
  missingBaseNodes.push({ node: nodeId, kind: info.kind, id: info.id, namespace: namespaceOf(info.id), bannedOutput: info.kind === 'item' && bannedOutputSet.has(info.id) });
}
missingBaseNodes.sort((a, b) => a.node.localeCompare(b.node));

// ---------- 限制对账 ----------
const exportedRecipeIds = new Set(stdRecipes.map(r => r.id));
const bannedOutputViolations = [];
for (const [outId, ev] of Object.entries(bannedOutputs)) {
  const hits = outputIndex.get(outId) || [];
  if (!hits.length) continue;
  const producedBy = hits.map(h => ({ id: h.id, type: h.type, byPackScript: isPackAddedRecipe(h.id) }));
  bannedOutputViolations.push({
    output: outId,
    removeEvidence: ev,
    allByPackScript: producedBy.every(h => h.byPackScript),
    stillProducedBy: producedBy,
  });
}
const bannedIdViolations = [];
for (const [id, ev] of Object.entries(bannedIds)) {
  if (exportedRecipeIds.has(id)) bannedIdViolations.push({ id, removedBy: ev });
}
const bannedTypeStats = [];
for (const [type, count] of Object.entries(bannedTypes)) {
  let present = 0;
  for (const r of stdRecipes) if (r.type === type) present++;
  bannedTypeStats.push({ type, removeCallCount: count, stillPresent: present });
}
bannedTypeStats.sort((a, b) => b.stillPresent - a.stillPresent);

// ---------- 输出 ----------
const timestamp = new Date().toISOString();
const result = {
  generatedAt: timestamp,
  input: INPUT_PATH,
  exportMeta: exportMeta,
  config: {
    targets: config.targets,
    sources: config.sources || {},
    autoSource: config.autoSource !== false,
    suspiciousNamespaces: [...suspiciousNamespaces],
    assumeUnknownTagsAvailable: !!config.assumeUnknownTagsAvailable,
  },
  stats: {
    recipes: syntaxStats,
    types: Object.fromEntries(Object.entries(stdRecipes.reduce((m, r) => { m[r.type] = (m[r.type] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1])),
    tagsExported: countTagKeys(),
    nodes: allNodes.size,
    nodesWithProducer: producersByNode.size,
    baseSources: baseSourceNodes.size,
    baseSourceReasons: [...baseSourceNodes].reduce((m, n) => { const k = sourceReasons.get(n); m[k] = (m[k] || 0) + 1; return m; }, {}),
    reachableNodes: availability.size,
    reachableProducedNodes: [...availability.keys()].filter(n => producersByNode.has(n)).length,
    unreachableProducedNodes: unreachableProduced.length,
    missingBaseNodes: missingBaseNodes.length,
    unavailableRequestedTags: [...new Set(stdRecipes.flatMap(r => r.inputs.filter(q => q.tag && q.alts.length === 0).map(q => q.tag)))].length,
  },
  restrictions: {
    stats: restrictions.stats,
    bannedOutputsCount: Object.keys(bannedOutputs).length,
    bannedIdsCount: Object.keys(bannedIds).length,
    bannedTypes: bannedTypeStats,
    bannedOutputViolations,
    bannedIdViolations,
    regexFilterCount: (restrictions.regexOtherFilters || []).length,
    skippedScripts: restrictions.skipped,
  },
  targets: targetResults,
};

const unobtainable = {
  generatedAt: timestamp,
  note: '无可推荐链路清单：包含（1）有配方但当前来源假设下不可达的物品；（2）无任何配方且不在基础来源中的被引用物品。完整清单，按需查看。',
  assumptions: result.config,
  targets: targetResults.map(t => ({
    target: t.target, reachable: t.reachable,
    ...(t.reachable ? {} : { rootCauses: t.rootCauses, missingTags: t.missingTags }),
  })),
  unreachableProduced,
  missingBaseNodes,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'result.json'), JSON.stringify(result, null, 2));
fs.writeFileSync(path.join(OUT_DIR, 'unobtainable_list.json'), JSON.stringify(unobtainable, null, 2));

// ---------- Markdown 报告 ----------
const lines = [];
const P = (...s) => lines.push(...s);
P('# Unbound 合成配方链路分析报告', '');
P(`- 生成时间：${timestamp}`);
P(`- 输入：\`${INPUT_PATH}\``);
if (exportMeta && exportMeta.exportedAt) P(`- 导出时间：${exportMeta.exportedAt}（配方 ${exportMeta.recipeCount ?? '?'} 条，codec ${exportMeta.encodedCount ?? '?'} / fallback ${exportMeta.fallbackCount ?? '?'} / 标签 ${exportMeta.tagCount ?? '?'}）`);
P(`- 标准化后：${syntaxStats.withOutputs} 条有产出的配方，${syntaxStats.withInputs} 条有输入的配方，${allNodes.size} 个节点（物品/流体/化学品），${countTagKeys()} 个已导出物品/流体标签`);
P(`- 基础来源（视为无需合成即可获得）：${baseSourceNodes.size} 个节点；当前可达产出节点：${result.stats.reachableProducedNodes}；不可达产出节点：${unreachableProduced.length}`, '');
P('> 说明：本报告把配方当作 AND-OR 超图：配方全部输入可达 → 所有产出可达；`#标签` 输入只要有任意一个成员可达即满足。');
P('> 基础来源 = `config.json` 显式列出的源 + 自动假设（无产出配方且不属于整合包自研命名空间，或符合 raw/ore 等原材料命名；被脚本 remove 的产出不会被当作源）。');
P('> 自动假设可能把个别“本该合成但无配方”的模组物品误当源，推荐链路的原始材料清单可用于人工复核。', '');

P('## 1. 目标物品链路结果', '');
if (!targetResults.length) P('（config.json 中 targets 为空）');
for (const t of targetResults) {
  P(`### ${t.reachable ? '✅' : '❌'} \`${t.target}\``);
  P(`- 节点：\`${t.nodeId}\`，直接产出配方数：${t.recipeCount}`);
  if (t.reachable) {
    P(`- 结论：**存在可用链路**（推导步数 ${t.step ?? '?'}${t.sourceReason ? `，本身是基础来源(${t.sourceReason})` : ''}）`);
    P(`- 链路规模：${t.chain.recipeNodes} 个配方节点，最大深度 ${t.chain.maxDepth}，涉及 ${t.chain.rawMaterials.length} 种原始材料${t.chain.truncated ? '（超限截断）' : ''}`);
    P('- 原始材料汇总（乘以产出数量折算后的近似需求）：');
    for (const rm of t.chain.rawMaterials.slice(0, 40)) P(`  - \`${rm.node}\` ×${rm.qty}`);
    if (t.chain.rawMaterials.length > 40) P(`  - … 其余 ${t.chain.rawMaterials.length - 40} 种见 result.json`);
    P('', '推荐合成链路（自上而下）：', '```text', ...t.chain.lines, '```');
  } else {
    P('- 结论：**未找到可用链路**');
    if (!t.recipeCount) {
      P('- 原因：导出配方的产出中**没有任何配方产出该物品**（可能是世界掉落/战利品/交易/创造专属，或相关配方加载失败）。');
    } else {
      P('- 直接关系：');
      for (const pr of t.directProducers.slice(0, 20)) {
        const miss = pr.missing.length ? pr.missing.map(m => `${m.kind}:${m.req}${m.count ? '×' + m.count : ''}`).join('、') : '（输入在图上可达但未触发，请检查）';
        P(`  - [${pr.type}] \`${pr.id}\` 缺少：${miss}`);
      }
      if (t.directProducers.length > 20) P(`  - … 其余 ${t.directProducers.length - 20} 条见 result.json`);
    }
    if (t.missingTags && t.missingTags.length) P(`- 空/缺失标签：${t.missingTags.slice(0, 20).map(x => '`' + x + '`').join('、')}`);
    if (t.rootCauses && t.rootCauses.length) {
      P(`- 根因节点（无配方且非基础来源，共 ${t.rootCauses.length} 个）：`);
      for (const c of t.rootCauses.slice(0, 40)) P(`  - \`${c}\`` + (c.startsWith('item:') && bannedOutputSet.has(c.slice(5)) ? '（被脚本封禁产出）' : ''));
      if (t.rootCauses.length > 40) P(`  - … 其余见 result.json`);
    }
  }
  P('');
}

P('## 2. 限制对账（是否有其他模组/脚本让删除不生效）', '');
P(`脚本静态模拟：${restrictions.stats.scripts} 个 server 脚本，加载 ${restrictions.stats.loaded} 个，跳过 ${restrictions.stats.skipped} 个；捕获 remove 调用 ${restrictions.stats.removalCalls} 次。`);
P(`提取到：按 output 删除 ${Object.keys(bannedOutputs).length} 条、按 id 删除 ${Object.keys(bannedIds).length} 条、按 type 删除 ${Object.keys(bannedTypes).length} 种；另有 ${(restrictions.regexOtherFilters || []).length} 条正则/特殊过滤仅作提示，未纳入逐物品对账。`, '');
if (bannedOutputViolations.length) {
  const suspicious = bannedOutputViolations.filter(v => !v.allByPackScript);
  const rewrites = bannedOutputViolations.filter(v => v.allByPackScript);
  P(`共 ${bannedOutputViolations.length} 个被 remove({output}) 的物品在最终导出中仍有产出：其中 **${suspicious.length} 个含“非脚本添加”的配方（疑似其他模组绕过/漏删，优先检查）**，${rewrites.length} 个全部由包内脚本重写添加（通常为预期改配方）。`, '');
  if (suspicious.length) {
    P(`### ⚠️ 疑似其他模组/非脚本添加的产出（${suspicious.length} 个）`, '');
    for (const v of suspicious.slice(0, 120)) {
      const ev = v.removeEvidence.map(e => `${e.file}${e.type ? `[type=${e.type}]` : ''}`).join('、');
      P(`- \`${v.output}\` ← remove 于 ${ev}`);
      for (const h of v.stillProducedBy.slice(0, 10)) {
        P(`  - ${h.byPackScript ? '脚本重写' : '⚠️ 非脚本添加'}：\`${h.id}\` [${h.type}]`);
      }
      if (v.stillProducedBy.length > 10) P(`  - … 共 ${v.stillProducedBy.length} 条`);
    }
    if (suspicious.length > 120) P(`- … 其余 ${suspicious.length - 120} 条见 result.json`);
    P('');
  }
  if (rewrites.length) {
    P(`### ℹ️ 脚本删除后自行重写（${rewrites.length} 个，作为提示）`, '');
    for (const v of rewrites.slice(0, 80)) {
      P(`- \`${v.output}\` ← ${v.stillProducedBy.slice(0, 4).map(h => '`' + h.id + '` [' + h.type + ']').join('、')}${v.stillProducedBy.length > 4 ? '…' : ''}`);
    }
    if (rewrites.length > 80) P(`- … 其余 ${rewrites.length - 80} 个见 result.json`);
    P('');
  }
} else {
  P('✅ 没有发现被 remove({output}) 的物品仍被任何导出配方产出。', '');
}
if (bannedIdViolations.length) {
  P(`⚠️ **被 remove({id}) 的配方 id 仍存在于导出中，共 ${bannedIdViolations.length} 条**：`, '');
  for (const v of bannedIdViolations.slice(0, 80)) P(`- \`${v.id}\`（remove 于 ${v.removedBy.join('、')}）`);
  if (bannedIdViolations.length > 80) P(`- … 其余见 result.json`);
  P('');
} else {
  P('✅ 没有被 remove({id}) 的配方 id 残留在导出中。', '');
}
const typePresent = bannedTypeStats.filter(x => x.stillPresent > 0);
if (typePresent.length) {
  P('ℹ️ 按 type 删除后仍存在配方的类型（其中很多是“整类删除后再用脚本重建”的正常情况，仅作提示）：');
  for (const x of typePresent.slice(0, 20)) P(`- \`${x.type}\`：仍存在 ${x.stillPresent} 条（脚本 remove 调用 ${x.removeCallCount} 次）`);
  P('');
}

P('## 3. 全局汇总与无可推荐链路清单', '');
P(`- 导出配方总数：${rawRecipes.length}；有产出配方：${syntaxStats.withOutputs}；无产出（特殊/仅展示）配方：${syntaxStats.noOutputs}；无输入配方：${syntaxStats.noInputs}`);
P(`- 可达产出节点：${result.stats.reachableProducedNodes} / ${producersByNode.size}`);
P(`- 不可达产出节点（有配方但推不出来）：${unreachableProduced.length}`);
P(`- 缺失的基础节点（被配方引用、但既无产出者也不是基础来源）：${missingBaseNodes.length}`);
P(`- 完整清单：\`out/unobtainable_list.json\`；完整结构化结果：\`out/result.json\``, '');
if (unreachableProduced.length) {
  P('不可达产出节点（前 60 个，按 id 排序）：');
  for (const u of unreachableProduced.slice(0, 60)) {
    P(`- \`${u.node}\`：${u.producers.length} 条配方 [${u.producers.slice(0, 3).map(p => p.type).join(', ')}${u.producers.length > 3 ? '…' : ''}]；卡在 ${u.blockedBy.slice(0, 4).map(x => '`' + x + '`').join('、')}${u.blockedBy.length > 4 ? '…' : ''}`);
  }
  if (unreachableProduced.length > 60) P(`- … 其余 ${unreachableProduced.length - 60} 个见 unobtainable_list.json`);
  P('');
}
if (missingBaseNodes.length) {
  const suspicious = missingBaseNodes.filter(x => suspiciousNamespaces.has(x.namespace) || x.bannedOutput);
  P(`缺失基础节点中，属于整合包自研命名空间或被封禁产出的（最可能是真正的“断链点”）共 ${suspicious.length} 个：`);
  for (const m of suspicious.slice(0, 80)) P(`- \`${m.node}\`${m.bannedOutput ? '（banned output）' : ''}`);
  if (suspicious.length > 80) P(`- … 其余 ${suspicious.length - 80} 个见 unobtainable_list.json`);
  P('');
}

P('## 4. 方法与假设', '');
P('- 配方标准化由启发式规则从配方 JSON 提取 inputs/outputs，覆盖 vanilla、Mekanism、EnderIO、Immersive Engineering、LTXI、MBD2/Unbound 自定义格式与 `mmcr:machine_recipe` 的 `requirements[].io` 格式；未能识别的冷门字段可能漏读。');
P('- 数量仅用于折算原始材料，不参与可达性；有概率的副产物按可获得处理。');
P('- 若某物品没有任何产出配方且属于可疑命名空间，但它是世界生成原料，请把它加入 `config.json` 的 `sources.items`（例如 `unbound:raw_galena`）；反之若自动来源误把不可获得物品当源，可用 `excludeSources` 排除后重跑。');
P('- 本整合包使用大量自定义多方块/机器配方；若导出中某类型配方缺失，请检查 `/ubnh_export_recipes` 的 meta.errors 或导出数据中的 fallback 数量。');

fs.writeFileSync(path.join(OUT_DIR, 'report.md'), lines.join('\n'), 'utf8');

console.log(`[recipe-graph] 输入: ${INPUT_PATH}`);
console.log(`[recipe-graph] 配方 ${rawRecipes.length} 条（有产出 ${syntaxStats.withOutputs}，fallback/解析失败 ${syntaxStats.parseFailed}）；节点 ${allNodes.size}，可达产出节点 ${result.stats.reachableProducedNodes}/${producersByNode.size}`);
console.log(`[recipe-graph] 目标: ${targetResults.map(t => `${t.target}=${t.reachable ? 'OK' : 'NO'}`).join(', ')}`);
console.log(`[recipe-graph] 限制对账: bannedOutputs 仍产出 ${bannedOutputViolations.length}，bannedIds 残留 ${bannedIdViolations.length}`);
console.log(`[recipe-graph] 输出目录: ${OUT_DIR}（report.md / result.json / unobtainable_list.json）`);
