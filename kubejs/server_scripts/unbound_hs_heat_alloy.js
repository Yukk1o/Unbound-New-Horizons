// ============================================================
// 高强度吸热合金板 / 面板 配方（2026-12-10）
//
//   板（panel）两条路，与 IE 原生板同规格：
//     ① 工作台锤压：3 锭 + IE 锤 → 1 面板（唯一手搓）
//     ② MMCR 辊压机：1 锭 + 板模具（不消耗）→ 2 面板（28 FE/t × 8s 那一档）
//   ⚠ IE 金属冲压机版不在这里写：unbound_plate_roller.js 里有一句
//     remove({type:'immersiveengineering:metal_press'}) 会把同类配方全清空，
//     写在独立脚本里会因加载顺序被连带删掉。
//
//   锭本身来自 HTR：data/unboundmm/recipe/htr_hs_heat_alloy.json
//   （银 4 + 铜 2 + 镍 2 + 钛 2 → 合金锭 4，2400t / 512 FE/t）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var INGOT = 'kubejs:hs_heat_alloy_ingot'
	var PANEL = 'kubejs:hs_heat_alloy_panel'
	var MOLD = 'immersiveengineering:mold_plate'

	// ---- ① 工作台锤压：已按用户要求删除（2026-12-10 二轮）----
	//   面板只能走辊压机，避免「随手一锤就出板」绕过产线
	event.remove({ output: PANEL, type: 'minecraft:crafting_shapeless' })
	event.remove({ output: PANEL, type: 'minecraft:crafting_shaped' })

	// ---- ② MMCR 辊压机：1 锭 + 板模具（净零）→ 2 面板 ----
	event.remove({ type: 'mmcr:machine_recipe', output: PANEL })
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:plate_roller',
		tick_time: 160,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: INGOT }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: MOLD }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: PANEL, count: 2 } },
			{ type: 'minecraft:item', io: 'output', stack: { id: MOLD, count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	}).id('unboundmm:plate_roller/hs_heat_alloy_panel')

	console.info('[高强度吸热合金] 面板配方：锤压 3 锭 + 锤 → 1；辊压 1 锭 + 板模具 → 2')
})
