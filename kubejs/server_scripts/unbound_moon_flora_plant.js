// ============================================================
// unbound_moon_flora_plant.js — 月露果种植 / 骨粉催熟
// 2026-12-08 用户设定：
//   ① **月露果只可在三种水冰方块上种植**
//      允许的底座：kubejs:water_ice / kubejs:mid_water_ice / kubejs:deep_water_ice
//   ② **果实种在水冰上就是种子**（手持 moondew_seg0 右键水冰 = 种下幼苗）
//   ③ **种子放下去只有 1 格高的苗**，之后 1 → 2 → 3 → 4 格逐阶段长高
//   ④ **可用骨粉催熟**：每次推进一个阶段，消耗量是小麦的 1~2 倍
//   ⑤ 底座方块被挖掉 → unbound_moon_flora_break.js 的 broken 事件整株碎裂
//
// ⚠ 与 startup 是两套独立作用域，变量/函数不能共享，这里必须自备。
// ⚠ 全部 var（Rhino const 坑：第二次进入回调就爆 redeclaration）。
// ⚠ event.cancel() 会抛 EventExit 结束回调；本脚本不用 cancel —— 原版骨粉对
//   自定义方块（非 BonemealableBlock）返回 PASS、不消耗物品，由我们手动 shrink。
// ============================================================
var $MP_BIR = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
var $MP_RL = Java.loadClass('net.minecraft.resources.ResourceLocation')

var MP_ICE = {
	'kubejs:water_ice': true,
	'kubejs:mid_water_ice': true,
	'kubejs:deep_water_ice': true
}
var MP_SEG0 = 'kubejs:moondew_seg0'
var MP_SEED = 'kubejs:moondew_seed'
var MP_BONE = 'minecraft:bone_meal'

// 每阶段占用的段数（与 startup MOONDEW_HEIGHT、worldgen stage0~3 逐项一致）
var MP_HEIGHT = [1, 2, 3, 4]

// 每推进一阶消耗的骨粉数。
//   实测（javap 1.21.1 CropBlock）：小麦 getBonemealAgeIncrease = nextInt(2,5)，
//   maxAge = 7 ⇒ 从 age0 催到成熟平均约 2 次、最多 3 次。
//   我们 3 阶、每次 1 个 ⇒ 固定 3 次 ≈ 小麦的 1.5 倍，落在用户要的 1~2 倍区间。
//   想更费骨粉就把这个数改成 2（总 6 次 ≈ 2 倍）。
var MP_BONE_PER_STAGE = 1

var _mpDbg = false
var _mpErr = false
var _mpBoneDbg = false
var _mpBoneBad = false
var _mpBoneAt = new Map()

function mpIdAt(level, pos) {
	try {
		return String(level.getBlockState(pos).getBlock().builtInRegistryHolder().key().location())
	} catch (e) { return '' }
}

function mpBlock(id) {
	try {
		return $MP_BIR.BLOCK.get($MP_RL.parse(id))
	} catch (e) { return null }
}

// 取 age 属性：state → blockDefinition → 遍历 getProperties() 按名字找，三层。
// ⚠ 2026-12-08 21:26 实锤：1.21.1 里 BlockState 的 String(st) **不含** "age=N"，
//   靠字符串解析永远拿不到值（旧版 mpAged 就是因此静默绕回默认 age=3）。
function mpAgeProp(block, st) {
	try {
		var p = st.getStateDefinition().getProperty('age')
		if (p != null) return p
	} catch (e0) { }
	try {
		var p1 = block.getStateDefinition().getProperty('age')
		if (p1 != null) return p1
	} catch (e1) { }
	try {
		var ps = st.getProperties()
		var n = ps.size()
		for (var i = 0; i < n; i++) {
			var p2 = ps.get(i)
			if (String(p2.getName()) === 'age') return p2
		}
	} catch (e2) { }
	return null
}

// 读 state 的 age：getValue（主路，返回整数）→ 字符串（只作兜底，实测基本取不到）
function mpAgeOf(st, prop) {
	if (st == null) return -1
	if (prop != null) {
		try {
			var v = Number(st.getValue(prop))
			if (v >= 0 && v <= 3) return v
		} catch (e0) { }
	}
	try {
		var m = /age=(\d+)/.exec(String(st))
		if (m != null) return Number(m[1])
	} catch (e1) { }
	return -1
}

// 造目标 age 的 state：defaultState 的 age 恒为 3，用 cycle 绕到目标值，
// **写完必须用 getValue 验证**，验不过返回 null 让上层报错 —— 绝不静默返回默认的 age=3。
function mpAged(block, age) {
	var st = null
	try { st = block.defaultBlockState() } catch (e) { return null }
	var prop = mpAgeProp(block, st)
	if (prop == null) return null
	var cur = mpAgeOf(st, prop)
	if (cur < 0) return null
	var s = st
	var n = ((age - cur) % 4 + 4) % 4
	for (var i = 0; i < n; i++) {
		try { s = s.cycle(prop) } catch (e1) { return null }
	}
	if (mpAgeOf(s, prop) !== age) return null
	return s
}

// 数「从 root 往上连续有几段月露果」，属性读取全失效时用它反推 age（1段→0 … 4段→3）
function mpSegCount(level, root) {
	var n = 0
	for (var i = 0; i < 4; i++) {
		var id = ''
		try { id = mpIdAt(level, root.above(i)) } catch (e) { break }
		if (id.indexOf('kubejs:moondew_seg') !== 0) break
		n++
	}
	return n
}

// 读当前 age：getValue（主路）→ 段数反推（对账）。
// 段数是**物理事实**（1 段→0 … 4 段→3，与 worldgen stage0~3 的 1/2/3/4 层严格对应），
// 一旦和状态里的 age 不一致，就是旧版把默认 age=3 写下来的后遗症 → 以段数为准，就地纠正。
function mpAgeAt(level, pos) {
	var st = null
	try { st = level.getBlockState(pos) } catch (e0) { }
	var a = -1
	if (st != null) {
		var blk = null
		try { blk = st.getBlock() } catch (e1) { }
		a = mpAgeOf(st, mpAgeProp(blk, st))
	}
	var n = mpSegCount(level, pos)
	if (n > 0 && n - 1 !== a) return n - 1
	return a
}

// 物品 id：多通道取值（ItemStack 的脚本层 id 在不同版本暴露方式不一样）
function mpItemId(item) {
	if (item == null) return ''
	try {
		var s = String(item.id)
		if (s !== 'undefined' && s !== 'null' && s.length > 0) return s
	} catch (e) { }
	try { return String(item.kjs$getId()) } catch (e1) { }
	try { return String(item.kjs$getIdLocation()) } catch (e2) { }
	try { return String(item.getItem().builtInRegistryHolder().key().location()) } catch (e3) { }
	return ''
}

// 手里的东西是不是"能种月露果的"：种子 与 果实 等价
function mpCanPlant(item) {
	var id = mpItemId(item)
	return id === MP_SEED || id === MP_SEG0
}

// 在 ground（必须是三种水冰之一）正上方种下 **1 格高的 age0 幼苗**，消耗 1 个
function mpPlant(event) {
	if (event.level == null || event.level.isClientSide()) return

	var item = event.item
	if (item == null) return
	if (!mpCanPlant(item)) return

	var level = event.level
	var ground = event.block.pos
	if (MP_ICE[mpIdAt(level, ground)] !== true) return

	// 起苗只占 1 格
	var base = ground.above()
	var ok0 = false
	try { ok0 = level.getBlockState(base).isAir() } catch (e) { return }
	if (!ok0) return

	var b0 = mpBlock(MP_SEG0)
	if (b0 == null) { mpDiag('种植：取 seg0 方块失败'); return }
	var s0 = mpAged(b0, 0)
	if (s0 == null) { mpDiag('种植：seg0 造 age=0 状态失败'); return }

	try { level.setBlock(base, s0, 3) } catch (e) { return }

	// 写完立刻回读校验：这一步是今天这个 bug 的哨兵 ——
	// 旧版把默认 age=3 写下去，种植「成功」但苗一落地就是成熟态。
	try {
		var back = mpAgeOf(level.getBlockState(base), mpAgeProp(b0, s0))
		if (back !== 0) mpDiag('种植回读 age=' + back + '（应为 0）')
	} catch (eb) { }

	// 生存模式消耗 1 个；创造不扣
	try {
		if (!event.player.isCreative()) item.shrink(1)
	} catch (e) { }

	if (!_mpDbg) {
		_mpDbg = true
		console.info('[植被] 月露果种植 @' + base.toShortString() + ' 底座=' + mpIdAt(level, ground) +
			' 用=' + mpItemId(item) + ' 阶段=0 段数=1')
	}
}

// ── 骨粉催熟（2026-12-08 21:15 全链重写）──────────────────
// 上一版所有失败路径都是静默 return，日志一条都没有 → 没法定位。
// 这一版：① 识别骨粉多通道 ② 找根按「连续段的最底段」③ age 读/写都不依赖
// getValue ④ 水冰限制只管种植、不再挡催熟 ⑤ 每个失败点带原因、一次性诊断日志。
var _mpBoneDiag = false

function mpDiag(msg) {
	if (!_mpBoneDiag) {
		_mpBoneDiag = true
		console.info('[植被][骨粉诊断] ' + msg)
	}
}

function mpIsBone(item) {
	if (item == null) return false
	var id = mpItemId(item)
	if (id === MP_BONE || id === 'bone_meal') return true
	try {
		return String(item.getItem().builtInRegistryHolder().key().location()) === MP_BONE
	} catch (e) { return false }
}

// 找根：点中水冰看正上方；点中任意一段就一路向下走到连续段的最底段
function mpRootOf(level, pos) {
	var id = mpIdAt(level, pos)
	if (MP_ICE[id] === true) {
		var up = pos.above()
		if (mpIdAt(level, up).indexOf('kubejs:moondew_seg') === 0) return up
	}
	if (id.indexOf('kubejs:moondew_seg') !== 0) return null
	var p = pos
	for (var i = 0; i < 4; i++) {
		var below = p.below()
		if (mpIdAt(level, below).indexOf('kubejs:moondew_seg') !== 0) break
		p = below
	}
	return p
}

function mpBoneMeal(event) {
	var level = event.level
	if (level == null) { mpDiag('level=null'); return }
	if (level.isClientSide()) return

	// 只认主手：一次右键 Forge 主/副手各 fire 一次，先按手别挡掉副手
	var hand = '?'
	try { hand = String(event.hand) } catch (eh) { }
	if (hand === 'OFF_HAND' || hand === 'off_hand') return

	// 骨粉识别：事件物品 → 主手，两通道（不查副手，避免主手种子+副手骨粉误催熟）
	var item = event.item
	var heldId = mpItemId(item)
	var isBone = mpIsBone(item)
	if (!isBone && event.player != null) {
		try { isBone = mpIsBone(event.player.getMainHandItem()) } catch (ea) { }
	}
	if (!isBone) return

	var pos = event.block.pos
	var root = null
	try { root = mpRootOf(level, pos) } catch (e0) { mpDiag('mpRootOf 异常: ' + e0); return }
	if (root == null) { mpDiag('找不到根 点击=' + mpIdAt(level, pos)); return }

	// 状态里的 age 与物理段数分开读：两者不一致就是旧版写坏的植株，mpAgeAt 以段数为准自愈
	var segN = mpSegCount(level, root)
	var rawAge = -1
	try {
		var stR = level.getBlockState(root)
		var bR = null
		try { bR = stR.getBlock() } catch (er0) { }
		rawAge = mpAgeOf(stR, mpAgeProp(bR, stR))
	} catch (er1) { }
	var age = mpAgeAt(level, root)
	var cnt = 1
	try { cnt = Number(item.getCount()) } catch (e1) {
		try { cnt = Number(item.count) } catch (e2) { cnt = 1 }
	}

	// 一次性诊断：把整条链的关键值全部落盘，卡在哪一步一眼可见
	mpDiag('手持=' + heldId + ' 骨粉=' + isBone + ' 点击=' + mpIdAt(level, pos) +
		' 根=' + root.toShortString() + ' 底座=' + mpIdAt(level, root.below()) +
		' 状态age=' + rawAge + ' 段数=' + segN + ' 采用age=' + age +
		' 数量=' + cnt + ' 手=' + hand)

	if (age < 0) { mpDiag('age 读不到'); return }
	if (age >= 3) { mpDiag('已成熟 age=' + age); return }
	if (cnt < MP_BONE_PER_STAGE) { mpDiag('骨粉数量不足'); return }

	// 同一游戏刻内同一株只处理一次（替代 Date.now() 的毫秒去重）
	var gt = -1
	try { gt = Number(level.getGameTime()) } catch (eg) { }
	var who = '?'
	try { who = String(event.player.uuid) } catch (e3) { }
	var key = root.toShortString() + '#' + gt + '#' + who
	if (gt >= 0) {
		if (_mpBoneAt.has(key)) return
		if (_mpBoneAt.size > 128) _mpBoneAt.clear()
		_mpBoneAt.set(key, true)
	}

	// ⚠ 不再要求底座是三种水冰：水冰限制只约束「种下去」，不约束「对已有的植株催熟」
	var next = age + 1
	var curH = MP_HEIGHT[age]
	var nextH = MP_HEIGHT[next]
	for (var k = curH; k < nextH; k++) {
		var upSt = null
		try { upSt = level.getBlockState(root.above(k)) } catch (e4) { mpDiag('取上方方块异常 k=' + k); return }
		if (upSt == null || !upSt.isAir()) { mpDiag('新增格非空气 k=' + k + ' 状态=' + upSt); return }
	}
	var applied = 0
	for (var m = 0; m < nextH; m++) {
		var b = mpBlock('kubejs:moondew_seg' + m)
		if (b == null) { mpDiag('seg' + m + ' 取方块失败'); return }
		var s = mpAged(b, next)
		if (s == null) { mpDiag('seg' + m + ' 取状态失败'); return }
		try { level.setBlock(root.above(m), s, 3); applied++ } catch (e5) { mpDiag('setBlock 异常 m=' + m + ': ' + e5); return }
	}

	// 原版骨粉粒子反馈（1505），失败不影响生长
	try { level.levelEvent(1505, root, 0) } catch (ep) { }

	// 写后回读：段数与每段 age 都必须对得上，否则说明状态又被写成别的 age
	var okH = 0
	var okA = 0
	for (var v = 0; v < nextH; v++) {
		try {
			var vp = root.above(v)
			if (mpIdAt(level, vp) === 'kubejs:moondew_seg' + v) okH++
			var sv = level.getBlockState(vp)
			var bv = null
			try { bv = sv.getBlock() } catch (ev0) { }
			if (mpAgeOf(sv, mpAgeProp(bv, sv)) === next) okA++
		} catch (ev1) { }
	}
	if (okH !== nextH || okA !== nextH) {
		if (!_mpBoneBad) {
			_mpBoneBad = true
			console.info('[植被][骨粉校验] 回读段数=' + okH + '/' + nextH + ' 回读age=' + okA + '/' + nextH)
		}
	}

	try {
		if (!event.player.isCreative()) item.shrink(MP_BONE_PER_STAGE)
	} catch (e6) { }

	if (!_mpBoneDbg) {
		_mpBoneDbg = true
		console.info('[植被] 骨粉催熟 @' + root.toShortString() +
			' 阶段 ' + age + '→' + next + ' 段数=' + nextH +
			' 消耗=' + MP_BONE_PER_STAGE + ' 写段数=' + applied +
			' 回读=' + okA + '/' + nextH + (rawAge !== age ? ' (自愈 ' + rawAge + '→' + age + ')' : ''))
	}
}

function mpSafe(e) {
	try {
		mpPlant(e)
	} catch (err) {
		if (!_mpErr) {
			_mpErr = true
			console.info('[植被] 种植回调异常: ' + err)
		}
	}
}

// 骨粉异常单独标记，别被种植/放置回调共用的 _mpErr 吞掉
var _mpBoneErr = false
function mpBoneSafe(e) {
	try {
		mpBoneMeal(e)
	} catch (err) {
		if (!_mpBoneErr) {
			_mpBoneErr = true
			console.info('[植被] 骨粉回调异常: ' + err)
		}
	}
}

// 用「不带 id 过滤」的注册 + 内部快筛：BlockEvents.rightClicked 的过滤式写法在不同版本
// 支持不一致，注册时抛错会连累整份脚本；这里只多一次字符串比较，稳。
BlockEvents.rightClicked(e => {
	// 骨粉路径先无条件跑一次：mpBoneMeal 内部自行判断（事件物品 / 主手两通道），
	// 非骨粉立即返回，不影响下面的种植分支。
	// 这样「回调入口的字符串比较」本身不再是静默失败点。
	mpBoneSafe(e)

	var heldId = mpItemId(e.item)

	// 种子：直接种
	if (heldId === MP_SEED) {
		mpSafe(e)
		return
	}

	// 果实：**先种、后 cancel**。
	// 顺序不能反 —— event.cancel() 内部抛 EventExit 结束回调，放后面才保证已经种完。
	if (heldId === MP_SEG0) {
		mpSafe(e)
		try { e.cancel() } catch (err) { }
	}
})

// 兜底层：万一上面的 cancel() 因版本差异没拦住原版放置，
// 放置事件里再修正一次 —— 底座不是三种水冰就拆掉并归还 1 个果实。
// （起苗现在只有 1 格，不再补第二段）
BlockEvents.placed(e => {
	try {
		var level = e.level
		var pos = e.block.pos
		if (mpIdAt(level, pos) !== MP_SEG0) return
		if (MP_ICE[mpIdAt(level, pos.below())] !== true) {
			try { level.removeBlock(pos, false) } catch (e1) { }
			try { e.block.popItem(Item.of(MP_SEG0, 1)) } catch (e2) { }
		}
	} catch (err) {
		if (!_mpErr) {
			_mpErr = true
			console.info('[植被] 放置兜底异常: ' + err)
		}
	}
})
