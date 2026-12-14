// ============================================================
// unbound_moon_flora_break.js — 植被整体破坏（2026-12-08）
//
// 问题：冰瓮草 2 段、月露果 1~4 段是各自独立的方块（KubeJS 没有原版 tall_plant
//       那种 half + 自动连带），从上面打碎只会掉最上面那格，下面留一截桩子。
//
// 现在：
//   ① 任意一段被打碎 → 同列整株一起消失，掉落只发一次
//   ② 打碎植株**底下的方块** → 上方整株立刻碎裂（2026-12-08 用户设定，
//      四种植被一视同仁：月露果 / 冰瓮草 / 晶棘草 / 凝霜苔）
//   ③ 月露果按 age 阶段给量（阶段 2/3 都是满高，所以不能按株高判断）：
//       age0 幼苗（1 格）/ age1 初果（2 格）→ 只可能落 1 粒种子，不落果实
//       age2 结果（3 格）→ 果实 1 个 + 种子 1~2
//       age3 成熟（4 格）→ 果实 2~3 + 种子 1~2
//   ④ 6 个分段方块的战利品表已清空（避免"方块自带掉落 + 本脚本再发一次"双份）
//
// ⚠ 与 startup 脚本是两套独立作用域，共享不了内存变量
// ⚠ 全部 var（Rhino const 坑，见 unbound_htr_controller_guard.js 注释）
// ============================================================

var _MF_SEGS = {
	moondew: ['kubejs:moondew_seg0', 'kubejs:moondew_seg1', 'kubejs:moondew_seg2', 'kubejs:moondew_seg3'],
	pitcher: ['kubejs:frost_pitcher_bottom', 'kubejs:frost_pitcher_top']
}

// [物品 id, 最少, 最多]
var _MF_DROPS = {
	pitcher: [['kubejs:frost_pitcher_bottom', 1, 1]]
}

// 月露果按 age 阶段给量（不是按株高，株高分不开阶段 2/3）
var _MF_STAGE_DROPS = [
	[['kubejs:moondew_seed', 0, 1]],
	[['kubejs:moondew_seed', 0, 1]],
	[['kubejs:moondew_seg0', 1, 1], ['kubejs:moondew_seed', 1, 2]],
	[['kubejs:moondew_seg0', 2, 3], ['kubejs:moondew_seed', 1, 2]]
]

// ── 底座被挖：四种植被的根方块 id（只有"根"会落在被挖方块正上方）──
// 晶棘草 / 凝霜苔是单格方块，自己的战利品表还留着（1 pool），
// 所以**不**把它们塞进 _MF_SEGS —— 否则玩家直接打碎时会双份掉落。
var _MF_BASE_PLANTS = {
	'kubejs:moondew_seg0': 'moondew',
	'kubejs:frost_pitcher_bottom': 'pitcher',
	'kubejs:rime_thistle': 'thistle',
	'kubejs:frost_moss': 'moss'
}
var _MF_BASE_DROPS = {
	thistle: [['kubejs:rime_thistle', 1, 1]],
	moss: [['kubejs:frost_moss', 1, 1]]
}

// 读方块状态里的 age（IntegerProperty）。两条通道：属性取值 → 字符串解析
function _mfAgeAt(level, pos) {
	try {
		var st = level.getBlockState(pos)
		var prop = st.getBlock().getStateDefinition().getProperty('age')
		if (prop != null) {
			var n = Number(String(st.getValue(prop)))
			if (!isNaN(n) && n >= 0) return n
		}
	} catch (e) { }
	try {
		var m = /age=(\d+)/.exec(String(level.getBlockState(pos)))
		if (m != null) return Number(m[1])
	} catch (e) { }
	return -1
}

var _mf_busy = false
var _mfBaseDbg = false

// 底座（任意方块）被挖掉 → 上方整株植被立刻碎裂
//   ⚠ BlockEvents.broken 包的是 BlockEvent.BreakEvent（破坏**前**），所以此刻
//     basePos 那格还在、上方植株也还完整，age 读得到。
//   ⚠ 掉落物从 p0（植物根、马上会被清空）发，不要用 event.block —— 那里还压着底座方块。
function _mfCollapseAboveBase(level, basePos) {
	var p0 = basePos.offset(0, 1, 0)
	var kind = _MF_BASE_PLANTS[_mfIdAt(level, p0)]
	if (kind == null) return

	var n = 1
	var drops = null
	var age = 0

	if (kind === 'moondew') {
		// age 必须在移除前读
		age = _mfAgeAt(level, p0)
		if (age < 0 || age > 3) age = 0
		drops = _MF_STAGE_DROPS[age]
		var segs = _MF_SEGS.moondew
		for (var i = 1; i < segs.length; i++) {
			if (_mfIdAt(level, basePos.offset(0, i + 1, 0)) !== segs[i]) break
			n++
		}
	} else if (kind === 'pitcher') {
		drops = _MF_DROPS.pitcher
		if (_mfIdAt(level, basePos.offset(0, 2, 0)) === 'kubejs:frost_pitcher_top') n = 2
	} else {
		drops = _MF_BASE_DROPS[kind]
	}

	// 自上而下清掉（含 p0）
	for (var k = n - 1; k >= 0; k--) {
		try { level.removeBlock(basePos.offset(0, k + 1, 0), false) } catch (e) { }
	}

	// 按类型 / 阶段掉落，统一发一次
	if (drops != null) {
		var lb = null
		try { lb = level.getBlock(p0) } catch (e0) { }
		for (var d = 0; d < drops.length; d++) {
			var lo = drops[d][1]
			var hi = drops[d][2]
			var cnt = lo + Math.floor(Math.random() * (hi - lo + 1))
			if (cnt <= 0 || lb == null) continue
			try { lb.popItem(Item.of(drops[d][0], cnt)) } catch (e1) { }
		}
	}

	if (!_mfBaseDbg) {
		_mfBaseDbg = true
		console.info('[植被] 底座被挖，' + kind + ' 整株碎裂 @' + p0.toShortString() +
			' 阶段=' + age + ' 段数=' + n)
	}
}

// 方块状态里的 id（破坏事件里 block.id 偶尔失效，这里双通道取值，同 HTR 脚本）
function _mfIdAt(level, pos) {
	try {
		return String(level.getBlockState(pos).getBlock().builtInRegistryHolder().key().location())
	} catch (e) {
		return ''
	}
}

function _mfFamilyOf(id) {
	if (id == null || id === '') return null
	for (var f in _MF_SEGS) {
		if (_MF_SEGS[f].indexOf(id) >= 0) return f
	}
	return null
}

function _mfCollapse(event, fam) {
	if (_mf_busy) return
	var list = _MF_SEGS[fam]
	var level = event.level
	var pos = event.block.pos
	_mf_busy = true
	try {
		// ① 向下找根（最多 8 格，防止异常数据死循环）
		var low = pos
		for (var i = 0; i < 8; i++) {
			var bp = low.offset(0, -1, 0)
			if (list.indexOf(_mfIdAt(level, bp)) < 0) break
			low = bp
		}
		// ② 向上找顶
		var high = pos
		for (var j = 0; j < 8; j++) {
			var tp = high.offset(0, 1, 0)
			if (list.indexOf(_mfIdAt(level, tp)) < 0) break
			high = tp
		}
		// ③ 先取 age（必须在清方块之前读，清完就查不到属性了）
		var dyBroken = pos.getY() - low.getY()
		var n = high.getY() - low.getY()
		var segs = n + 1
		var age = -1
		if (fam === 'moondew') {
			for (var q = 0; q <= n && age < 0; q++) {
				if (q === dyBroken) continue
				age = _mfAgeAt(level, low.offset(0, q, 0))
			}
			if (age < 0 || age > 3) {
				// 取不到 age 时退回按株高估：1/2/3/4 格 → 阶段 0/1/2/3
				age = segs >= 4 ? 3 : (segs === 3 ? 2 : (segs === 2 ? 1 : 0))
			}
		}
		// ④ 清掉其余分段（被打碎的那格已经空，跳过）
		for (var k = 0; k <= n; k++) {
			if (k === dyBroken) continue
			level.removeBlock(low.offset(0, k, 0), false)
		}
		// ⑤ 掉落统一发一次（月露果按 age 阶段给量）
		var drops = fam === 'moondew' ? _MF_STAGE_DROPS[age] : _MF_DROPS[fam]
		if (drops == null) return
		for (var d = 0; d < drops.length; d++) {
			var lo = drops[d][1]
			var hi = drops[d][2]
			var cnt = lo + Math.floor(Math.random() * (hi - lo + 1))
			if (cnt > 0) event.block.popItem(Item.of(drops[d][0], cnt))
		}
	} catch (err) {
		console.info('[植被] 整株破坏异常: ' + err)
	} finally {
		_mf_busy = false
	}
}

BlockEvents.broken(event => {
	try {
		var level = event.level
		var cblk = event.block
		var pos = cblk.pos
		var ownId = ''
		try { ownId = String(cblk.id) } catch (e) { }
		if (ownId === '') ownId = _mfIdAt(level, pos)

		// ⓪ **任意**底座被挖 → 上方四种植被整株碎裂（2026-12-08 用户设定）
		//    不再只认三种水冰：晶棘草/凝霜苔/冰瓮草长在月岩上，一样要碎。
		try { _mfCollapseAboveBase(level, pos) } catch (e1) { }

		// ① 被挖的若本来就是分段方块 → 走整株联通破坏
		var fam = _mfFamilyOf(ownId)
		if (fam == null) {
			fam = _mfFamilyOf(_mfIdAt(level, pos.offset(0, 1, 0))) ||
			      _mfFamilyOf(_mfIdAt(level, pos.offset(0, -1, 0)))
		}
		if (fam == null) return
		_mfCollapse(event, fam)
	} catch (err) {
		console.info('[植被] 破坏事件异常: ' + err)
	}
})
