// ============================================================
// 覆膜绝缘电路切片 → 树脂基板（KubeJS server，/reload 热更新）
//
// 链（2026-11-26 用户定稿）：
//   任意木台阶 --锯木机--> 绝缘电路切片 ×2
//   树脂 ×3 + 绝缘电路切片 ×1 --IE 工程师装配台（元件蓝图）--> 覆膜绝缘电路切片 ×1   ← 唯一来源
//   覆膜绝缘电路切片 --任意合金炉烤制定型--> 树脂基板 ×1
//
// ⚠ 树脂基板原有两条机器配方（IE 冲压机 4 树脂、板材辊压机 2 树脂 + 板模具）
//   已在 unbound_plate_roller.js 中删除；树脂基板现在只有合金炉这一条来源。
// ⚠ 覆膜切片只在装配台合成（用户要求"仅此配方"），这里带 remove 兜底。
// ============================================================
ServerEvents.recipes(event => {
	var SLICE = 'kubejs:insulated_circuit_slice'
	var COATED = 'kubejs:coated_insulated_circuit_slice'
	var BOARD = 'kubejs:resin_board'

	// ---------- 0) 兜底：覆膜切片不允许有别的配方 ----------
	event.remove({ output: COATED })

	// ---------- 1) 覆膜：IE 工程师装配台 · 元件蓝图（唯一来源）----------
	//    树脂×3 + 绝缘电路切片×1 → ×1
	//    与电路基板 / 基础逻辑电路同一张「元件蓝图」，玩家不需要额外蓝图
	if (Platform.mods['immersiveengineering'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ basePredicate: { tag: 'c:resins' }, count: 3 },
				{ item: SLICE }
			],
			result: { id: COATED, count: 1 }
		})
		console.info('[覆膜切片] 工程师装配台（元件蓝图）：树脂×3 + 绝缘切片 → 覆膜绝缘电路切片 ×1')
	}

	// ---------- 2) 烤制定型：EnderIO 合金炉 ----------
	//    覆膜切片×1 → 树脂基板×1（1600 FE，与 EIO 其它板材烘烤同级）
	if (Platform.mods['enderio'] != null || Platform.mods['enderio_evolution'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:alloy_smelting',
			energy: 1600,
			experience: 0.2,
			inputs: [{ count: 1, item: COATED }],
			output: { count: 1, id: BOARD }
		})
		console.info('[覆膜切片] EIO 合金炉：覆膜切片 → 树脂基板 ×1（1600 FE）')
	}

	// ---------- 3) 烤制定型：多方块·电弧合金炉（产出×2，本机一贯倍率）----------
	//    tick_time 200 / 16 FE/t（1 能量口基准速度，与炉内其它配方同标定）
	if (Platform.mods['mmcr'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:arc_alloy_furnace',
			tick_time: 200,
			parallelized: true,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: COATED }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: BOARD, count: 2 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
			]
		})
		console.info('[覆膜切片] 电弧合金炉：覆膜切片 → 树脂基板 ×2（200t / 16 FE/t，可超频）')
	}

	console.info('[覆膜切片] 树脂基板唯一来源：木台阶→切片 →(装配台 3 树脂) 覆膜 →(合金炉) 基板')
})
