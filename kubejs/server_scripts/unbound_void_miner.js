// ============================================================
// 巨构·虚空采矿机（KubeJS server，/reload 热更新）
//   结构（3 宽 × 3 高 × 3 深，控制器嵌在基座正面中央）：
//     z 最里切片：底层 HHH（基座后排）
//     z 中间切片：底层 HHH（基座中排）+ 第 2 层 ' T '（传输软管）、第 3 层 ' P '（压力泵）
//     z 最外切片：底层 HCH（控制器在基座正面中央，与墙面齐平、钻头窗口朝外）
//     H = 虚空机身外壳 或 任意接口（物品入/物品出/能量入）
//   接口：物品输入×1 + 物品输出×1 + 能量输入×1~2，位置任意
//   超频：能量口 1 个 = 基础产能（~50/分钟）；2 个 = 速度×2（~100/分钟）
//   配方标定（格雷式逐口叠加）：recipe tick_time=600，1 口实际 = 600×0.5 = 300t
//     （15 秒/轮）；2 口 = 150t（7.5 秒/轮）
//   耗电（中等）：fe_per_tick 60，1 口实际 60×2 = 120 FE/t
//   配方：5 个维度配方（数据包 JSON，kubejs/data/unboundmm/recipe/void_miner_*.json）
//     按 unbound_planet_minerals.js 的矿物分布分配到各星球维度，
//     维度门控见 startup_scripts/unbound_void_miner.js 的 beforeStart
// ============================================================

MMCREvents.server(event => {
	const api = event.getAPI()

	// 朝向要点（0.1.8 字节码实证 BlockRotator.rotateSouthTo）：
	//   结构以「控制器正面朝南(+z)」为基准，pattern 切片 z 越大 = 越靠控制器正前方（窗口侧）。
	//   机身必须放在控制器【后方】(z 更小的切片)，控制器放在最后一个切片的前排中央 →
	//   窗口朝外、控制器与基座正面齐平（不凸出）。
	event.createStructure('unboundmm:void_miner')
		// z 最小 = 最里侧：基座后排
		.pattern(['HHH',
		          '   ',
		          '   '])
		// z 中间：基座中排 + 中心立柱（传输软管、压力泵）
		.pattern(['HHH',
		          ' T ',
		          ' P '])
		// z 最大 = 最外侧（控制器正前方）：基座前排，控制器嵌在正面中央，钻头窗口朝外
		.pattern(['HCH',
		          '   ',
		          '   '])
		.set('H', api.anyOf(
			api.block('kubejs:void_miner_casing'),
			api.anyOfItemInput(),
			api.anyOfItemOutput(),
			api.anyOfEnergyInput()
		))
		.set('T', api.block('kubejs:transfer_hose'))
		.set('P', api.block('kubejs:pressure_pump'))
		.controller('C')
		.portRequirements(api.portRequirements({
			item_input_bus: 1,
			item_output_bus: 1,
			energy_input_hatch: [1, 2] // 1~2 个能量口 → 2 口即双倍产能
		}))
		.build()
})

ServerEvents.recipes(event => {
	// ========================================================
	// 结构方块 / 控制器合成配方（LT 时期，造价高昂）
	// ========================================================
	// —— 虚空机身外壳：虚空框架×5 + 虚空碎屑×4 → ×2 ——
	event.shaped(Item.of('kubejs:void_miner_casing', 2), ['PVP', 'VVV', 'PVP'], {
		V: 'enderio:void_chassis',
		P: 'unbound:void_pebble'
	})
	// —— 传输软管：黏液球 + 铜管，竖向 ——
	event.shaped(Item.of('kubejs:transfer_hose', 2), ['S', 'C', 'S'], {
		S: 'minecraft:slime_ball',
		C: 'unbound:copper_tube'
	})
	// —— 压力泵：石板钢齿轮 + 铜管 + T1 电路 ——
	event.shaped('kubejs:pressure_pump', ['GCG', 'CTC', 'GCG'], {
		G: 'ltxi:slatesteel_gear',
		C: 'unbound:copper_tube',
		T: '#c:circuits/lv'
	})
	// —— 虚空采矿机控制器（ltxi 装配机，6 配料上限正好用满；造价对标最高档）——
	
})
