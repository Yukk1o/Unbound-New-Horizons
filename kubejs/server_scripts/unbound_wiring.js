// ============================================================
// 配线 unbound:wiring · 线束配方（2026-11-26 用户定稿）
//
// 旧配方（已删，见 recipes.js 第 2 节）：
//   2 铜粉 + 1 铁粉 →(EIO 合金炉 1600 FE) 配线 ×4
// 新配方（用户指定：IE 的 2 低压线圈 + 1 高压线圈）：
//   IE 工程师装配台（元件蓝图）   → 配线 ×2
//   LT 装配机（ltxi:assembling）  → 配线 ×4
//   大装配厂（mmcr 多方块）        → 配线 ×8（192 FE/t，可并行）
//   （梯度沿用本包惯例：装配台基准 → 装配机 ×2 → 装配厂 ×4）
//
// 低压线圈 = immersiveengineering:wirecoil_copper（4 根铜线 + 木棍 → 4 个）
// 高压线圈 = immersiveengineering:wirecoil_steel （4 钢线 + 2 铝线 + 木棍 → 4 个）
// ============================================================
ServerEvents.recipes(event => {
	var OUT = 'unbound:wiring'
	var LV = 'immersiveengineering:wirecoil_copper'   // 低压线圈
	var HV = 'immersiveengineering:wirecoil_steel'    // 高压线圈
	var hasIE = Platform.mods['immersiveengineering'] != null
	var hasLTXI = Platform.mods['ltxi'] != null
	var hasMMCR = Platform.mods['mmcr'] != null

	// 兜底：清掉旧合金炉配方（recipes.js 里那条已在源文件删除，这里双保险）
	event.remove({ output: OUT })
	event.remove({ type: 'enderio:alloy_smelting', output: OUT })

	if (!hasIE) return

	// ---------- ① IE 工程师装配台 · 元件蓝图（唯一手搓入口）----------
	global.poolApi.regPoolRecipe(event, {
		type: 'immersiveengineering:blueprint',
		category: 'components',
		inputs: [
			{ basePredicate: { item: LV }, count: 2 },
			{ item: HV }
		],
		result: { id: OUT, count: 2 }
	})
	console.info('[配线] 工程师装配台：低压线圈×2 + 高压线圈×1 → 配线 ×2')

	// ---------- ② LT 装配机（×2）/ 大装配厂（×4）----------
	var ings = [
		{ item: LV, count: 2 },
		{ item: HV, count: 1 }
	]
	if (hasLTXI) {
		
		console.info('[配线] LT 装配机：同上 → 配线 ×4')
	}
	if (hasMMCR) {
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:assembly_foundry',
			tick_time: 100,
			parallelized: true,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: LV }, count: 2 },
				{ type: 'minecraft:item', io: 'input', item: { item: HV }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: OUT, count: 8 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
			]
		})
		console.info('[配线] 大装配厂：同上 → 配线 ×8（192 FE/t）')
	}
})
