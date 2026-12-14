// ============================================================
// unbound_moon_flora.js — 冷阱群系植被：方块 + 种子物品注册
// 2026-12-08（v5：Rhino const 重声明根因修复 —— 见下）
// 四株植物，共 8 个方块：
//   frost_moss            凝霜苔      —— 1/16 薄板，贴地覆盖表层水冰
//   rime_thistle          晶棘草      —— cross 1 格，扎人
//   frost_pitcher_bottom  冰瓮草下段  —— 咬合主体（判定在这一格）
//   frost_pitcher_top     冰瓮草上段  —— 有 closed 开合态（张开 / 合嘴两张贴图）
//   moondew_seg0 ~ seg3   月露果四段  —— 自下而上 4 段，seg0 为根部
// 说明：
//   · 冰瓮草：活物进入 → 合嘴 + 咬一口（3 点伤害 + 减速 3s）→ 3 秒后重新张开
//   · 晶棘草：活物进入 → 2 点刺伤（1.5s 冷却）
//   · 高植株整体破坏 + 掉落统一由 server_scripts/unbound_moon_flora_break.js 负责
//   · 减速 + 冰瓮草按时复原（不依赖玩家是否还站在原地）由
//     server_scripts/unbound_moon_flora_slow.js 的 ServerEvents.tick 负责
//   · 无碰撞、无工具需求、徒手即采（与原版花草一致）
//
// ⚠ Rhino 坑（都在这里踩过，改前务必看）：
//   ⓪ **一律 var，禁止 const / let。** 本文件里 `const t0`（handlePitcher 的 if 块）
//      抛了 1860 次 "redeclaration of var t0"，`const state`（openPitcher 首行）
//      抛了 16 次 —— KubeJS Rhino 对"会被反复执行的位置"的 const/let，
//      第二次进去就报重声明，而且**整条回调中断**（不是跳过）。这就是
//      2026-12-08 "冰瓮草咬一口之后再也不咬、晶棘草一点血都不掉"的真凶。
//      写法规矩：函数/回调里所有局部变量用 var（var 是函数作用域、可重复声明）。
//   ① BooleanProperty 默认值是 **true**（值序 true,false）→ 必须写 .defaultState()
//   ② Java 的 Boolean 对象在 JS 里恒为真，`if (state.getValue(CLOSED))` 永远成立
//      → 必须走字符串判定；
//   ③ `state.setValue(prop, true)` 泛型擦除后是 setValue(Property, Comparable)，
//      Rhino 匹配不到原始 boolean。正解：BlockStateModifyCallback.set()
//   ④ **`level.dimension()` 是错的！** KubeJS 把 kjs$getDimension() 暴露成属性
//      `level.dimension`，它本身就是 ResourceLocation，再加 `()` 会抛
//      "Cannot call property dimension ... It is not a function"
//   ⑤ 方块回调里**任何一句抛异常都会让整个回调失效**（中断而非跳过），
//      所以每个"可能失败"的动作（音效、调度、状态改写）都要各自 try/catch 隔离。
//   ⑥ 调度参数是 TickDuration 对象，不是裸数字
//   ⑦ 无碰撞方块的 entityInside 靠实体 AABB 与方块格相交触发：上下两段都要挂判定
// ⚠ startup 改动需完整重启客户端生效
// ============================================================
var $BooleanProperty = Java.loadClass('net.minecraft.world.level.block.state.properties.BooleanProperty')
var $IntegerProperty = Java.loadClass('net.minecraft.world.level.block.state.properties.IntegerProperty')
// 软加载：万一这个类被 KubeJS 的类过滤挡住，也不能连累整份 startup 脚本
var $BlockStateModifyCallback = null
try {
	$BlockStateModifyCallback = Java.loadClass('dev.latvian.mods.kubejs.block.callback.BlockStateModifyCallback')
} catch (err) {
	console.info('[植被] BlockStateModifyCallback 不可用，改状态回退到 cycle()')
}
var $TickDuration = null
try {
	$TickDuration = Java.loadClass('dev.latvian.mods.kubejs.util.TickDuration')
} catch (err) {
	console.info('[植被] TickDuration 不可用，调度改用裸数字')
}
var $SoundEvents = Java.loadClass('net.minecraft.sounds.SoundEvents')
var $SoundSource = Java.loadClass('net.minecraft.sounds.SoundSource')
var $MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects')
var $MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')

// closed: true = 合嘴咬住，false = 张开（默认）
var CLOSED = $BooleanProperty.create('closed')
// age: 0 幼苗(无果,2格) / 1 初果(3格) / 2 中果(4格) / 3 成熟(4格)
var AGE = $IntegerProperty.create('age', 0, 3)

var PITCHER_BOTTOM_ID = 'kubejs:frost_pitcher_bottom'
var PITCHER_TOP_ID = 'kubejs:frost_pitcher_top'

var BITE_DAMAGE = 3.0          // 冰瓮草：1.5 颗心
var BITE_SLOW_TICKS = 60       // 减速 3 秒
var REOPEN_TICKS = 60          // 闭合 3 秒后重新张开（用户定稿：3 秒复原）

var THISTLE_DAMAGE = 2.0       // 晶棘草：1 颗心
var THISTLE_COOLDOWN = 30      // 1.5 秒内不重复扎

// ── 月露果：种植面 / 生长（2026-12-08 用户设定：「只可在三种水冰方块上种植」）──
// 段数按 worldgen block_column 的 1/2/3/4（2026-12-08 用户改：种子从 1 格苗起）
//   age0 单格苗 → age1 两格 → age2 三格 → age3 四格，每阶刚好长一格，果随阶段变大
var MOONDEW_SEGS = ['kubejs:moondew_seg0', 'kubejs:moondew_seg1', 'kubejs:moondew_seg2', 'kubejs:moondew_seg3']
var MOONDEW_HEIGHT = [1, 2, 3, 4]
// 唯一允许的三种「水冰」（unbound_moon_cold_trap.js 注册的三层地表）
var MOONDEW_GROUND = {
	'kubejs:water_ice': true,
	'kubejs:mid_water_ice': true,
	'kubejs:deep_water_ice': true
}
// 枯死/碎裂时的掉落，与 server_scripts/unbound_moon_flora_break.js 的 _MF_STAGE_DROPS 逐项一致
// （两者作用域隔离，没法共享，改一处必须同步改另一处）
//   age0（1 格）/age1（2 格）：种子 0~1；age2（3 格）：果实 1 + 种子 1~2；
//   age3（4 格）：果实 2~3 + 种子 1~2
var MOONDEW_STAGE_DROPS = [
	[['kubejs:moondew_seed', 0, 1]],
	[['kubejs:moondew_seed', 0, 1]],
	[['kubejs:moondew_seg0', 1, 1], ['kubejs:moondew_seed', 1, 2]],
	[['kubejs:moondew_seg0', 2, 3], ['kubejs:moondew_seed', 1, 2]]
]
// 每「随机刻」升一阶的概率（2026-12-08 用户定：每个生长阶段 = 小麦的 1.5 倍）
//   原版小麦 CropBlock：理想湿润耕地上 f=10 → nextInt(floor(25/10)+1)=nextInt(3)，
//   即被随机刻抽中后有 1/3 概率升一阶。
//   随机刻抽中率是固定的（每 section 每 tick 3 格 / 4096），所以"每阶耗时"只由这个概率决定：
//     小麦每阶 ≈ 4096 ticks（≈3.4 分钟）
//     我们取 1/4.5 = (1/3) ÷ 1.5 → 每阶 ≈ 6144 ticks（≈5.1 分钟）
//   age 0→1→2→3 共 3 阶 ⇒ 种下到成熟约 15 分钟。
var MOONDEW_GROW_CHANCE = (1 / 3) / 1.5
var _dbgGrow = false
var _dbgGrowErr = false

// 注册表类：单独软加载，任何一个失败都不能连累整份 startup 脚本
var $BuiltInRegistries = null
var $ResourceLocation = null
var $ItemStack = null
try {
	$BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')
	$ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')
	$ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack')
} catch (err) {
	console.info('[植被] 注册表类加载失败，月露果生长/枯死会退化: ' + err)
}

// 每株「刚合嘴的时刻」，站住不走时自己计时张开（不依赖调度器）
var closedAt = new Map()
// 每个实体被晶棘草扎的最近时刻
var thistleHitAt = new Map()

// 诊断日志开关（各只打一条，用来下次冷启动时从日志确认到底走没走到伤害那行）
var _dbgBite = false
var _dbgThistle = false
var _dbgPitcherErr = false
var _dbgThistleErr = false

function whoOf(entity) {
	try {
		var n = String(entity.username)
		if (n != null && n !== '') return n
	} catch (e) { }
	try {
		return String(entity.type)
	} catch (e2) { }
	return '?'
}

// ── 伤害入口（2026-12-08 根因修复）────────────────────────────
// latest.log 实锤（62 次）：
//   [植被] 扎人异常: TypeError: Cannot call property hurt in object ServerPlayer[...].
//   It is not a function, it is "boolean".
// 真正原因：Player 有 `public boolean isHurt()`，Rhino 把 `isXxx()` 暴露成**属性 xxx**，
// 属性查表**优先于**同名方法 `hurt(DamageSource,float)`，于是 `entity.hurt` 拿到
// 的是 isHurt() 的布尔值，再加括号就抛 "it is boolean"。跟伤害源、创造模式都无关。
//   ⇒ 铁律：**不要用和 isXxx() 同名的 getter 名去调方法**（hurt / glowing / invisible /
//     onFire / passenger / sleeping / swimming …），Rhino 会先命中属性。
// 正解：KubeJS 自己给的脚本接口（@RemapPrefixForJS("kjs$")）：
//   kjs$damage(float) / kjs$damage(float, DamageSource)
//   脚本里写 entity.damage(伤害值, 伤害源) —— 参数顺序是 (数量, 源)。
// 兜底顺序 damage → kjs$damage → attack（旧名，已废弃）→ damage(只给数量)，谁通用谁。
var _dmgPath = ''
var _dbgDmg = false
function dealDamage(entity, amount, level) {
	var src = null
	try {
		src = level.damageSources().sweetBerryBush()
	} catch (err) { }
	var tries = []
	if (src != null) {
		tries.push(function () { return entity.damage(amount, src) })
		tries.push(function () { return entity.kjs$damage(amount, src) })
		tries.push(function () { return entity.attack(src, amount) })
	}
	tries.push(function () { return entity.damage(amount) })
	for (var i = 0; i < tries.length; i++) {
		try {
			var ok = tries[i]()
			_dmgPath = String(i)
			return String(ok) === 'true'
		} catch (err2) {
			if (!_dbgDmg) {
				_dbgDmg = true
				console.info('[植被] 伤害通道 ' + i + ' 不可用: ' + err2)
			}
		}
	}
	return false
}

function blockIdOf(state) {
	try {
		return String(state.getBlock().builtInRegistryHolder().key().location())
	} catch (err) {
		return ''
	}
}

// ── 月露果：生长 / 枯死（全部在随机刻里跑）────────────────────────
// 为什么用 cycle 拿 age：IntegerProperty 走 setValue 同样有泛型擦除问题，
// 而 defaultState 的 age 恒为 3，转到目标值只需要 (target-3+4)%4 次 cycle（实测可用）。
function blockById(id) {
	if ($BuiltInRegistries == null) return null
	try {
		return $BuiltInRegistries.BLOCK.get($ResourceLocation.parse(id))
	} catch (e) { return null }
}

function moondewAgeProperty(state) {
	try { return state.getStateDefinition().getProperty('age') } catch (e) { return null }
}

// 直接读状态里真实注册的那个 age 属性（不依赖我们自己 new 的 AGE 实例，也不假设默认值是 3）
function moondewAgeOf(state) {
	try {
		if (state == null) return -1
		var p = moondewAgeProperty(state)
		if (p == null) return -1
		return Number(state.getValue(p))
	} catch (e) { return -1 }
}

function moondewStateAged(block, age) {
	var st = null
	try { st = block.defaultBlockState() } catch (e) { return null }
	try {
		var p = moondewAgeProperty(st)
		if (p == null) return st
		var cur = Number(st.getValue(p))
		var s = st
		var n = ((age - cur) % 4 + 4) % 4
		for (var i = 0; i < n; i++) s = s.cycle(p)
		return s
	} catch (e1) { }
	return st
}

// 整株枯死：拆掉自下而上连续的同族段，掉 1 粒种子（底座水冰被挖 / 玩家把果实放错地方时）
function moondewWither(level, basePos) {
	var n = 0
	for (var i = 0; i < MOONDEW_SEGS.length; i++) {
		var id = ''
		try { id = blockIdOf(level.getBlockState(basePos.above(i))) } catch (e) { break }
		if (id !== MOONDEW_SEGS[i]) break
		n++
	}
	if (n === 0) return
	// 掉落按 age 阶段给（读属性必须在 removeBlock 之前）
	var wAge = moondewAgeOf(level.getBlockState(basePos))
	if (wAge < 0 || wAge > 3) wAge = 0
	var wDrops = MOONDEW_STAGE_DROPS[wAge]
	if (wDrops != null && $BuiltInRegistries != null) {
		var wLb = null
		try { wLb = level.getBlock(basePos) } catch (e0) { }
		for (var wd = 0; wd < wDrops.length; wd++) {
			var wLo = wDrops[wd][1]
			var wHi = wDrops[wd][2]
			var wCnt = wLo + Math.floor(Math.random() * (wHi - wLo + 1))
			if (wCnt <= 0) continue
			try {
				var wIt = $BuiltInRegistries.ITEM.get($ResourceLocation.parse(wDrops[wd][0]))
				if (wIt != null && wLb != null) wLb.popItem(new $ItemStack(wIt, wCnt))
			} catch (e1) { }
		}
	}
	for (var j = n - 1; j >= 0; j--) {
		try { level.removeBlock(basePos.above(j), false) } catch (e2) { }
	}
	if (!_dbgGrow) {
		_dbgGrow = true
		console.info('[植被] 月露果枯死 @' + basePos.toShortString() + ' 段数=' + n)
	}
}

// 随机刻统一入口：先校验（底座是不是水冰 / 上段有没有连着下段），再从根部生长
function moondewTick(level, pos) {
	if (level == null || level.isClientSide()) return
	var st = null
	try { st = level.getBlockState(pos) } catch (e) { return }
	var id = blockIdOf(st)
	var idx = -1
	for (var i = 0; i < MOONDEW_SEGS.length; i++) {
		if (MOONDEW_SEGS[i] === id) idx = i
	}
	if (idx < 0) return

	if (idx === 0) {
		// ① 根部：底座必须是三种水冰之一
		var gid = ''
		try { gid = blockIdOf(level.getBlockState(pos.below())) } catch (e) { return }
		if (MOONDEW_GROUND[gid] !== true) {
			moondewWither(level, pos)
			return
		}
	} else {
		// ② 上段：必须紧贴着下一段，单独悬空的茎直接清掉
		var bid = ''
		try { bid = blockIdOf(level.getBlockState(pos.below())) } catch (e) { return }
		if (bid !== MOONDEW_SEGS[idx - 1]) {
			try { level.removeBlock(pos, false) } catch (e) { }
			return
		}
		return
	}

	// ③ 生长：只从根部算，逐阶 0→1→2→3
	var age = moondewAgeOf(st)
	if (age < 0 || age >= 3) return
	if (Math.random() > MOONDEW_GROW_CHANCE) return

	var next = age + 1
	var curH = MOONDEW_HEIGHT[age]
	var nextH = MOONDEW_HEIGHT[next]
	for (var k = curH; k < nextH; k++) {
		var above = null
		try { above = level.getBlockState(pos.above(k)) } catch (e) { return }
		if (above == null || !above.isAir()) return   // 上面被挡，这次不长
	}
	for (var m = 0; m < nextH; m++) {
		var blk = blockById(MOONDEW_SEGS[m])
		if (blk == null) return
		var ns = moondewStateAged(blk, next)
		if (ns == null) return
		try { level.setBlock(pos.above(m), ns, 3) } catch (e) { }
	}
}

function isPitcherTop(state) {
	return state != null && blockIdOf(state) === PITCHER_TOP_ID
}

function isPitcherBottom(state) {
	return state != null && blockIdOf(state) === PITCHER_BOTTOM_ID
}

function isClosed(state) {
	if (state == null || !state.hasProperty(CLOSED)) return false
	// 不能用 if(state.getValue(CLOSED)) —— Java Boolean 对象恒真
	return String(state.getValue(CLOSED)) === 'true'
}

// 唯一可靠的改状态入口（见坑 ③）。调用点已保证"当前值 ≠ 目标值"，
// 所以兜底的 cycle() 直接翻面也是对的。
function withClosed(state, closed) {
	if ($BlockStateModifyCallback != null) {
		try {
			return new $BlockStateModifyCallback(state).set(CLOSED, closed).getState()
		} catch (err) { }
	}
	return state.cycle(CLOSED)
}

// 坑 ④：level.dimension 本身就是 ResourceLocation，绝对不能加括号
function pitcherKey(level, pos) {
	var dim = '?'
	try {
		dim = String(level.dimension)
	} catch (err) {
		try {
			dim = String(level.kjs$getDimension())
		} catch (err2) { }
	}
	return dim + '@' + pos.asLong()
}

function playAt(level, pos, sound, volume, pitch) {
	try {
		level.playSound(null, pos.getX() + 0.5, pos.getY() + 0.4, pos.getZ() + 0.5,
			sound, $SoundSource.BLOCKS, volume, pitch)
	} catch (err) { }
}

function shutPitcher(level, pos, state) {
	var up = pos.above()
	var upState = level.getBlockState(up)
	level.setBlock(pos, withClosed(state, true), 3)
	if (isPitcherTop(upState)) {
		level.setBlock(up, withClosed(upState, true), 3)
	}
	playAt(level, pos, $SoundEvents.SHULKER_BOX_CLOSE, 1.0, 1.45)
}

function openPitcher(level, pos) {
	try {
		if (!level.isLoaded(pos)) return
		closedAt.delete(pitcherKey(level, pos))
		var state = level.getBlockState(pos)
		if (!isClosed(state)) return
		level.setBlock(pos, withClosed(state, false), 3)
		var up = pos.above()
		var upState = level.getBlockState(up)
		if (isPitcherTop(upState) && isClosed(upState)) {
			level.setBlock(up, withClosed(upState, false), 3)
			playAt(level, up, $SoundEvents.SHULKER_BOX_OPEN, 0.7, 1.5)
		}
	} catch (err) {
		console.info('[植被] 张开冰瓮草失败: ' + err)
	}
}

// 定时张开（第三层保障）；主保障在 server_scripts 的 tick 复原队列里
var scheduleWarned = false
function scheduleReopen(level, pos) {
	var reopen = () => openPitcher(level, pos)
	var dur = $TickDuration != null ? $TickDuration.of(REOPEN_TICKS) : REOPEN_TICKS
	// kjs$scheduleInTicks 只在 MinecraftServer 上（Level 上没有！见 MinecraftServerKJS），
	// Rhino 剥掉 kjs$ 前缀 → 直接写 scheduleInTicks
	var server = null
	try {
		server = level.getServer()
	} catch (err) { }
	if (server != null) {
		try {
			server.scheduleInTicks(dur, reopen)
			return
		} catch (err) { }
		try {
			server.kjs$scheduleInTicks(dur, reopen)
			return
		} catch (err) { }
	}
	if (!scheduleWarned) {
		scheduleWarned = true
		console.info('[植被] 定时调度不可用，冰瓮草改由 tick 复原队列/随机刻张开')
	}
}

// 整株冰瓮草的统一处理：basePos 永远是**下段**坐标
// 外面再包一层 try/catch：入口任何一句抛异常都不能让 entityInside 每 tick 刷屏
function handlePitcherSafe(level, basePos, entity) {
	try {
		handlePitcher(level, basePos, entity)
	} catch (err) {
		if (!_dbgPitcherErr) {
			_dbgPitcherErr = true
			console.info('[植被] 冰瓮草回调异常: ' + err)
		}
	}
}

function handlePitcher(level, basePos, entity) {
	if (level == null || basePos == null) return
	if (level.isClientSide()) return
	if (entity == null || entity.isSpectator()) return

	var state = level.getBlockState(basePos)
	if (!isPitcherBottom(state)) return

	var key = pitcherKey(level, basePos)

	// 已经合嘴：站住不走时自己计时张开（不依赖调度器）
	if (isClosed(state)) {
		var t0 = closedAt.get(key)
		if (t0 == null) {
			closedAt.set(key, level.gameTime)
		} else if (Number(level.gameTime) - Number(t0) >= REOPEN_TICKS) {
			openPitcher(level, basePos)
		}
		return
	}

	// 合嘴
	try {
		shutPitcher(level, basePos, state)
	} catch (err) {
		console.info('[植被] 合嘴失败: ' + err)
	}
	closedAt.set(key, level.gameTime)

	// 咬：伤害 + 拖住脚（各自隔离，互不连累）
	var hurtOk = false
	try {
		hurtOk = dealDamage(entity, BITE_DAMAGE, level)
	} catch (err) {
		console.info('[植被] 咬人异常: ' + err)
	}
	try {
		entity.addEffect(new $MobEffectInstance($MobEffects.MOVEMENT_SLOWDOWN, BITE_SLOW_TICKS, 0))
	} catch (err) { }

	if (!_dbgBite) {
		_dbgBite = true
		var cr = false
		try {
			cr = entity.isCreative()
		} catch (err2) { }
		console.info('[植被] 冰瓮草咬中 ' + whoOf(entity) + ' 伤害=' + BITE_DAMAGE +
			' 生效=' + hurtOk + ' 通道=' + _dmgPath + ' 创造/无敌=' + cr)
	}

	scheduleReopen(level, basePos)
}

// ── 晶棘草：扎人（整段包 try/catch，出错只打一条日志，不刷屏也不静默失效）──
function handleThistle(e) {
	try {
		var level = e.level
		if (level == null || level.isClientSide()) return
		var entity = e.entity
		if (entity == null || entity.isSpectator()) return

		// key 只用来限速，算不出来也不影响扎人
		var key = null
		try {
			key = pitcherKey(level, e.pos) + '#' + String(entity.uuid)
		} catch (err) { }
		if (key != null) {
			var last = thistleHitAt.get(key)
			if (last != null && Number(level.gameTime) - Number(last) < THISTLE_COOLDOWN) return
			thistleHitAt.set(key, level.gameTime)
		}

		var hurtOk = false
		try {
			hurtOk = dealDamage(entity, THISTLE_DAMAGE, level)
		} catch (err) {
			console.info('[植被] 扎人异常: ' + err)
		}
		if (!_dbgThistle) {
			_dbgThistle = true
			var cr = '?'
			try {
				cr = String(entity.isCreative())
			} catch (err2) { }
			console.info('[植被] 晶棘草扎中 ' + whoOf(entity) + ' 伤害=' + THISTLE_DAMAGE +
				' 生效=' + hurtOk + ' 通道=' + _dmgPath + ' 创造/无敌=' + cr)
		}
	} catch (err) {
		if (!_dbgThistleErr) {
			_dbgThistleErr = true
			console.info('[植被] 晶棘草回调异常: ' + err)
		}
	}
}

StartupEvents.registry('block', event => {

	// ── 凝霜苔：贴地薄板 ─────────────────────────────
	event.create('frost_moss')
		.texture('kubejs:block/frost_moss')
		.texture('particle', 'kubejs:block/frost_moss')
		.hardness(0.15)
		.resistance(0.15)
		.soundType('grass')
		.noCollision()
		.notSolid()

	// ── 晶棘草：冰晶刺丛（扎人）─────────────────────
	event.create('rime_thistle')
		.texture('kubejs:block/rime_thistle')
		.texture('particle', 'kubejs:block/rime_thistle')
		.hardness(0.0)
		.resistance(0.0)
		.soundType('glass')
		.noCollision()
		.notSolid()
		.entityInside(e => handleThistle(e))

	// ── 冰瓮草：tall 两格（上下段都挂判定，见坑 ⑦）───
	event.create('frost_pitcher_bottom')
		.texture('kubejs:block/frost_pitcher_bottom')
		.texture('particle', 'kubejs:block/frost_pitcher_bottom')
		.hardness(0.25)
		.resistance(0.25)
		.soundType('glass')
		.noCollision()
		.notSolid()
		.property(CLOSED)
		.defaultState(s => s.set(CLOSED, false))
		.entityInside(e => handlePitcherSafe(e.level, e.pos, e.entity))
		// 兜底：玩家走开后靠随机刻把合嘴的植株张开
		.randomTick(e => {
			try {
				if (isClosed(e.block.blockState)) openPitcher(e.level, e.block.pos)
			} catch (err) { }
		})

	event.create('frost_pitcher_top')
		.texture('kubejs:block/frost_pitcher_top')
		.texture('particle', 'kubejs:block/frost_pitcher_top')
		.hardness(0.25)
		.resistance(0.25)
		.soundType('glass')
		.noCollision()
		.notSolid()
		.property(CLOSED)
		.defaultState(s => s.set(CLOSED, false))
		// 上段触发时换算到下面那一格（下段才是主体）
		.entityInside(e => handlePitcherSafe(e.level, e.pos.below(), e.entity))

	// ── 月露果：4 格高分段植株（seg0 的物品形态就是果实，可吃）──
	event.create('moondew_seg0')
		.texture('kubejs:block/moondew_seg0_a3')
		.texture('particle', 'kubejs:block/moondew_seg0_a3')
		.hardness(0.2)
		.resistance(0.2)
		.soundType('grass')
		.noCollision()
		.notSolid()
		.property(AGE)
		.defaultState(s => {
			try { s.set(AGE, 3) } catch (err) { }
		})
		// 玩家放置（果实当种子用）时一律落在 age0：防止"放下去就是成熟株"绕过生长。
		// worldgen 走 block_column 里显式的 Properties.age，不经过这里，四阶段混合不受影响。
		.placementState(s => {
			try { s.set(AGE, 0) } catch (err) { }
		})
		// 随机刻：校验底座 + 逐阶生长（月露果只认三种水冰）
		.randomTick(e => {
			try {
				moondewTick(e.level, e.block.pos)
			} catch (err) {
				if (!_dbgGrowErr) {
					_dbgGrowErr = true
					console.info('[植被] 月露果随机刻异常: ' + err)
				}
			}
		})
		// 果实：饱食度/饱和度与西瓜片一致（nutrition 2 / saturationModifier 0.3）
		// BlockItem 带食物属性 = 原版甜浆果那条路：对着方块右键是放置，空手右键是吃
		.item(it => it.food(2, 0.3))

	event.create('moondew_seg1')
		.texture('kubejs:block/moondew_seg1_a3')
		.texture('particle', 'kubejs:block/moondew_seg1_a3')
		.hardness(0.2)
		.resistance(0.2)
		.soundType('grass')
		.noCollision()
		.notSolid()
		.property(AGE)
		.defaultState(s => {
			try { s.set(AGE, 3) } catch (err) { }
		})
		// 随机刻：校验底座 + 逐阶生长（月露果只认三种水冰）
		.randomTick(e => {
			try {
				moondewTick(e.level, e.block.pos)
			} catch (err) {
				if (!_dbgGrowErr) {
					_dbgGrowErr = true
					console.info('[植被] 月露果随机刻异常: ' + err)
				}
			}
		})

	event.create('moondew_seg2')
		.texture('kubejs:block/moondew_seg2_a3')
		.texture('particle', 'kubejs:block/moondew_seg2_a3')
		.hardness(0.2)
		.resistance(0.2)
		.soundType('grass')
		.noCollision()
		.notSolid()
		.property(AGE)
		.defaultState(s => {
			try { s.set(AGE, 3) } catch (err) { }
		})
		// 随机刻：校验底座 + 逐阶生长（月露果只认三种水冰）
		.randomTick(e => {
			try {
				moondewTick(e.level, e.block.pos)
			} catch (err) {
				if (!_dbgGrowErr) {
					_dbgGrowErr = true
					console.info('[植被] 月露果随机刻异常: ' + err)
				}
			}
		})

	event.create('moondew_seg3')
		.texture('kubejs:block/moondew_seg3_a3')
		.texture('particle', 'kubejs:block/moondew_seg3_a3')
		.hardness(0.2)
		.resistance(0.2)
		.soundType('grass')
		.noCollision()
		.notSolid()
		.property(AGE)
		.defaultState(s => {
			try { s.set(AGE, 3) } catch (err) { }
		})
		// 随机刻：校验底座 + 逐阶生长（月露果只认三种水冰）
		.randomTick(e => {
			try {
				moondewTick(e.level, e.block.pos)
			} catch (err) {
				if (!_dbgGrowErr) {
					_dbgGrowErr = true
					console.info('[植被] 月露果随机刻异常: ' + err)
				}
			}
		})
})

// ── 月露果种子：破坏月露果时与果实一起掉落 ─────────
StartupEvents.registry('item', event => {
	event.create('moondew_seed')
		.texture('kubejs:item/moondew_seed')
})
