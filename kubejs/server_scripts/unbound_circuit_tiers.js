// ============================================================
// 格雷式阶段芯片阶梯（KubeJS server，/reload 热更新）
//   T1 石板钢（地球）  → T1 电路（见 unbound_circuit_substrate.js）
//   T2 钛锭（月球）    → T2 电路（见 recipes.js 2.14，含 T1 电路前置）
//   T3 铌锭（金星）    → T3 电路  ← 本文件
//   T4 托林合金（土星）→ T4 电路  ← 本文件
//   T5 钽锭（冥王星）  → T5 电路  ← 本文件（首次启用 ltxi 顶配芯片）
//   T6 深渊之锭（虚空）→ 深渊处理核心 kubejs:abyss_circuit ← 本文件（毕业芯片）
//
// 原则：每级芯片 = 上一级芯片 ×N + 本级阶段锭 ×M + 基板/聚合物/红石
//       机器门槛跟着芯片走：辊压机/合金炉=T1、反应釜=T2、装配厂等=T3、机械臂=T4
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['ltxi'] == null) return

	// --------------------------------------------------------
	// 1) T3 电路：铌锭（金星）当门槛，钛退为辅助
	// --------------------------------------------------------
	// 2026-12-05：同上，jar 侧 t3 由移植脚本统一清；精确删 id 会误删 LT_KEEP 补回的那条
	// event.remove({ id: 'ltxi:assembling/t3_circuit' })
	// ⚠ ltxi:assembling 配料上限 6 个（超限报 "List is too long: 7, expected range [1-6]"）
	//   钛锭辅助项已移除，保持 6 配料
	

	// --------------------------------------------------------
	// 2) T4 电路：托林合金锭（土星）当门槛
	// --------------------------------------------------------
	event.remove({ id: 'ltxi:fabricating/t4_circuit' })
	event.custom({
		type: 'ltxi:fabricating',
		energy_required: 20000000,
		group: 'circuits',
		ingredients: [
			{ count: 1, item: 'ltxi:circuit_board' },
			{ count: 2, item: 'ltxi:t3_circuit' },
			{ count: 8, item: 'kubejs:tholin_alloy_ingot' }, // ★ T4 阶段锭
			{ count: 8, item: 'ltxi:titanium_ingot' },
			{ count: 12, item: 'ltxi:slatesteel_ingot' },
			{ count: 16, item: 'ltxi:polymer_ingot' },
			{ count: 8, item: 'ltxi:niobium_ingot' },
			{ count: 32, item: 'minecraft:redstone' },
			{ count: 8, item: 'minecraft:diamond' },
			{ count: 4, item: 'ltxi:chorus_chemical' }
		],
		result: { count: 1, id: 'ltxi:t4_circuit' }
	})

	// --------------------------------------------------------
	// 3) T5 电路：钽锭（冥王星）当门槛 —— ltxi 顶配芯片首次启用
	// --------------------------------------------------------
	event.remove({ id: 'ltxi:fabricating/t5_circuit' })
	event.custom({
		type: 'ltxi:fabricating',
		energy_required: 100000000,
		group: 'circuits',
		ingredients: [
			{ count: 1, item: 'ltxi:circuit_board' },
			{ count: 2, item: 'ltxi:t4_circuit' },
			{ count: 8, item: 'spaceploitation:tantalum_ingot' }, // ★ T5 阶段锭
			{ count: 16, item: 'ltxi:titanium_ingot' },
			{ count: 24, item: 'ltxi:slatesteel_ingot' },
			{ count: 48, item: 'ltxi:polymer_ingot' },
			{ count: 16, item: 'ltxi:niobium_ingot' },
			{ count: 48, item: 'minecraft:redstone' },
			{ count: 12, item: 'minecraft:amethyst_shard' },
			{ count: 8, item: 'ltxi:sculk_chemical' }
		],
		result: { count: 1, id: 'ltxi:t5_circuit' }
	})

	// --------------------------------------------------------
	// 4) T6 毕业芯片：深渊处理核心（T5 电路 + 深渊之锭）
	// --------------------------------------------------------
	event.custom({
		type: 'ltxi:fabricating',
		energy_required: 150000000,
		group: 'circuits',
		ingredients: [
			{ count: 1, item: 'ltxi:circuit_board' },
			{ count: 1, item: 'ltxi:t5_circuit' },
			{ count: 4, item: 'kubejs:abyss_ingot' },      // ★ T6 阶段锭
			{ count: 16, item: 'ltxi:polymer_ingot' },
			{ count: 32, item: 'minecraft:redstone' },
			{ count: 8, item: 'ltxi:sculk_chemical' }
		],
		result: { count: 1, id: 'kubejs:abyss_circuit' }
	})

	// --------------------------------------------------------
	// 5) 阶段锭产物链
	// --------------------------------------------------------
	// 5.1 托林合金锭（T4）：已迁入多方块·电弧合金炉（unboundmm:arc_alloy_furnace）
	//     理由：EIO 单方块合金炉也能做托林 = 绕过中期机器；迁入后电弧合金炉
	//     拥有 T4 阶段锭独家配方（产出×2），"性能比 IE/EIO 强 + 无替代品"成立

	// 5.2 深渊之锭（T6）：虚空碎片 ×4 + 四钛镍铁锭 ×2 + 锇铱锭 ×2 → ×1（装配机）
	

	console.info('[阶段芯片] T3=铌 / T4=托林合金 / T5=钽 / T6=深渊之锭+深渊处理核心 已注册')
})
