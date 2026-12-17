// ============================================================
// 静态分层采集 —— Node 沙箱宿主（由 collect.py 调用）
//
//   node js/harness.mjs --out <outDir> --kubejs <kubejsDir>
//
// 读取  <outDir>/original_recipes.json, tags_static.json, mods.json
// 写出  <outDir>/effective_recipes.json, removed.json, tags_final.json, harness_result.json
//
// 执行顺序：
//   1. startup_scripts 里定义 global.* 的脚本（提供 global.poolApi / UB_ASSEMBLY / UB_CHEM_REACTOR）
//   2. server_scripts 全部 *.js（按文件名字典序，与 KubeJS 一致）
//   3. 各脚本注册的事件回调：先 tags 后 recipes，按注册顺序逐个执行（单个超时/报错不影响其它）
// ============================================================
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function arg(name, def) {
  const i = process.argv.indexOf('--' + name)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def
}

const outDir = path.resolve(arg('out', path.join(__dirname, '..', 'out')))
const kubejsDir = path.resolve(arg('kubejs', path.join(__dirname, '..', '..', '..', 'kubejs')))
const SCRIPT_LOAD_TIMEOUT = Number(arg('load-timeout', '15000'))
const HANDLER_TIMEOUT = Number(arg('handler-timeout', '20000'))

const original = JSON.parse(fs.readFileSync(path.join(outDir, 'original_recipes.json'), 'utf8'))
const tagsStatic = JSON.parse(fs.readFileSync(path.join(outDir, 'tags_static.json'), 'utf8'))
const mods = JSON.parse(fs.readFileSync(path.join(outDir, 'mods.json'), 'utf8'))

const sandbox = {
  __INPUT: { originalRecipes: original.recipes || {}, tags: tagsStatic || {}, rawTags: original.rawTags, absentItems: original.absentItems, mods: mods || {} },
  __HOST: {
    sha1: (s) => crypto.createHash('sha1').update(String(s)).digest('hex'),
    now: () => new Date().toISOString()
  }
}
const ctx = vm.createContext(sandbox)
vm.runInContext(fs.readFileSync(path.join(__dirname, 'kubejs_shim.js'), 'utf8'), ctx, { filename: 'kubejs_shim.js' })

function ctxJson(v) { return JSON.stringify(v) }

function recordError(file, phase, err) {
  const text = String((err && err.stack) || err)
  try {
    vm.runInContext(`__harness.recordError(${ctxJson(file)}, ${ctxJson(phase)}, ${ctxJson(text)})`, ctx)
  } catch (e) { /* ignore */ }
}

function setFile(rel) {
  vm.runInContext(`__harness.setFile(${ctxJson(rel)})`, ctx)
}

function listJs(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort()
}

// ---------- 1. startup：只跑定义了 global.* 的脚本 ----------
const startupDir = path.join(kubejsDir, 'startup_scripts')
const startupGlobals = []
for (const f of listJs(startupDir)) {
  const code = fs.readFileSync(path.join(startupDir, f), 'utf8')
  if (/global\.[A-Za-z_$][\w$]*\s*=/.test(code)) startupGlobals.push(f)
}
for (const f of startupGlobals) {
  const rel = 'startup_scripts/' + f
  const code = fs.readFileSync(path.join(startupDir, f), 'utf8')
  setFile(rel)
  try {
    vm.runInContext('(function () {\n' + code + '\n})()', ctx, { filename: rel, timeout: SCRIPT_LOAD_TIMEOUT })
    vm.runInContext(`__harness.noteLoaded(${ctxJson(rel)}, 'startup-globals')`, ctx)
  } catch (e) {
    recordError(rel, 'startup load', e)
  }
}

// ---------- 2. server_scripts ----------
const serverDir = path.join(kubejsDir, 'server_scripts')
const serverFiles = listJs(serverDir)
// Use only explicit single-block layers. Randomized states need separate probes.
const columns = {}
const featureDir = path.join(kubejsDir, 'data/kubejs/worldgen/configured_feature')
if (fs.existsSync(featureDir)) for (const file of fs.readdirSync(featureDir).filter(x => x.endsWith('.json'))) {
  let feature
  try { feature = JSON.parse(fs.readFileSync(path.join(featureDir, file), 'utf8')) } catch { continue }
  const layers = feature?.config?.layers
  if (feature.type === 'minecraft:block_column' && feature.config.direction === 'up' && layers?.length &&
      layers.every(x => (x.height === 1 || (x.height.type === 'minecraft:constant' && x.height.value === 1)) &&
        x.provider.type === 'minecraft:simple_state_provider'))
    columns['kubejs:' + file.slice(0, -5)] = layers.map(x => x.provider.state)
}
let serverLoaded = 0
for (const f of serverFiles) {
  const rel = 'server_scripts/' + f
  const code = fs.readFileSync(path.join(serverDir, f), 'utf8')
  setFile(rel)
  try {
    vm.runInContext('(function () {\n' + code + '\n})()', ctx, { filename: rel, timeout: SCRIPT_LOAD_TIMEOUT })
    vm.runInContext(`__harness.noteLoaded(${ctxJson(rel)}, 'server')`, ctx)
    serverLoaded++
    if (code.includes('BlockEvents.') || code.includes('LevelEvents.tick')) {
      const ids = [...new Set(code.match(/[a-z0-9_.-]+:[a-z0-9_./-]+/g) || [])]
      vm.runInContext(`__harness.probeBlocks(${ctxJson(rel)}, ${ctxJson(ids)}, ${ctxJson(columns)})`, ctx, { timeout: HANDLER_TIMEOUT })
    }
  } catch (e) {
    recordError(rel, 'script load', e)
  }
}

// ---------- 3. 执行事件回调 ----------
const handlerCount = vm.runInContext('__harness.handlerCount()', ctx)
let handlerTimeoutOrThrow = 0
for (let i = 0; i < handlerCount; i++) {
  try {
    vm.runInContext(`__harness.runHandler(${i})`, ctx, { timeout: HANDLER_TIMEOUT })
  } catch (e) {
    handlerTimeoutOrThrow++
    let file = '?'
    try { file = JSON.parse(vm.runInContext('JSON.stringify(__harness.collect().handlers)', ctx))[i]?.file || '?' } catch (e2) { /* ignore */ }
    recordError(file, 'handler abort', e)
  }
}

// ---------- 4. 取回结果并落盘 ----------
const result = JSON.parse(vm.runInContext('JSON.stringify(__harness.collect())', ctx, { timeout: 180000 }))

const meta = {
  format: 1,
  generatedAt: new Date().toISOString(),
  kubejsDir,
  startupGlobals,
  serverScripts: serverFiles.length,
  serverLoaded,
  handlers: handlerCount,
  handlerAborted: handlerTimeoutOrThrow
}
fs.writeFileSync(path.join(outDir, 'effective_recipes.json'), JSON.stringify({ meta, stats: result.stats, recipes: result.recipes }))
fs.writeFileSync(path.join(outDir, 'removed.json'), JSON.stringify({ removed: result.removed, modified: result.modified }, null, 1))
fs.writeFileSync(path.join(outDir, 'tags_final.json'), JSON.stringify(result.tags))
fs.writeFileSync(path.join(outDir, 'harness_result.json'), JSON.stringify({
  meta,
  stats: result.stats,
  washing: result.washing,
  interactions: result.interactions,
  inactive: result.inactive,
  handlers: result.handlers,
  loadedScripts: result.loadedScripts,
  ignoredEvents: result.ignoredEvents,
  tagOps: result.tagOps,
  zeroHitFilters: result.zeroHitFilters,
  logs: result.logs,
  errors: result.errors
}))

console.log('__SUMMARY__ ' + JSON.stringify({ ...meta, stats: result.stats, errors: result.errors.length }))
