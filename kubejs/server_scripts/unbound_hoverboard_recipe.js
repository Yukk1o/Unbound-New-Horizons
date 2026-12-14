// ============================================================
// HOVERBOARD 悬浮滑板（2026-12-13 用户定稿）
//   物品：hoverboards:hoverboard（hoverboards-neoforge mod，16 染色变体不受影响）
//   机器：高级装配机 unbound:advanced_assembling
//   配方：2 离子推进器 + 8 航天级复合合金材料板(unbound:hull_plate)
//         + 1 高级力场发生器 + 8 高级电动马达 + 4 强化合金
//         + 液态焊锡 20mB → ×1
//   工时：用户未指定，按短挂机惯例 200t；功率 352 FE/t（高精度）
//   —— 同时删除原工作台配方 hoverboards:hoverboard（shaped）。
//   注："强哈合金"按发音/输入理解为 MEK 强化合金 mekanism:alloy_reinforced；
//       "韩信"为"焊锡"笔误（20mB）。
// ============================================================
ServerEvents.recipes(event => {
	// 1) 删除原工作台配方（保留 16 染色变体的染色配方与 hoverboards:hoverboards 标签）
	event.remove({ type: 'minecraft:crafting_shaped', output: 'hoverboards:hoverboard' })

	// 2) 高级装配机新配方
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 200,
		inputs: {
			item: [
				{ content: { item: 'new_horizoncore:ion_thruster', count: 2 } },                  // 离子推进器 ×2
				{ content: { item: 'unbound:hull_plate', count: 8 } },                             // 航天级复合合金材料板 ×8
				{ content: { item: 'kubejs:advanced_force_field_generator', count: 1 } },           // 高级力场发生器 ×1
				{ content: { item: 'kubejs:advanced_electric_motor', count: 8 } },                  // 高级电动马达 ×8
				{ content: { item: 'mekanism:alloy_reinforced', count: 4 } }                        // 强化合金 ×4
			],
			fluid: [
				{ content: { fluid: 'kubejs:liquid_solder', amount: 20 } }                          // 液态焊锡 20mB
			],
			forge_energy: [{ content: 352, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'hoverboards:hoverboard', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/hoverboard')

	console.info('[悬浮滑板] 已删原工作台配方 + 高级装配机新配方：离子推进器2+航天板8+高级力场1+高级马达8+强化合金4+焊锡20mB（200t/352FE/t）')
})
