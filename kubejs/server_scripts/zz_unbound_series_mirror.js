// ============================================================
// 基础/高级系列单方块 · 配方镜像（统一版，2026-12-11）
//
//   数据源：startup_scripts/aa_pool_global.js 定义的 global.poolApi
//   （aa_pool_capture.js 每次 reload 重置，各注册脚本经
//   global.regPoolRecipe 写入）——
//   与 MMCR 池存亡解耦（unboundmm:plate_roller / arc_alloy_furnace
//   两台 MMCR 机器 2026-12-11 删除后，MMCR 会丢弃指向死池的
//   machine_recipe，旧 forEachRecipe 镜像断粮归零）。
//
//   镜像关系：
//     基础激光切割机 basic_laser_cutting   ← unboundmm:basic_laser_engraver 全池（原样复制）
//     基础冲压机     basic_pressing        ← unboundmm:plate_roller 全池（原样复制 + 模具 chance=0）
//     基础电弧炉     basic_arc_furnacing   ← unboundmm:arc_alloy_furnace 全池（原样复制）
//     高级激光切割器 advanced_laser_cutting ← 同基础激光池（高级标准：工时×0.85 + 功率分档）
//     高级冲压机     advanced_pressing      ← 同冲压池（高级标准 + 模具 chance=0）
//     高级电弧炉     advanced_arc_furnacing ← 同电弧池（高级标准）
//
//   高级标准（2026-12-11 用户定稿）：工时一律 ×0.85；功率按复杂度分档
//   ≤2 项 280 / 3~4 项 320 / ≥5 项 360，命中高精度标记 ×1.1
//   （复用装配桥 global.UB_ASSEMBLY_IS_HIGH_PRECISION）。
//
//   模具处理（冲压机）：输入里识别 *mold* 物品 → chance=0（必配但不消耗）；
//   输出里与模具相同的条目丢弃（防复制）。
//
//   ⚠ 本文件 zz_ 前缀 = 字典序最后加载，保证所有注册脚本的捕获先完成。
//   ⚠ 捕获的是注册脚本的原始 JS 对象（非 Gson），字段一律 plain-JS 读法。
// ============================================================

ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return
	var poolApi = global.poolApi || { get: function () { return [] } }

	// ---------- requirements(JS数组) → MBD2 inputs/outputs ----------
	function convert(reqs) {
		var inputs = {}
		var outputs = {}
		var moldsIn = []
		for (var i = 0; i < reqs.length; i++) {
			var r = reqs[i]
			var type = r.type || ''
			var isIn = r.io == 'input'
			if (type == 'minecraft:item') {
				if (isIn) {
					var itemObj = r.item || {}
					var count = r.count || 1
					if (!inputs.item) inputs.item = []
					if (itemObj.item) {
						var id = String(itemObj.item)
						inputs.item.push({ content: { item: id, count: count } })
						if (id.indexOf('mold') >= 0) moldsIn.push(id)
					} else if (itemObj.tag) {
						inputs.item.push({ content: { tag: String(itemObj.tag), count: count } })
					}
				} else {
					var stack = r.stack || {}
					if (!outputs.item) outputs.item = []
					outputs.item.push({
						content: { item: String(stack.id), count: stack.count || 1 }
					})
				}
			} else if (type == 'neoforge:energy' && isIn) {
				if (!inputs.forge_energy) inputs.forge_energy = []
				inputs.forge_energy.push({
					content: Math.max(1, Math.round(r.fe_per_tick || 1)),
					perTick: true
				})
			} else if (type == 'minecraft:fluid') {
				var f = r.fluid
				var fc = (typeof f == 'object' && f != null)
					? (f.tag ? { tag: String(f.tag) } : { fluid: String(f.fluid) })
					: { fluid: String(f) }
				fc.amount = r.amount || 1000
				var entry = { content: fc }
				if (isIn) {
					if (!inputs.fluid) inputs.fluid = []
					inputs.fluid.push(entry)
				} else {
					if (!outputs.fluid) outputs.fluid = []
					outputs.fluid.push(entry)
				}
			} else if (type == 'mekanism:chemical') {
				var ce = { content: { chemical: String(r.id), amount: r.amount || 1 } }
				if (isIn) {
					if (!inputs.mek_chemical) inputs.mek_chemical = []
					inputs.mek_chemical.push(ce)
				} else {
					if (!outputs.mek_chemical) outputs.mek_chemical = []
					outputs.mek_chemical.push(ce)
				}
			}
		}
		return { inputs: inputs, outputs: outputs, moldsIn: moldsIn }
	}

	// ---------- 模具处理（冲压池共用）----------
	function applyMolds(c) {
		if (c.inputs.item) {
			for (var i = 0; i < c.inputs.item.length; i++) {
				var it = c.inputs.item[i].content
				if (it.item && String(it.item).indexOf('mold') >= 0) {
					c.inputs.item[i].chance = 0.0
				}
			}
		}
		if (c.outputs.item && c.moldsIn.length > 0) {
			var kept = []
			for (var k = 0; k < c.outputs.item.length; k++) {
				var oid = String(c.outputs.item[k].content.item)
				var isMold = false
				for (var m = 0; m < c.moldsIn.length; m++) {
					if (c.moldsIn[m] == oid) { isMold = true; break }
				}
				if (!isMold) kept.push(c.outputs.item[k])
			}
			c.outputs.item = kept
		}
	}

	// ---------- 高级系列功率/工时标准 ----------
	function complexityOf(c) {
		var n = 0
		if (c.inputs.item) n += c.inputs.item.length
		if (c.inputs.fluid) n += c.inputs.fluid.length
		if (c.inputs.mek_chemical) n += c.inputs.mek_chemical.length
		if (c.outputs.item) n += c.outputs.item.length
		if (c.outputs.fluid) n += c.outputs.fluid.length
		if (c.outputs.mek_chemical) n += c.outputs.mek_chemical.length
		return n
	}

	function applyAdvancedStandard(c, tickTime, fallback) {
		var dur = Math.max(1, Math.round((tickTime || fallback) * 0.85))
		var fe = complexityOf(c) <= 2 ? 280 : (complexityOf(c) <= 4 ? 320 : 360)
		var probe = { inputs: c.inputs, outputs: c.outputs }
		if (global.UB_ASSEMBLY_IS_HIGH_PRECISION && global.UB_ASSEMBLY_IS_HIGH_PRECISION(probe)) {
			fe = Math.round(fe * 1.1)
		}
		c.inputs.forge_energy = [{ content: fe, perTick: true }]
		return dur
	}

	// ---------- 镜像执行 ----------
	// [池名, 基础配方类型, 基础工时兜底, 高级配方类型, 高级工时兜底, 是否冲压模具处理]
	var MIRROR = [
		['unboundmm:basic_laser_engraver', 'new_horizoncore:basic_laser_cutting', 200, 'new_horizoncore:advanced_laser_cutting', 200, false],
		['unboundmm:plate_roller',         'new_horizoncore:basic_pressing',      160, 'new_horizoncore:advanced_pressing',      160, true],
		['unboundmm:arc_alloy_furnace',    'new_horizoncore:basic_arc_furnacing', 200, 'new_horizoncore:advanced_arc_furnacing', 200, false]
	]

	var stat = {}
	for (var s = 0; s < MIRROR.length; s++) stat[MIRROR[s][0]] = 0

	for (var mIdx = 0; mIdx < MIRROR.length; mIdx++) {
		var pool = MIRROR[mIdx][0]
		var list = poolApi.get(pool)
		for (var ri = 0; ri < list.length; ri++) {
			var j = list[ri]
			var tickTime = j.tick_time
			var c = convert(j.requirements || [])

			// —— 基础版（原样复制）——
			var cBasic = { inputs: JSON.parse(JSON.stringify(c.inputs)), outputs: JSON.parse(JSON.stringify(c.outputs)), moldsIn: c.moldsIn }
			if (MIRROR[mIdx][5]) applyMolds(cBasic)
			event.custom({
				type: MIRROR[mIdx][1],
				priority: 0,
				duration: tickTime || MIRROR[mIdx][2],
				inputs: cBasic.inputs,
				outputs: cBasic.outputs
			}).id('kubejs:series_mirror/basic_' + pool.replace(/[:_]/g, '_') + '_' + stat[pool])

			// —— 高级版（高级标准）——
			var cAdv = { inputs: JSON.parse(JSON.stringify(c.inputs)), outputs: JSON.parse(JSON.stringify(c.outputs)), moldsIn: c.moldsIn }
			if (MIRROR[mIdx][5]) applyMolds(cAdv)
			var durAdv = applyAdvancedStandard(cAdv, tickTime, MIRROR[mIdx][4])
			event.custom({
				type: MIRROR[mIdx][3],
				priority: 0,
				duration: durAdv,
				inputs: cAdv.inputs,
				outputs: cAdv.outputs
			}).id('kubejs:series_mirror/adv_' + pool.replace(/[:_]/g, '_') + '_' + stat[pool])

			stat[pool]++
		}
	}

	console.info('[系列镜像] global 捕获镜像完成：激光 ' + (stat['unboundmm:basic_laser_engraver'] || 0) +
		' 条 / 冲压 ' + (stat['unboundmm:plate_roller'] || 0) +
		' 条 / 电弧 ' + (stat['unboundmm:arc_alloy_furnace'] || 0) + ' 条（基础+高级各一份）')
})
