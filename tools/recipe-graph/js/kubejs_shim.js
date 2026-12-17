// ============================================================
// KubeJS 7 (2101.7.x) 服务端脚本最小兼容层 —— 在 Node vm 上下文内执行
//
// 由 harness.mjs 在 createContext 之后立即求值。上下文里已注入：
//   __INPUT = { originalRecipes: {id: {type, json, layer, jar?}},
//               tags: { item: {tag: [ids]}, fluid: {tag: [ids]} },
//               mods: { modid: {id, jar} } }
//   __HOST  = { sha1(str), now() }
//
// 语义对齐 KubeJS 2101.7.2（已用 javap 核对 RecipesKubeEvent / KubeRecipe）：
//   · 所有原始配方（jar + kubejs/data）先进入 original 表；
//   · event.remove / forEachRecipe 只作用于 original 表（看不到本次新增的配方）；
//   · event.custom(...).id(x) 新增到 added 表，同 id 覆盖；
//   · 最终生效 = original(未被删) + added（added 后写入，同 id 覆盖）。
// ============================================================
(function () {
  'use strict'

  var INPUT = __INPUT
  var HOST = __HOST

  var originalMap = INPUT.originalRecipes || {}
  for (var oid0 in originalMap) {
    if (Object.prototype.hasOwnProperty.call(originalMap, oid0)) originalMap[oid0].id = oid0
  }

  var state = {
    original: originalMap,
    removed: {},            // id -> {type, layer, filter, file}
    added: {},              // id -> {id, type, json, layer:'script', file, auto_id}
    addedOrder: [],
    modified: {},           // id -> [{op, ...}]
    tags: {
      item: cloneTags(INPUT.tags && INPUT.tags.item),
      fluid: cloneTags(INPUT.tags && INPUT.tags.fluid)
    },
    tagOps: [],
    zeroHit: [],            // remove 过滤器命中 0 条时记录（便于核对）
    logs: [],
    errors: [],
    loadedScripts: [],
    handlers: [],           // {kind:'recipes'|'tags', file, fn, registry?}
    order: null,            // 执行顺序：tags 先于 recipes
    currentFile: null,
    pending: [],
    stats: { addedCalls: 0, addedOverrides: 0, autoIdCount: 0, removeCalls: 0, replaceInputCalls: 0, replaceOutputCalls: 0, forEachCalls: 0 }
  }

  function cloneTags(t) {
    var out = {}
    if (!t) return out
    for (var k in t) if (Object.prototype.hasOwnProperty.call(t, k)) out[k] = t[k].slice()
    return out
  }

  function deepClone(o) {
    if (o === undefined) return undefined
    return JSON.parse(JSON.stringify(o))
  }

  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v) }

  // ---------- console ----------
  function logLine(level) {
    return function () {
      var parts = []
      for (var i = 0; i < arguments.length; i++) {
        var a = arguments[i]
        parts.push(a === undefined ? 'undefined' : (a === null ? 'null' : String(a)))
      }
      state.logs.push({ level: level, file: state.currentFile, text: parts.join(' ') })
    }
  }
  globalThis.console = { info: logLine('info'), log: logLine('info'), warn: logLine('warn'), error: logLine('error'), debug: logLine('debug') }

  // ---------- noop 代理（其它事件对象 / Java 类 / 无关 API）----------
  function noopObj() {
    var fn = function () { return noopObj() }
    return new Proxy(fn, {
      get: function (t, p) {
        if (p === Symbol.toPrimitive) return function () { return '' }
        if (p === 'toString' || p === 'valueOf') return function () { return '' }
        if (p === 'then') return undefined
        if (p === 'isEmpty') return function () { return false }
        return noopObj()
      },
      apply: function () { return noopObj() },
      construct: function () { return noopObj() }
    })
  }

  // ---------- Gson JsonElement 包装（脚本里 r.json.get(...).getAsJsonObject() 等）----------
  function JEl(v) { this.v = v }
  JEl.prototype.isJsonObject = function () { return isObj(this.v) }
  JEl.prototype.isJsonArray = function () { return Array.isArray(this.v) }
  JEl.prototype.isJsonPrimitive = function () { return this.v === null || typeof this.v !== 'object' }
  JEl.prototype.isJsonNull = function () { return this.v === null || this.v === undefined }
  JEl.prototype.get = function (k) {
    if (Array.isArray(this.v)) {
      var i = Number(k)
      return (i >= 0 && i < this.v.length) ? new JEl(this.v[i]) : null
    }
    if (isObj(this.v) && Object.prototype.hasOwnProperty.call(this.v, k)) return new JEl(this.v[k])
    return null
  }
  JEl.prototype.has = function (k) { return isObj(this.v) && Object.prototype.hasOwnProperty.call(this.v, k) }
  JEl.prototype.getAsJsonObject = function () { return new JEl(this.v) }
  JEl.prototype.getAsJsonArray = function () { return new JEl(this.v) }
  JEl.prototype.getAsString = function () { return String(this.v) }
  JEl.prototype.getAsInt = function () { return Math.trunc(Number(this.v)) }
  JEl.prototype.getAsDouble = function () { return Number(this.v) }
  JEl.prototype.getAsNumber = function () { return Number(this.v) }
  JEl.prototype.getAsBoolean = function () { return !!this.v }
  JEl.prototype.size = function () {
    if (Array.isArray(this.v)) return this.v.length
    if (isObj(this.v)) return Object.keys(this.v).length
    return 0
  }
  JEl.prototype.keySet = function () { return isObj(this.v) ? Object.keys(this.v) : [] }
  JEl.prototype.isEmpty = function () { return this.size() === 0 }
  JEl.prototype.entrySet = function () {
    var self = this, out = []
    if (!isObj(this.v)) return out
    Object.keys(this.v).forEach(function (k) {
      out.push({ key: k, value: new JEl(self.v[k]), getKey: function () { return k }, getValue: function () { return new JEl(self.v[k]) } })
    })
    return out
  }
  // JsonElement values copied from recipe.json into custom recipes serialize as native JSON.
  JEl.prototype.toJSON = function () { return this.v }
  JEl.prototype.toString = function () { return JSON.stringify(this.v === undefined ? null : this.v) }

  // ---------- Item / Ingredient ----------
  function makeStack(id, count) {
    var c = (count === undefined || count === null) ? 1 : Number(count)
    return {
      __kjsItem: true, id: String(id), count: c,
      getId: function () { return this.id },
      getCount: function () { return this.count },
      isEmpty: function () { return !this.id || this.id === 'minecraft:air' },
      getItem: function () { return this.id },
      withCount: function (n) { return makeStack(this.id, n) },
      copy: function () { return makeStack(this.id, this.count) },
      toString: function () { return this.count + 'x ' + this.id }
    }
  }

  globalThis.Item = {
    of: function (id, count) {
      if (id && id.__kjsItem) return makeStack(id.id, count === undefined ? id.count : count)
      if (isObj(id) && (id.id || id.item)) return makeStack(id.id || id.item, count === undefined ? (id.count || 1) : count)
      return makeStack(id, count)
    },
    getEmpty: function () { return makeStack('minecraft:air', 0) }
  }

  function firstOfTag(tag) {
    var arr = (state.tags.item && state.tags.item[tag]) || []
    if (arr.length) return arr[0]
    return null
  }

  globalThis.Ingredient = {
    of: function (x) {
      var raw = x
      var obj = {
        __kjsIng: true, raw: raw,
        getFirst: function () {
          var s = typeof raw === 'string' ? raw : (isObj(raw) ? (raw.tag ? '#' + raw.tag : (raw.item || raw.id || null)) : null)
          if (s && s.charAt(0) === '#') {
            var f = firstOfTag(s.slice(1))
            return f ? makeStack(f, 1) : makeStack('minecraft:air', 1)
          }
          return s ? makeStack(s, 1) : makeStack('minecraft:air', 1)
        },
        isEmpty: function () { return this.getFirst().isEmpty() },
        getStacks: function () {
          var s = typeof raw === 'string' ? raw : null
          if (s && s.charAt(0) === '#') {
            var arr = (state.tags.item && state.tags.item[s.slice(1)]) || []
            return arr.map(function (id) { return makeStack(id, 1) })
          }
          return [this.getFirst()]
        }
      }
      return obj
    }
  }

  // ---------- Platform ----------
  var modsObj = {}
  ;(function () {
    var m = INPUT.mods || {}
    for (var id in m) if (Object.prototype.hasOwnProperty.call(m, id)) modsObj[id] = { id: id, version: m[id].version || '', name: id, jar: m[id].jar || '' }
  })()
  globalThis.Platform = {
    mods: modsObj,
    isLoaded: function (id) { return !!modsObj[id] },
    getMod: function (id) { return modsObj[id] || null },
    getAllMods: function () { return Object.keys(modsObj) }
  }

  // ---------- 其它全局 ----------
  globalThis.global = {}
  globalThis.Java = { loadClass: function () { return noopObj() }, type: function () { return noopObj() } }
  globalThis.JsonIO = { write: function () { }, read: function () { return null } }
  globalThis.NBT = noopObj()
  globalThis.Utils = noopObj()
  globalThis.Text = { of: function (s) { return String(s) } }
  globalThis.Component = { literal: function (s) { return String(s) } }
  globalThis.Color = noopObj()
  globalThis.Fluid = { of: function (id) { return { id: String(id) } } }
  globalThis.Block = noopObj()

  function noopEventGroup() {
    return new Proxy({}, { get: function () { return function () { } } })
  }
  globalThis.RecipeViewerEvents = noopEventGroup()
  globalThis.StartupEvents = noopEventGroup()
  globalThis.ClientEvents = noopEventGroup()
  globalThis.PlayerEvents = noopEventGroup()
  const clicks = [], washing = [], exits = [], handlers = []
  const interactions = { registrations: [], exits, tools: {}, columns: {} }
  const eventExit = {}

  globalThis.BlockEvents = new Proxy(noopEventGroup(), {
    get(target, key) {
      return (...args) => {
        const fn = args.pop(), file = state.currentFile
        const row = { file, event: key, block: args[0], status: '未模拟' }
        interactions.registrations.push(row)
        if (typeof fn !== 'function') return
        if (key === 'rightClicked' && !args.length && String(fn).includes('minecraft:water_cauldron'))
          clicks.push({ file, fn, row })
        if ((key === 'drops' && typeof row.block === 'string') || (key === 'broken' && !args.length))
          handlers.push({ file, fn, row })
      }
    }
  })

  // Only infer the observed one-item, one-level water cauldron transition.
  function probeWash(fn, id, level) {
    const item = makeStack(id, 1), given = []
    item.shrink = n => { item.count -= n }
    let cancelled = false, drained = false
    const block = {
      id: 'minecraft:water_cauldron', properties: { level: String(level) },
      set(name, props) {
        drained = level === 1 ? name === 'minecraft:cauldron'
          : name === block.id && Number(props.level) === level - 1
      }
    }
    try {
      fn({ hand: 'MAIN_HAND', block, item, cancel() { cancelled = true; throw eventExit },
           player: { give(stack) { given.push(stack) } } })
    } catch (e) {
      if (e !== eventExit) throw e
      if (item.count === 1 && !drained && !given.length) return eventExit
    }
    if (cancelled && drained && item.count === 0 && given.length === 1 && given[0].count === 1)
      return given[0].id
  }

  function breakColumn(fn, states, random) {
    const drops = {}, blocks = states.slice()
    const pos = y => ({ y, getY: () => y, offset: (_, dy) => pos(y + dy), toShortString: () => String(y) })
    const popItem = item => { drops[item.id] = (drops[item.id] || 0) + item.count }
    const level = {
      getBlockState(p) {
        const entry = blocks[p.y] || { Name: 'minecraft:air' }
        const block = {
          builtInRegistryHolder: () => ({ key: () => ({ location: () => entry.Name }) }),
          getStateDefinition: () => ({ getProperty: name => name })
        }
        return { getBlock: () => block, getValue: name => entry.Properties?.[name] }
      },
      removeBlock(p) { blocks[p.y] = null },
      getBlock() { return { popItem } }
    }
    const original = Math.random
    try {
      Math.random = () => random
      fn({ level, block: { id: states[0].Name, pos: pos(0), popItem } })
    } finally { Math.random = original }
    return drops
  }

  globalThis.ItemEvents = noopEventGroup()
  globalThis.EntityEvents = noopEventGroup()
  const waterTicks = []
  globalThis.LevelEvents = new Proxy(noopEventGroup(), {
    get(target, key) {
      if (key !== 'tick') return target[key]
      return fn => {
        if (typeof fn === 'function' && String(fn).includes('isInWater'))
          waterTicks.push({ file: state.currentFile, fn })
      }
    }
  })
  function probeWater(fn, ids, file) {
    const samples = ids.map(id => [true, true, false].map((wet, i) => ({
      stack: makeStack(id, i === 0 ? 1 : 7), isInWater: () => wet,
      getItem() { return this.stack }, setItem(s) { this.stack = s },
      getX: () => 0, getY: () => 64, getZ: () => 0
    })))
    const all = samples.flat()
    const level = { isClientSide: () => false, entities: { iterator() {
      let i = 0
      return { hasNext: () => i < all.length, next: () => all[i++] }
    } } }
    for (let i = 0; i < 20; i++) fn({ level })
    samples.forEach(([one, many, dry], i) => {
      const input = ids[i], output = one.stack.id
      if (output && output !== input && output !== 'minecraft:air' && one.stack.count === 1 &&
          many.stack.id === output && many.stack.count === 7 && dry.stack.id === input && dry.stack.count === 7)
        washing.push({ file, input, output, method: 'water' })
    })
  }
  globalThis.NetworkEvents = noopEventGroup()
  globalThis.MMCREvents = noopEventGroup()
  globalThis.HtrEvents = noopEventGroup()
  globalThis.WorldgenEvents = noopEventGroup()
  globalThis.ImplosionEvents = noopEventGroup()

  // ---------- 资源 id 提取（供 remove / replaceInput 过滤器匹配）----------
  function keyClass(k) {
    var s = String(k).toLowerCase().replace(/[^a-z]/g, '')
    if (!s) return null
    if (s === 'type' || s === 'category' || s === 'group') return null
    if (s.indexOf('chance') >= 0 || s.indexOf('energy') >= 0 || s.indexOf('duration') >= 0 || s.indexOf('time') >= 0 ||
      s.indexOf('tick') >= 0 || s.indexOf('experience') >= 0 || s.indexOf('priority') >= 0 || s.indexOf('temperature') >= 0 ||
      s.indexOf('parallel') >= 0 || s.indexOf('pool') >= 0 || s.indexOf('per') === 0) return null
    if (s.indexOf('output') >= 0 || s.indexOf('result') >= 0) return 'out'
    if (s.indexOf('input') >= 0 || s.indexOf('ingredient') >= 0) return 'in'
    if (s === 'key' || s === 'mold' || s === 'catalyst' || s === 'base' || s === 'addition' || s === 'template' || s === 'additive' || s === 'additives' || s === 'tool') return 'in'
    if (s === 'stripped' || s === 'secondaries' || s === 'secondary' || s === 'slag' || s === 'creosote') return 'out'
    return null
  }

  var RES_STRING_KEYS = { item: 1, id: 1, tag: 1, fluid: 1, fluid_tag: 1, chemical: 1, gas: 1, infuse_type: 1, slurry: 1, pigment: 1, items: 1 }
  var TAG_KEYS = { tag: 1, fluid_tag: 1 }

  function collectIds(node, ctx, inSet, outSet) {
    if (node === null || node === undefined) return
    if (typeof node === 'string') {
      if (!ctx) return
      var target = ctx === 'out' ? outSet : inSet
      target.add(node)
      return
    }
    if (typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) collectIds(node[i], ctx, inSet, outSet)
      return
    }
    for (var k in node) {
      if (!Object.prototype.hasOwnProperty.call(node, k)) continue
      var v = node[k]
      var kc = keyClass(k)
      if (kc) { collectIds(v, kc, inSet, outSet); continue }
      if (v !== null && typeof v === 'object') { collectIds(v, ctx, inSet, outSet); continue }
      if (typeof v === 'string' && ctx && RES_STRING_KEYS[k] === 1) {
        var id = TAG_KEYS[k] === 1 ? '#' + v : v
        ;(ctx === 'out' ? outSet : inSet).add(id)
      }
    }
  }

  function resIds(json) {
    var inS = new Set(), outS = new Set()
    collectIds(json, null, inS, outS)
    return { in: inS, out: outS }
  }

  // 每个原始配方只算一次资源 id（replaceInput 改写后置空重算）
  function getRes(rec) {
    if (!rec.__res) {
      var json = rec.json || {}
      rec.__res = resIds(json)
      // These serializers expose a resolved primary stack to output filters.
      // Keep tags in the source JSON and never expand all candidates as outputs.
      var result = null
      if (rec.type === 'immersiveengineering:arc_furnace') result = json.results?.[0]
      if (rec.type === 'immersiveengineering:crusher' || rec.type === 'modernfoundry:casting_table') result = json.result
      var tag = result?.basePredicate?.tag || result?.tag
      var item = tag && (rec.type === 'modernfoundry:casting_table' ? singletonItem(tag) : firstOfTag(tag))
      if (item) rec.__res.out.add(item)
      if (rec.type === 'immersiveengineering:powerpack') rec.__res.out.add('immersiveengineering:powerpack')
    }
    return rec.__res
  }

  function testStr(actual, v) {
    if (v === null || v === undefined) return true
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) if (testStr(actual, v[i])) return true; return false }
    if (v instanceof RegExp) { v.lastIndex = 0; return v.test(String(actual)) }
    var s = String(v)
    if (s.length > 1 && s.charAt(s.length - 1) === '*') return String(actual).indexOf(s.slice(0, -1)) === 0
    return String(actual) === s
  }

  function testAgainst(set, v) {
    if (v === null || v === undefined) return true
    if (Array.isArray(v)) { for (var i = 0; i < v.length; i++) if (testAgainst(set, v[i])) return true; return false }
    if (v instanceof RegExp) {
      v.lastIndex = 0
      var found = false
      set.forEach(function (x) { if (!found && v.test(String(x))) found = true })
      return found
    }
    var s = String(v)
    if (set.has(s)) return true
    if (s.charAt(0) !== '#') { if (set.has('#' + s)) return true }
    else { if (set.has(s.slice(1))) return true }
    return false
  }

  function matchFilter(rec, filter, allowSingleton) {
    if (filter === null || filter === undefined) return true
    if (Array.isArray(filter)) {
      for (var ai = 0; ai < filter.length; ai++) if (matchFilter(rec, filter[ai])) return true
      return false
    }
    if (typeof filter === 'string') return testStr(rec.id, filter)
    if (filter instanceof RegExp) { filter.lastIndex = 0; return filter.test(rec.id) }
    if (typeof filter !== 'object') return false
    var json = rec.json || {}
    var cache = null
    function res() { if (!cache) cache = getRes(rec); return cache }
    for (var k in filter) {
      if (!Object.prototype.hasOwnProperty.call(filter, k)) continue
      var v = filter[k]
      if (v === null || v === undefined) continue
      if (k === 'id') { if (!testStr(rec.id, v)) return false }
      else if (k === 'type') { if (!testStr(rec.type, v)) return false }
      else if (k === 'mod') { if (!testStr(String(rec.id).split(':')[0], v)) return false }
      else if (k === 'group') { if (!testStr(json.group || '', v)) return false }
      else if (k === 'output') {
        // This custom serializer exposes no output to KubeJS's recipe filter.
        // Explicit ID/type removal still works and normalization reads the original JSON.
        if (rec.type === 'mekanismelements:infinity_ore_reprocessing' || !testAgainst(res().out, v)) return false
      }
      else if (k === 'input') {
        if (!testAgainst(res().in, v) && !(allowSingleton && typeof v === 'string' && v[0] !== '#' &&
          Array.from(res().in).some(id => id[0] === '#' && singletonItem(id.slice(1)) === v))) return false
      }
      else if (k === 'or') { if (!matchFilter(rec, v)) return false }
      else if (k === 'not') { if (matchFilter(rec, v)) return false }
      // 其它未知 key 忽略
    }
    return true
  }

  function describeValue(v) {
    if (v instanceof RegExp) return '/' + v.source + '/' + (v.flags || '')
    if (Array.isArray(v)) return v.map(describeValue)
    if (v === null || v === undefined) return v
    if (typeof v === 'object') return String(v)
    return v
  }
  function describeFilter(filter) {
    if (filter instanceof RegExp) return '/' + filter.source + '/'
    if (typeof filter !== 'object' || filter === null) return filter
    if (Array.isArray(filter)) return filter.map(describeFilter)
    var out = {}
    for (var k in filter) if (Object.prototype.hasOwnProperty.call(filter, k)) out[k] = describeValue(filter[k])
    return out
  }

  // ---------- 配方 JSON 规范化（KubeJS builder 产物 → 1.21.1 原版 JSON 形状）----------
  function sanitize(v) {
    if (v === null || v === undefined) return v
    if (Array.isArray(v)) return v.map(sanitize)
    if (typeof v === 'object') {
      if (v.__kjsItem) {
        var o = { item: v.id }
        if (v.count !== undefined && v.count !== null && Number(v.count) !== 1) o.count = Number(v.count)
        return o
      }
      if (v.__kjsIng) return sanitize(v.raw)
      var out = {}
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) out[k] = sanitize(v[k])
      return out
    }
    return v
  }

  function resultJson(r) {
    if (typeof r === 'string') {
      var stack = /^([1-9]\d*)x\s+([a-z0-9_.-]+:[a-z0-9_./-]+)$/.exec(r.trim())
      return stack ? { id: stack[2], count: Number(stack[1]) } : { id: r, count: 1 }
    }
    if (r && r.__kjsItem) return { id: r.id, count: (r.count === undefined || r.count === null) ? 1 : Number(r.count) }
    if (isObj(r)) {
      var id = r.id || r.item
      if (id) return { id: String(id), count: r.count === undefined ? 1 : Number(r.count) }
    }
    return r
  }

  function normIngredient(v) {
    if (v === null || v === undefined) return v
    if (typeof v === 'string') return v.charAt(0) === '#' ? { tag: v.slice(1) } : { item: v }
    if (Array.isArray(v)) return v.map(normIngredient)
    if (typeof v === 'object') {
      if (v.__kjsItem) return { item: v.id }
      if (v.__kjsIng) return normIngredient(v.raw)
      if (v.item !== undefined || v.tag !== undefined) return v
      if (v.id !== undefined && v.fluid === undefined && v.type === undefined) return { item: v.id }
    }
    return v
  }

  function normKeyMap(key) {
    var out = {}
    if (!key || typeof key !== 'object') return out
    for (var ch in key) if (Object.prototype.hasOwnProperty.call(key, ch)) out[ch] = normIngredient(key[ch])
    return out
  }

  // ---------- 新增配方 ----------
  function registerAdded(b) {
    if (b.__registered) return
    b.__registered = true
    var json = sanitize(b.__json)
    var type = (json && typeof json.type === 'string') ? json.type : 'unknown'
    var id = b.__id
    var auto = false
    if (!id) {
      id = 'kubejs:custom/auto_' + HOST.sha1(JSON.stringify(json)).slice(0, 12)
      auto = true
      state.stats.autoIdCount++
    }
    if (state.added[id]) state.stats.addedOverrides++
    state.added[id] = { id: id, type: type, json: json, layer: 'script', file: state.currentFile, auto_id: auto }
    b.__record = state.added[id]
    if (b.__actions.length) b.__record.craftActions = b.__actions
    state.addedOrder.push(id)
    state.stats.addedCalls++
    if (type === 'unknown') state.errors.push({ file: state.currentFile, phase: 'add', error: 'recipe without type: ' + id })
  }

  // Keep unmodelled script behavior outside the codec JSON and automatic ID hash.
  function craftAction(name) {
    return function () {
      this.__actions.push(name)
      if (this.__record) this.__record.craftActions = this.__actions
      return this
    }
  }

  function makeBuilder(json, explicitId) {
    var b = {
      __json: json, __id: explicitId || null, __registered: false, __actions: [],
      id: function (id) { this.__id = String(id); if (!this.__registered) registerAdded(this); return this },
      group: function () { return this },
      merge: function (obj) { if (obj && typeof obj === 'object') for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) this.__json[k] = obj[k]; return this },
      stage: craftAction('stage'),
      xp: function (x) { this.__json.experience = x; return this },
      cookingTime: function (t) { this.__json.cookingTime = t; return this },
      damageIngredient: craftAction('damageIngredient'),
      keepIngredient: craftAction('keepIngredient'),
      consumeIngredient: craftAction('consumeIngredient'),
      replaceIngredient: craftAction('replaceIngredient'),
      customIngredientAction: craftAction('customIngredientAction'),
      modifyResult: craftAction('modifyResult'),
      toString: function () { return '[RecipeBuilder ' + (this.__id || 'auto') + ']' }
    }
    state.pending.push(b)
    return b
  }

  function flushPending() {
    if (!state.pending.length) return
    var list = state.pending
    state.pending = []
    for (var i = 0; i < list.length; i++) if (!list[i].__registered) registerAdded(list[i])
  }

  // ---------- replaceInput / replaceOutput ----------
  function singletonItem(tag) {
    var values = state.tags.item[tag]
    return values?.length === 1 ? values[0] : undefined
  }

  function isIngMatch(node, from) {
    if (node === null || node === undefined) return false
    if (typeof node === 'string') {
      if (from.item && node === from.item) return true
      if (from.tag && node === '#' + from.tag) return true
      return false
    }
    if (Array.isArray(node)) return false
    if (typeof node !== 'object') return false
    if (from.item) {
      if (node.tag && singletonItem(node.tag) === from.item) return true
      if (node.item === from.item) return true
      if (node.id === from.item) return true
    }
    if (from.tag) {
      if (node.tag === from.tag) return true
    }
    return false
  }

  function replaceInJson(node, from, to, ctx) {
    if (node === null || node === undefined) return { node: node, hit: false }
    if (Array.isArray(node)) {
      var hitA = false, outA = []
      for (var i = 0; i < node.length; i++) {
        var r = replaceInJson(node[i], from, to, ctx)
        if (r.hit) hitA = true
        outA.push(r.node)
      }
      return { node: outA, hit: hitA }
    }
    if (typeof node !== 'object') {
      if (ctx && isIngMatch(node, from)) return { node: deepClone(to), hit: true }
      return { node: node, hit: false }
    }
    if (ctx && isIngMatch(node, from)) return { node: deepClone(to), hit: true }
    var hit = false, out = {}
    for (var k in node) {
      if (!Object.prototype.hasOwnProperty.call(node, k)) continue
      var kc = keyClass(k)
      var childCtx = kc ? (kc === 'in') : ctx
      var rr = replaceInJson(node[k], from, to, childCtx)
      if (rr.hit) hit = true
      out[k] = rr.node
    }
    return { node: out, hit: hit }
  }

  // ---------- 配方事件对象 ----------
  function makeRecipeEvent() {
    return {
      remove: function (filter) {
        state.stats.removeCalls++
        var n = 0
        var desc = describeFilter(filter)
        for (var id in state.original) {
          if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
          if (state.removed[id]) continue
          var rec = state.original[id]
          if (!matchFilter(rec, filter)) continue
          state.removed[id] = { type: rec.type, layer: rec.layer, filter: desc, file: state.currentFile }
          n++
        }
        if (n === 0) state.zeroHit.push({ file: state.currentFile, filter: desc })
        return n
      },
      custom: function (json) {
        return makeBuilder(sanitize(deepClone(json)), null)
      },
      shaped: function (result, pattern, key, opts) {
        var json = { type: 'minecraft:crafting_shaped', pattern: Array.isArray(pattern) ? pattern.slice() : pattern, key: normKeyMap(key), result: resultJson(result) }
        return makeBuilder(json, null)
      },
      shapeless: function (result, ingredients, opts) {
        var ings = Array.isArray(ingredients) ? ingredients.map(normIngredient) : [normIngredient(ingredients)]
        return makeBuilder({ type: 'minecraft:crafting_shapeless', ingredients: ings, result: resultJson(result) }, null)
      },
      smelting: function (result, ingredient) {
        return makeBuilder({ type: 'minecraft:smelting', ingredient: normIngredient(ingredient), result: resultJson(result), experience: 0, cookingTime: 200 }, null)
      },
      blasting: function (result, ingredient) {
        return makeBuilder({ type: 'minecraft:blasting', ingredient: normIngredient(ingredient), result: resultJson(result), experience: 0, cookingTime: 100 }, null)
      },
      smoking: function (result, ingredient) {
        return makeBuilder({ type: 'minecraft:smoking', ingredient: normIngredient(ingredient), result: resultJson(result), experience: 0, cookingTime: 100 }, null)
      },
      campfireCooking: function (result, ingredient) {
        return makeBuilder({ type: 'minecraft:campfire_cooking', ingredient: normIngredient(ingredient), result: resultJson(result), experience: 0, cookingTime: 600 }, null)
      },
      stonecutting: function (result, ingredient) {
        return makeBuilder({ type: 'minecraft:stonecutting', ingredient: normIngredient(ingredient), result: resultJson(result) }, null)
      },
      smithing: function (result, base, addition, template) {
        var json = { type: 'minecraft:smithing_transform', base: normIngredient(base), addition: normIngredient(addition), result: resultJson(result) }
        if (template !== undefined) json.template = normIngredient(template)
        return makeBuilder(json, null)
      },
      replaceInput: function (filter, from, to) {
        state.stats.replaceInputCalls++
        return replaceAll(filter, from, to, 'replaceInput')
      },
      replaceOutput: function (filter, from, to) {
        state.stats.replaceOutputCalls++
        return replaceAll(filter, from, to, 'replaceOutput')
      },
      forEachRecipe: function (filter, cb) {
        state.stats.forEachCalls++
        var list = []
        for (var id in state.original) {
          if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
          if (state.removed[id]) continue
          var rec = state.original[id]
          if (matchFilter(rec, filter)) list.push(rec)
        }
        // Metal press mirrors use the callback index as their recipe suffix.
        if (filter?.type === 'immersiveengineering:metal_press') {
          list.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
        }
        for (var i = 0; i < list.length; i++) {
          try { cb(makeRecipeView(list[i])) } catch (e) {
            state.errors.push({ file: state.currentFile, phase: 'forEachRecipe callback', error: String(e && e.stack || e) })
          }
        }
      },
      findRecipes: function (filter) {
        var out = []
        for (var id in state.original) {
          if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
          if (state.removed[id]) continue
          if (matchFilter(state.original[id], filter)) out.push(makeRecipeView(state.original[id]))
        }
        return out
      },
      countRecipes: function (filter) {
        var n = 0
        for (var id in state.original) {
          if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
          if (state.removed[id]) continue
          if (matchFilter(state.original[id], filter)) n++
        }
        return n
      },
      containsRecipe: function (filter) {
        for (var id in state.original) {
          if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
          if (state.removed[id]) continue
          if (matchFilter(state.original[id], filter)) return true
        }
        return false
      },
      findRecipeIds: function (filter) {
        var out = []
        for (var id in state.original) {
          if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
          if (state.removed[id]) continue
          if (matchFilter(state.original[id], filter)) out.push(id)
        }
        return out
      },
      // 其它事件类型的 API（脚本误用或忽略时保持不炸）
      getAPI: function () { return noopObj() },
      createStructure: function () { },
      register: function () { },
      cancel: function () { },
      getTool: function () { return null },
      getItems: function () { return [] },
      getItemEntities: function () { return [] },
      getElementIds: function () { return [] }
    }
  }

  function makeRecipeView(rec) {
    return {
      id: rec.id,
      getId: function () { return rec.id },
      getType: function () { return rec.type },
      json: new JEl(rec.json),
      type: rec.type,
      remove: function () {
        if (!state.removed[rec.id]) state.removed[rec.id] = { type: rec.type, layer: rec.layer, filter: 'KubeRecipe.remove()', file: state.currentFile }
      },
      toString: function () { return rec.id }
    }
  }

  function replaceAll(filter, from, to, opName) {
    var fromNorm = normIngredient(from)
    var toNorm = normIngredient(to)
    var count = 0
    for (var id in state.original) {
      if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
      if (state.removed[id]) continue
      var rec = state.original[id]
      // These serializers have no KubeJS input replacement schema in this pack.
      if (opName === 'replaceInput' && ['ltxi:fabricating', 'immersiveengineering:blueprint',
          'immersiveengineering:no_container_item', 'mekanism:mek_data'].includes(rec.type)) continue
      if (!matchFilter(rec, filter, opName === 'replaceInput')) continue
      var res = replaceInJson(rec.json, fromNorm, toNorm, null)
      if (res.hit) {
        rec.json = res.node
        delete rec.__res
        count++
        if (!state.modified[id]) state.modified[id] = []
        state.modified[id].push({ op: opName, from: fromNorm, to: toNorm, file: state.currentFile })
      }
    }
    return count
  }

  // ---------- 标签事件 ----------
  function normRegistry(r) {
    var s = String(r).toLowerCase()
    if (s === 'items') return 'item'
    if (s === 'blocks') return 'block'
    if (s === 'fluids') return 'fluid'
    return s
  }

  function normTagName(tag) {
    var s = String(tag)
    if (s.charAt(0) === '#') s = s.slice(1)
    return s
  }

  function normTagValues(values) {
    var list = Array.isArray(values) ? values : [values]
    var out = []
    for (var i = 0; i < list.length; i++) {
      var v = list[i]
      if (v === null || v === undefined) continue
      if (typeof v === 'string') out.push(v)
      else if (v.__kjsItem) out.push(String(v.id))
      else if (isObj(v) && (v.id || v.item)) out.push(String(v.id || v.item))
    }
    return out
  }

  var absentItems = new Set(INPUT.absentItems || [])

  function makeTagsEvent(registry, file) {
    function apply(op, tag, values) {
      var t = normTagName(tag)
      var vals = normTagValues(values)
      var skipped = []
      if (registry === 'item' && op === 'add') {
        skipped = vals.filter(x => absentItems.has(x))
        vals = vals.filter(x => !absentItems.has(x))
      }
      state.tagOps.push({ registry: registry, op: op, tag: t, values: vals, file: file, skipped: skipped })
      if (registry !== 'item' && registry !== 'fluid') return
      var table = state.tags[registry]
      if (!table) table = state.tags[registry] = {}
      if (op === 'add') {
        var cur = table[t] ? table[t].slice() : []
        for (var i = 0; i < vals.length; i++) if (cur.indexOf(vals[i]) < 0) cur.push(vals[i])
        table[t] = cur
      } else if (op === 'remove') {
        var cur2 = table[t] ? table[t].slice() : []
        table[t] = cur2.filter(function (x) { return vals.indexOf(x) < 0 })
      }
    }
    return {
      add: function (tag, values) { apply('add', tag, values) },
      remove: function (tag, values) { apply('remove', tag, values) },
      get: function (tag) {
        if (registry !== 'item' && registry !== 'fluid') return []
        return ((state.tags[registry] || {})[normTagName(tag)] || []).slice()
      }
    }
  }

  // ---------- ServerEvents ----------
  var ignoredEvents = {}
  globalThis.ServerEvents = new Proxy({}, {
    get: function (t, prop) {
      if (typeof prop !== 'string') return undefined
      if (prop === 'recipes') {
        return function (cb) { if (typeof cb === 'function') state.handlers.push({ kind: 'recipes', file: state.currentFile, fn: cb }) }
      }
      if (prop === 'tags') {
        return function (a, b) {
          if (typeof a === 'function') state.handlers.push({ kind: 'tags', registry: 'item', file: state.currentFile, fn: a })
          else if (typeof b === 'function') state.handlers.push({ kind: 'tags', registry: normRegistry(a), file: state.currentFile, fn: b })
        }
      }
      return function () { ignoredEvents[prop] = (ignoredEvents[prop] || 0) + 1 }
    }
  })

  function buildOrder() {
    if (state.order) return state.order
    var tagsFirst = [], rest = []
    for (var i = 0; i < state.handlers.length; i++) {
      if (state.handlers[i].kind === 'tags') tagsFirst.push(i)
      else rest.push(i)
    }
    state.order = tagsFirst.concat(rest)
    return state.order
  }

  // 标签事件可能补齐矿辞。必须在首个配方回调前过滤，否则脚本会复制未加载的配方。
  var inactive = null
  // Unknown conditions must not suppress recipes, including inside NOT / OR.
  function conditionMet(c) {
    if (!c || typeof c.type !== 'string') return null
    if (c.type === 'neoforge:not') {
      var inner = conditionMet(c.value)
      return inner === null ? null : !inner
    }
    if (c.type === 'neoforge:or' || c.type === 'neoforge:and') {
      if (!Array.isArray(c.values) || !c.values.length) return null
      var any = c.type === 'neoforge:or'
      var values = c.values.map(conditionMet)
      return values.includes(any) ? any : values.includes(null) ? null : !any
    }
    if (c.type === 'neoforge:mod_loaded' && typeof c.modid === 'string') {
      return ['minecraft', 'neoforge', 'c'].includes(c.modid) || !!modsObj[c.modid]
    }
    // Verified enabled defaults for the shipped Supplementaries version.
    if (c.type === 'supplementaries:flag' && ['flax', 'lumisene', 'rich_soil_planter'].includes(c.flag)
        && INPUT.mods?.supplementaries?.jar?.endsWith('supplementaries-1.21.1-4.1.4-neoforge.jar')) return true
    var empty = c.type === 'neoforge:tag_empty'
    var combo = c.type === 'hilt:tag_combination_filled'
    if (!empty && !combo && c.type !== 'hilt:tag_filled') return null
    var registry = c.registry ?? 'minecraft:item'
    if (!['minecraft:item', 'minecraft:fluid'].includes(registry)) return null
    var table = state.tags[registry.slice(10)]
    var names = combo ? [].concat(c.match) : [c.tag]
    var ignore = combo && c.ignore != null ? [].concat(c.ignore) : []
    if (!names.length || !names.concat(ignore).every(n => typeof n === 'string' && n)) return null
    var filled = (table[names[0]] || []).some(value =>
      names.every(n => table[n]?.includes(value)) && !ignore.some(n => table[n]?.includes(value)))
    return empty ? !filled : filled
  }

  // Datapacks reference other tags. Re-expand after scripts, before filtering recipes.
  function refreshTagReferences(registry) {
    var raw = INPUT.rawTags?.[registry]
    if (!raw) return
    var table = state.tags[registry]
    var edits = new Map(), done = new Set(), active = new Set()
    for (var op of state.tagOps) {
      if (op.registry !== registry) continue
      if (!edits.has(op.tag)) edits.set(op.tag, [])
      edits.get(op.tag).push(op)
    }
    function resolve(name) {
      if (done.has(name)) return table[name]
      if (active.has(name)) return []
      if (!raw[name] && !edits.has(name)) return []
      active.add(name)
      var values = new Set()
      function apply(entry, add) {
        var members = entry.startsWith('#') ? resolve(entry.slice(1)) : [entry]
        for (var member of members) {
          if (add) values.add(member)
          else values.delete(member)
        }
      }
      for (var entry of raw[name] || []) {
        if (typeof entry === 'string') apply(entry, true)
        else if (entry.replace) values.clear()
        else apply(entry.remove, false)
      }
      for (var op of edits.get(name) || []) {
        for (var entry of op.values) apply(entry, op.op === 'add')
      }
      var old = table[name]
      if (!old || values.size !== old.length || !old.every(x => values.has(x))) table[name] = Array.from(values)
      active.delete(name)
      done.add(name)
      return table[name]
    }
    for (var key of Object.keys(raw)) resolve(key)
    for (var key of edits.keys()) resolve(key)
  }

  function applyTagConditions() {
    if (inactive) return
    refreshTagReferences('item')
    refreshTagReferences('fluid')
    inactive = {}
    for (var id of Object.keys(state.original)) {
      var conditions = state.original[id].json?.['neoforge:conditions']
      if (!Array.isArray(conditions)) continue
      for (var c of conditions) {
        if (conditionMet(c) === false) {
          inactive[id] = ['condition failed: ' + JSON.stringify(c)]
          delete state.original[id]
          break
        }
      }
    }
  }

  // ---------- 宿主接口 ----------
  globalThis.__harness = {
    setFile: function (f) { state.currentFile = f },
    noteLoaded: function (rel, kind) { state.loadedScripts.push({ file: rel, kind: kind }) },
    recordError: function (file, phase, error) { state.errors.push({ file: file, phase: phase, error: error }); flushPending() },
    probeBlocks(file, ids, columns) {
      for (const tick of waterTicks.filter(t => t.file === file)) probeWater(tick.fn, ids, file)
      for (const click of clicks.filter(c => c.file === file)) {
        click.row.status = '水锅三档水位'
        const stopped = []
        for (const input of ids) {
          const output = probeWash(click.fn, input, 1)
          if (output === eventExit) stopped.push(input)
          else if (output && [2, 3].every(level => probeWash(click.fn, input, level) === output))
            washing.push({ file, input, output })
        }
        if (stopped.length) exits.push({ file, inputs: stopped })
      }
      for (const { fn, row } of handlers.filter(h => h.file === file)) {
        if (row.event === 'drops') {
          const keeps = id => {
            const drops = { clear() { this.cleared = true } }
            fn({ getTool: () => makeStack(id), getItemEntities: () => drops, getItems: () => drops })
            return !drops.cleared
          }
          if (!keeps('minecraft:air')) {
            interactions.tools[row.block] = ids.filter(keeps)
            row.status = '保留掉落的工具候选'
          }
        } else {
          for (const [name, states] of Object.entries(columns)) {
            const low = breakColumn(fn, states, 0), high = breakColumn(fn, states, 0.999999)
            if (Object.keys(high).length) {
              interactions.columns[name] = { file, low, high, states }
              row.status = '自然植株分段破坏'
            }
          }
        }
      }
    },
    handlerCount: function () { return state.handlers.length },
    runHandler: function (i) {
      var order = buildOrder()
      var idx = order[i]
      var h = state.handlers[idx]
      if (!h) return
      state.currentFile = h.file
      try {
        if (h.kind === 'recipes') { applyTagConditions(); h.fn(makeRecipeEvent()) }
        else if (h.kind === 'tags') h.fn(makeTagsEvent(h.registry, h.file))
      } catch (e) {
        state.errors.push({ file: h.file, phase: h.kind + ' handler', error: String(e && e.stack || e) })
      }
      flushPending()
    },
    collect: function () {
      applyTagConditions()
      flushPending()
      var recipes = {}
      for (var id in state.original) {
        if (!Object.prototype.hasOwnProperty.call(state.original, id)) continue
        if (state.removed[id]) continue
        var r = state.original[id]
        recipes[id] = { type: r.type, json: r.json, layer: r.layer, jar: r.jar, derivedFrom: r.derivedFrom }
      }
      var overridden = 0
      for (var i = 0; i < state.addedOrder.length; i++) {
        var aid = state.addedOrder[i]
        var a = state.added[aid]
        if (!a) continue
        if (recipes[aid]) overridden++
        recipes[aid] = { type: a.type, json: a.json, layer: 'script', file: a.file, auto_id: a.auto_id }
        if (a.craftActions) recipes[aid].craftActions = a.craftActions
      }
      return {
        washing, interactions,
        stats: {
          originalCount: Object.keys(state.original).length + Object.keys(inactive).length,
          inactiveCount: Object.keys(inactive).length,
          removedCount: Object.keys(state.removed).length,
          effectiveCount: Object.keys(recipes).length,
          addedCalls: state.stats.addedCalls,
          addedOverrides: state.stats.addedOverrides,
          autoIdCount: state.stats.autoIdCount,
          overriddenByScript: overridden,
          modifiedCount: Object.keys(state.modified).length,
          removeCalls: state.stats.removeCalls,
          replaceInputCalls: state.stats.replaceInputCalls,
          replaceOutputCalls: state.stats.replaceOutputCalls,
          forEachCalls: state.stats.forEachCalls,
          tagOps: state.tagOps.length,
          logs: state.logs.length,
          errors: state.errors.length
        },
        recipes: recipes,
        inactive: inactive,
        removed: state.removed,
        modified: state.modified,
        tagOps: state.tagOps,
        zeroHitFilters: state.zeroHit,
        tags: state.tags,
        logs: state.logs,
        errors: state.errors,
        ignoredEvents: ignoredEvents,
        handlers: state.handlers.map(function (h) { return { kind: h.kind, file: h.file, registry: h.registry || null } }),
        loadedScripts: state.loadedScripts
      }
    }
  }
})()
