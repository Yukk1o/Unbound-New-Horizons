// ============================================================
// 精英现代化机器外壳 + 钛板 · 配方（server，/reload 热更新）
//   2026-12-06 用户拍板：
//     · 钛板只走【板材辊压机】：1 钛锭 + 板模具 → 2 钛板（模具进+出净零）
//       —— 不开放 IE 冲压机与工作台锤压路线
//     · 精英外壳走【基础装配机 unbound:assembling】：
//       钛板×4 + 聚乙烯片×2 + 液态焊锡 10mB → 1 个（120t / 32FE·t）
//
//   ⚠ 钛板是 startup 注册的新物品（kubejs:titanium_plate），需完整重启后才存在；
//     本条脚本在物品存在后才有效，缺物品时 event.custom 会报 unknown item。
//   ⚠ 辊压机配方的 tick_time/fe 遵循 unbound_plate_roller.js 的超频预补偿：
//     1 个能量口 = 时长×½、功率×2，所以这里写 320t / 14 FE·t（结算回 8 秒 / 28）。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	// ---------------- ① 钛板 · 板材辊压机 ----------------
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:plate_roller',
		tick_time: 320,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/titanium' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'immersiveengineering:mold_plate' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:titanium_plate', count: 2 } },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'immersiveengineering:mold_plate', count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})
	console.info('[钛板] 辊压机：1 钛锭 + 板模具 → 2 钛板（320t / 14 FE·t，模具不消耗）')

	// ---------------- ② 精英现代化机器外壳 · 基础装配机 ----------------
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 120,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: 'kubejs:titanium_plate', count: 4 } },
				{ content: { item: 'kubejs:polyethylene_sheet', count: 2 } },
				{ content: { item: 'mekanism:advanced_universal_cable', count: 2 } }
			],
			fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 10 } }],
			forge_energy: [{ content: 32, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:elite_machine_casing', count: 1 } }]
		}
	}, 'unbound:assembling/elite_machine_casing')
	console.info('[精英外壳] 基础装配机：钛板×4 + 聚乙烯片×2 + 焊锡10mB → 1 个（120t / 32FE·t）')
})
