// ============================================================
// unbound_moon_flora_slow.js — 冷阱群系植被：减速 + 冰瓮草 3 秒复原
// 2026-12-08 v3（根因修复 + 防御式重写）
//
// ── 一、上一版为什么「一点效果都没有」（latest.log 实锤，不是猜） ──────────
//   7755 条：unbound_moon_flora_slow.js#43: Error in 'ServerEvents.tick':
//            TypeError: redeclaration of var p
//   1860 条：startup:unbound_moon_flora.js#195  Error while an entity was inside
//            TypeError: redeclaration of var t0
//    742 条：同上，晶棘草里的 var last
//     16 条：openPitcher 首行 var state
//   首次报错 18:53:55，此后每 tick 一条 → 减速代码从头到尾没跑完过一次。
//
//   根因 = KubeJS 自家 Rhino 的作用域坑，与接口/类过滤/维度写法无关：
//   **`const` / `let` 只要出现在函数或回调体里（不管嵌套多深），第 2 次进入该函数
//   就在入口抛 "redeclaration of var X"，而且整条回调是「中断」不是「跳过」。**
//     · ServerEvents.tick 每秒 20 次 → 第二个 tick 起全炸 → 减速永不生效
//     · entityInside 每 tick 触发 → 冰瓮草第 1 次能咬（第 1 次进入不抛），
//       之后每次都在入口炸 → 不再咬、不再扎、也不再张开
//   项目里 unbound_moon_flora_break.js / unbound_htr_controller_guard.js 早就写了
//   「全部 var（Rhino const 坑）」，这两份植被脚本漏了，现在补齐。
//
// ── 二、本次除了改 var，还做了三件防同类复发的事 ───────────────────
//   ① tick 回调整体拆成「小函数 + 每段各自 try/catch」：任何一句抛异常只影响
//      那一个玩家/那一格，不会让整条 tick 从此死掉（上一版的死法）；
//   ② 冰瓮草复原不再只靠 scheduleInTicks / randomTick，改成 tick 内的到期队列
//      （登记「合嘴的植株 + 到期 tick」，到点就翻回张开）→ 玩家走开也会按时张开；
//   ③ 关键路径打一次性诊断日志（各只打一条，不刷屏），下次冷启动可以直接从
//      latest.log 判断到底走到哪一步、伤害为什么没生效。
//
// ── 三、Java 接口已逐个 javap 核对（1.21.1 client-srg.jar）─────────
//   StateHolder.cycle(Property) ✓ / MinecraftServer.getTickCount() ✓
//   MinecraftServer.kjs$getPlayers() → EntityArrayList ✓ / ServerPlayer.serverLevel() ✓
//   Level.isLoaded / setBlock / playSound(Player,double×3,...) ✓
//   MobEffectInstance(Holder<MobEffect>,int,int,boolean,boolean,boolean) ✓
//   DamageSources.sweetBerryBush() ✓ / LivingEntity.addEffect(MobEffectInstance) ✓
//   MinecraftEnvironmentKJS.kjs$scheduleInTicks(TickDuration, Callback) ✓
//   Block.getStateDefinition() / builtInRegistryHolder() ✓
//
// ⚠ 本文件一律 var，禁止 const / let（顶层也别用）
// ⚠ 与 startup 脚本是两个独立作用域，只能通过世界接口（读写方块状态）配合
// ============================================================
var $MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects')
var $MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
var $SoundEvents = Java.loadClass('net.minecraft.sounds.SoundEvents')
var $SoundSource = Java.loadClass('net.minecraft.sounds.SoundSource')

// 方块 id → 减速等级（amplifier：0 = 减速 I 15%，1 = II 30%，2 = III 45%）
// 晶棘草 III（刺丛缠腿） > 冰瓮草 II（被咬住） > 凝霜苔 / 月露果 I（拖脚）
var PLANT_SLOW = {
	'kubejs:frost_moss': 0,
	'kubejs:rime_thistle': 2,
	'kubejs:frost_pitcher_bottom': 1,
	'kubejs:frost_pitcher_top': 1,
	'kubejs:moondew_seg0': 0,
	'kubejs:moondew_seg1': 0,
	'kubejs:moondew_seg2': 0,
	'kubejs:moondew_seg3': 0
}

var PITCHER_BOTTOM = 'kubejs:frost_pitcher_bottom'
var PITCHER_TOP = 'kubejs:frost_pitcher_top'

var SLOW_TICKS = 20       // 每 tick 刷新，给 1 秒：离开后 1 秒内恢复
var REOPEN_TICKS = 60     // 咬人后 3 秒复原

// 合嘴的冰瓮草：key → [level, 下段 pos, 到期 tick]
var _reopen = {}

// 一次性诊断
var _dbgSlow = false
var _dbgAddFail = false
var _dbgTickFail = false
var _dbgReopen = 0

// ── 小工具（单个 try/catch，任何一步失败都只返回空值）────────────────
function stateAt(level, pos) {
	try {
		return level.getBlockState(pos)
	} catch (e) {
		return null
	}
}

function idOf(state) {
	if (state == null) return ''
	try {
		return String(state.getBlock().builtInRegistryHolder().key().location())
	} catch (e) {
		return ''
	}
}

// closed 属性必须取「方块状态里真正的那个实例」，否则 cycle/setValue 匹配不上
function closedPropOf(state) {
	try {
		return state.getBlock().getStateDefinition().getProperty('closed')
	} catch (e) {
		return null
	}
}

function isStateClosed(state) {
	if (state == null) return false
	var prop = closedPropOf(state)
	if (prop == null) return false
	try {
		return String(state.getValue(prop)) === 'true'
	} catch (e) {
		return false
	}
}

// 只在「当前值 ≠ 目标值」时调用，所以 cycle（翻面）就是对的
function flipClosed(level, pos) {
	try {
		var st = stateAt(level, pos)
		var prop = closedPropOf(st)
		if (prop == null) return false
		level.setBlock(pos, st.cycle(prop), 3)
		return true
	} catch (e) {
		return false
	}
}

function playOpen(level, pos) {
	try {
		level.playSound(null, pos.getX() + 0.5, pos.getY() + 0.4, pos.getZ() + 0.5,
			$SoundEvents.SHULKER_BOX_OPEN, $SoundSource.BLOCKS, 0.7, 1.5)
	} catch (e) { }
}

// 整株张开：basePos 必须是下段
function reopenPitcher(level, basePos) {
	var did = false
	try {
		if (!level.isLoaded(basePos)) return
		if (isStateClosed(stateAt(level, basePos))) {
			did = flipClosed(level, basePos)
			var top = basePos.above()
			if (isStateClosed(stateAt(level, top))) flipClosed(level, top)
		}
	} catch (e) {
		console.info('[植被] 复原异常: ' + e)
	}
	if (did) {
		playOpen(level, basePos)
		if (_dbgReopen < 12) {
			_dbgReopen++
			console.info('[植被] 冰瓮草复原 @' + basePos.getX() + ',' + basePos.getY() + ',' + basePos.getZ())
		}
	}
}

// 单个玩家的减速判定（内部全 try/catch，出错只影响这个玩家这一 tick）
function applySlow(p, now) {
	var lvl = null
	try {
		lvl = p.serverLevel()
	} catch (e) { }
	if (lvl == null) {
		try {
			lvl = p.level()
		} catch (e2) { }
	}
	if (lvl == null) return

	var bp = null
	try {
		bp = p.blockPosition()
	} catch (e) { }
	if (bp == null) return

	var amp = -1
	var hitId = ''

	// 脚下（支撑方块）/ 身体格 / 头顶格：三格都查，1/16 薄板也命中
	for (var dy = -1; dy <= 1; dy++) {
		var here = bp.offset(0, dy, 0)
		var st = stateAt(lvl, here)
		if (st == null) continue
		var id = idOf(st)
		if (id === '') continue

		var a = PLANT_SLOW[id]
		if (a == null) continue
		if (a > amp) {
			amp = a
			hitId = id
		}

		// 冰瓮草：合嘴就登记到复原队列（3 秒后张开，不依赖玩家还站在原地）
		if (id === PITCHER_BOTTOM || id === PITCHER_TOP) {
			try {
				if (isStateClosed(st)) {
					var basePos = id === PITCHER_TOP ? here.below() : here
					var key = String(lvl.dimension) + '@' + basePos.asLong()
					if (_reopen[key] == null) _reopen[key] = [lvl, basePos, now + REOPEN_TICKS]
				}
			} catch (e) { }
		}
	}

	if (amp < 0) return

	try {
		// ambient=false、visible=false：状态栏正常显示图标，脚下不冒药水粒子
		p.addEffect(new $MobEffectInstance($MobEffects.MOVEMENT_SLOWDOWN, SLOW_TICKS, amp, false, false, true))
		if (!_dbgSlow) {
			_dbgSlow = true
			var who = '?'
			var cr = '?'
			try {
				who = String(p.username)
			} catch (e) { }
			try {
				cr = String(p.isCreative())
			} catch (e) { }
			console.info('[植被] 减速生效：' + who + ' 等级=' + (amp + 1) + ' 方块=' + hitId + ' 创造=' + cr)
		}
	} catch (e) {
		if (!_dbgAddFail) {
			_dbgAddFail = true
			console.info('[植被] 加缓慢失败: ' + e)
		}
	}
}

// 到期队列：跟玩家位置无关，到点就张开
function sweepReopen(now) {
	var due = []
	try {
		for (var k in _reopen) {
			var rec = _reopen[k]
			if (rec != null && now >= rec[2]) due.push(k)
		}
	} catch (e) {
		return
	}
	for (var i = 0; i < due.length; i++) {
		var r = _reopen[due[i]]
		if (r == null) {
			delete _reopen[due[i]]
			continue
		}
		// 区块没加载就先等着（不能删条目，否则那株永远合嘴）
		var loaded = false
		try {
			loaded = r[0].isLoaded(r[1])
		} catch (e) {
			loaded = false
		}
		if (!loaded) {
			r[2] = now + 100
			continue
		}
		delete _reopen[due[i]]
		try {
			reopenPitcher(r[0], r[1])
		} catch (e) { }
	}
}

ServerEvents.tick(event => {
	try {
		var server = event.server
		if (server == null) return

		var now = -1
		try {
			now = server.getTickCount()
		} catch (e) { }
		if (now < 0) {
			try {
				now = server.overworld().gameTime
			} catch (e2) {
				return
			}
		}

		var players = null
		try {
			players = server.players
		} catch (e) { }
		if (players == null) {
			try {
				players = server.getPlayerList().getPlayers()
			} catch (e2) { }
		}
		if (players == null) return

		var n = 0
		try {
			n = players.size()
		} catch (e) {
			try {
				n = players.length
			} catch (e2) {
				n = 0
			}
		}

		for (var i = 0; i < n; i++) {
			var p = null
			try {
				p = players.get(i)
			} catch (e) { }
			if (p == null) {
				try {
					p = players[i]
				} catch (e2) { }
			}
			if (p == null) continue
			try {
				if (p.isSpectator()) continue
			} catch (e) { }
			try {
				applySlow(p, now)
			} catch (e) { }
		}

		sweepReopen(now)
	} catch (e) {
		// 整条 tick 只在真出大事时打一次，绝不刷屏
		if (!_dbgTickFail) {
			_dbgTickFail = true
			console.info('[植被] tick 异常: ' + e)
		}
	}
})
