// 在 Node vm 沙箱里模拟执行 kubejs/server_scripts，收集所有 event.remove(...) 过滤条件。
// 目的：拿到「整合包脚本打算删掉的配方（id / 产出 / 类型）」，用于和运行时导出的最终配方对账，
//       检查是否有其他模组/脚本让限制没有生效。
// 用法：node tools/recipe-graph/legacy/extract-restrictions.mjs [--json]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makeProxy(name = 'mock') {
  const fn = function () { return makeProxy(name + '()'); };
  return new Proxy(fn, {
    get(_t, prop) {
      if (prop === Symbol.toPrimitive) return () => '';
      if (prop === 'toString' || prop === 'valueOf') return () => '';
      if (prop === 'then') return undefined;
      if (prop === 'length') return 0;
      if (['forEach', 'map', 'filter', 'push', 'add', 'size'].includes(String(prop))) return () => makeProxy(name + '.' + String(prop));
      return makeProxy(name + '.' + String(prop));
    },
    apply() { return makeProxy(name + '()'); },
    construct() { return makeProxy('new ' + name); },
  });
}

function makeBuilder(rec = {}, addedIds = null) {
  let self;
  const fn = function () { return self; };
  self = new Proxy(fn, {
    get(_t, prop) {
      if (prop === 'then') return undefined;
      if (prop === 'toString' || prop === 'valueOf') return () => '';
      if (prop === Symbol.toPrimitive) return () => '';
      if (prop === 'id') return (v) => {
        if (v != null) {
          const id = String(v);
          rec.id = id;
          if (addedIds) addedIds.add(id);
        }
        return self;
      };
      return () => self;
    },
    apply() { return self; },
  });
  return self;
}

function isRegexLike(v) {
  return v != null && typeof v === 'object' && typeof v.source === 'string' &&
    (Object.prototype.toString.call(v) === '[object RegExp]' || 'flags' in v || 'global' in v || 'ignoreCase' in v);
}

function normalizeFilter(f) {
  const out = {};
  if (f == null) return out;
  if (typeof f === 'string') return { id: f };
  if (Array.isArray(f)) return { __array: f.map(normalizeFilter) };
  for (const k of ['id', 'output', 'input', 'type', 'mod', 'group']) {
    if (f[k] == null) continue;
    const v = f[k];
    if (isRegexLike(v)) out[k] = { __regex: v.source };
    else if (typeof v === 'string' || typeof v === 'number') out[k] = String(v);
    else { try { out[k] = String(v); } catch { /* ignore */ } }
  }
  return out;
}

export function extractRestrictions(rootDir, opts = {}) {
  const debug = !!opts.debug;
  const scriptsDir = path.join(rootDir, 'kubejs', 'server_scripts');
  const startupDir = path.join(rootDir, 'kubejs', 'startup_scripts');
  const files = fs.existsSync(scriptsDir)
    ? fs.readdirSync(scriptsDir).filter(f => f.endsWith('.js')).sort()
    : [];
  const startupFiles = fs.existsSync(startupDir)
    ? fs.readdirSync(startupDir).filter(f => f.endsWith('.js')).sort()
    : [];
  const removals = [];
  const addedIds = new Set();
  const skipped = [];
  let loaded = 0;
  const sharedGlobal = { poolApi: makeProxy('poolApi') };

  // 为单个脚本创建沙箱上下文；recipeHandlers 由调用方读取
  function makeContext(file, recipeHandlers) {
    const mkEvent = (kind) => new Proxy({
      remove(filter) {
        if (kind !== 'recipes') return;
        const nf = normalizeFilter(filter);
        if (nf.__array) for (const x of nf.__array) removals.push({ file, filter: x });
        else removals.push({ file, filter: nf });
      },
      custom(json) {
        const rec = {};
        if (json && typeof json === 'object' && typeof json.id === 'string') {
          rec.id = json.id;
          addedIds.add(rec.id);
        }
        return makeBuilder(rec, addedIds);
      },
    }, {
      get(t, prop) {
        if (prop in t) return t[prop];
        if (prop === 'then') return undefined;
        return (...args) => {
          // 常见写法 event.shaped(...).id('x')：先返回可变 builder，.id() 时登记
          return makeBuilder({}, addedIds);
        };
      },
    });

    const sandbox = {
      console: { info() {}, warn() {}, error() {}, log() {}, debug() {} },
      ServerEvents: new Proxy({}, {
        get(_t, prop) {
          return (handler) => {
            if (typeof handler === 'function' && prop === 'recipes') recipeHandlers.push(handler);
          };
        },
      }),
      StartupEvents: new Proxy({}, { get: () => () => makeBuilder({}, addedIds) }),
      Platform: new Proxy({ mods: new Proxy({}, { get: () => ({}) }) }, {
        get(t, p) { if (p in t) return t[p]; return makeProxy('Platform.' + String(p)); },
      }),
      Java: { loadClass: () => makeProxy('JavaClass') },
      global: sharedGlobal,
      Item: makeProxy('Item'),
      Ingredient: makeProxy('Ingredient'),
      Fluid: makeProxy('Fluid'),
      Block: makeProxy('Block'),
      Color: makeProxy('Color'),
      NBT: makeProxy('NBT'),
      JsonIO: makeProxy('JsonIO'),
      Utils: makeProxy('Utils'),
      Text: makeProxy('Text'),
      Component: makeProxy('Component'),
      $: makeProxy('$'),
      __event: null,
      setTimeout: () => 0,
    };
    Object.defineProperty(sandbox, '__event', {
      get() { return null; },
    });
    const ctx = vm.createContext(new Proxy(sandbox, {
      has() { return true; },
      get(t, p) {
        if (p in t) return t[p];
        if (p === Symbol.unscopables || p === 'undefined') return undefined;
        return makeProxy('global.' + String(p));
      },
    }));
    return { ctx, mkEvent };
  }

  // 先执行 startup_scripts：它们定义 global.UB_ASSEMBLY / global.UB_CHEM_REACTOR 等桥函数
  for (const file of startupFiles) {
    const full = path.join(startupDir, file);
    try {
      const code = fs.readFileSync(full, 'utf8');
      const { ctx } = makeContext(file, []);
      vm.runInContext(code, ctx, { filename: 'startup/' + file, timeout: 2000 });
    } catch (e) {
      if (debug) skipped.push({ file: 'startup/' + file, stage: 'load', error: String(e && e.message || e).slice(0, 160) });
    }
  }

  for (const file of files) {
    const full = path.join(scriptsDir, file);
    const code = fs.readFileSync(full, 'utf8');
    const recipeHandlers = [];
    const { ctx, mkEvent } = makeContext(file, recipeHandlers);
    try {
      vm.runInContext(code, ctx, { filename: file, timeout: 3000 });
      loaded++;
    } catch (e) {
      skipped.push({ file, stage: 'load', error: String(e && e.message || e).slice(0, 160) });
      continue;
    }
    for (const h of recipeHandlers) {
      try {
        h(mkEvent('recipes'));
      } catch (e) {
        skipped.push({ file, stage: 'recipes', error: String(e && e.message || e).slice(0, 160) });
      }
    }
  }

  const bannedOutputs = new Map(); // output -> [{file, type?}]
  const bannedIds = new Map();
  const bannedTypes = new Map();
  const bannedInputs = new Map();
  const otherFilters = [];
  for (const { file, filter } of removals) {
    if (!filter || typeof filter !== 'object') continue;
    if (typeof filter.output === 'string') {
      const arr = bannedOutputs.get(filter.output) || [];
      arr.push({ file, type: filter.type || null });
      bannedOutputs.set(filter.output, arr);
    }
    if (typeof filter.id === 'string') {
      const arr = bannedIds.get(filter.id) || [];
      arr.push(file);
      bannedIds.set(filter.id, arr);
    }
    if (typeof filter.type === 'string') {
      bannedTypes.set(filter.type, (bannedTypes.get(filter.type) || 0) + 1);
    }
    if (typeof filter.input === 'string') {
      const arr = bannedInputs.get(filter.input) || [];
      arr.push({ file, type: filter.type || null });
      bannedInputs.set(filter.input, arr);
    }
    if (filter.output != null && typeof filter.output === 'object' && filter.output.__regex) otherFilters.push({ file, filter });
    else if (filter.id != null && typeof filter.id === 'object' && filter.id.__regex) otherFilters.push({ file, filter });
  }
  const toObj = (m) => {
    const o = {};
    for (const [k, v] of [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))) o[k] = v;
    return o;
  };
  return {
    stats: { scripts: files.length, loaded, skipped: skipped.length, removalCalls: removals.length },
    skipped,
    bannedOutputs: toObj(bannedOutputs),
    bannedIds: toObj(bannedIds),
    bannedTypes: toObj(bannedTypes),
    bannedInputs: toObj(bannedInputs),
    regexOrOtherFilters: otherFilters,
    addedIds: [...addedIds].sort(),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(__dirname, '..', '..', '..');
  const res = extractRestrictions(root, { debug: process.argv.includes('--debug') });
  if (process.argv.includes('--json')) console.log(JSON.stringify(res, null, 2));
  else {
    console.log(`scripts=${res.stats.scripts} loaded=${res.stats.loaded} skipped=${res.stats.skipped} removalCalls=${res.stats.removalCalls}`);
    console.log(`bannedOutputs=${Object.keys(res.bannedOutputs).length} bannedIds=${Object.keys(res.bannedIds).length} bannedTypes=${Object.keys(res.bannedTypes).length}`);
    if (process.argv.includes('--debug') && res.skipped.length) console.log('skipped:', res.skipped.slice(0, 12));
  }
}
