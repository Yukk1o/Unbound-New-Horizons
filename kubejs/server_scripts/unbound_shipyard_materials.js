// ============================================================
// 船坞本体件：换材料 + 只允许「巨构·装配厂」生产
//
// 2026-11-24 用户定案：
//   1) 材料替换（不动船坞任何功能逻辑）
//        电路板 unbound:circuit_board  → kubejs:deep_space_collab_circuit
//        蒙皮板 unbound:hull_plate     → kubejs:deep_space_honeycomb_ingot
//   2) 工作台配方全部删除，改由巨构·装配厂（mmcr assembly_foundry）装配
//        —— 用户：只允许最大号的装配厂装配
//
// 覆盖 4 种物品（原版配方见 unbound_pack data/unbound/recipe/*.json）：
//   1) shipyard_console_space / _rift / _vent（三变体 → 同一产物）
//        原 GAG / CHC / PWP (C=circuit_board, P=hull_plate)
//   2) shipyard_slip   原 PPP / SGS / SSS，产出 8
//   3) shipyard_crane  原 IYI / I I / IGI，产出 2
//   4) station_kit_shipyard  原 FCF / SYS / FHF
//
// 设计闭环：深空材料做不出来 → 船坞做不出来；
//           而这些东西只能在装配厂装配 → 必须先有巨构·装配厂
//
// ⚠ 依赖 startup_scripts/unbound_deep_space.js 注册的两个物品：
//    必须先重启游戏让物品存在，再 /reload 本脚本，否则配方引用未知物品
// ⚠ Rhino：块内不用 const/let（/reload 会 redeclaration）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var CHIP = 'kubejs:deep_space_collab_circuit'
	var INGOT = 'kubejs:deep_space_honeycomb_ingot'

	// 装配厂配方助手：items = [[物品id, 数量], ...]
	var foundry = function (items, outId, outCount, tickTime) {
		var req = []
		for (var i = 0; i < items.length; i++) {
			req.push({
				type: 'minecraft:item', io: 'input',
				item: { item: items[i][0] },
				count: items[i][1]
			})
		}
		req.push({ type: 'minecraft:item', io: 'output', stack: { id: outId, count: outCount } })
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:assembly_foundry',
			tick_time: tickTime,
			parallelized: true,
			requirements: req
		})
	}

	// ---- 1) 船坞控制台：三个维度变体，产出同一个 unbound:shipyard_console ----
	event.remove({ output: 'unbound:shipyard_console' })

	var CONSOLE_BASE = [
		['unbound:optical_glass', 2],
		['unbound:avionics', 1],
		[CHIP, 1],
		['unbound:wiring', 2],
		[INGOT, 2]
	]
	// 心脏材料三选一：空间=暮光核心 / 裂隙=蜂王浆 / 深渊=巨人骨髓
	;[['unbound:twilight_core'], ['unbound:queen_jelly'], ['unbound:giant_marrow']].forEach(function (h) {
		var list = CONSOLE_BASE.slice()
		list.push([h[0], 1])
		foundry(list, 'unbound:shipyard_console', 1, 400)
	})

	// ---- 2) 船台板（原 3 蒙皮板 → 3 个深空锭，产出仍 8）----
	event.remove({ output: 'unbound:shipyard_slip' })
	foundry([
		[INGOT, 3],
		['minecraft:smooth_stone', 5],
		['minecraft:glowstone_dust', 1]
	], 'unbound:shipyard_slip', 8, 240)

	// ---- 3) 塔吊节段（原铁锭×6 + 黄染料 + 铜齿轮 → 2）----
	event.remove({ output: 'unbound:shipyard_crane' })
	foundry([
		['minecraft:iron_ingot', 6],
		['minecraft:yellow_dye', 1],
		['unbound:copper_gear', 1]
	], 'unbound:shipyard_crane', 2, 200)

	// ---- 4) 空间站船坞套件（原 2 蒙皮板 → 2 深空锭）----
	event.remove({ output: 'unbound:station_kit_shipyard' })
	foundry([
		['unbound:ship_frame', 4],
		['unbound:shipyard_crane', 1],
		['unbound:shipyard_slip', 2],
		['unbound:shipyard_console', 1],
		[INGOT, 1]
	], 'unbound:station_kit_shipyard', 1, 400)

	console.info('[船坞材料] 控制台×3 / 船台板 / 塔吊 / 船坞套件：工作台配方已删，改为巨构·装配厂装配（电路板→深空芯片，蒙皮板→深空锭）')
})
