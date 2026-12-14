// ============================================================
// 生物质液化：高级旋转冷凝机（unbound:advanced_rotary）
//   2026-12-12 电浆果杂交链前置：MEK 生物质是化学品 mekanism:bio，
//   本配方把它转成 Forge 流体 kubejs:biomass，供园艺机杂交/培育电浆果。
//   格式与 unbound_advanced_rotary.js 的「蒸发 decondense」方向一致：
//     mekanism:bio 化学品 → kubejs:biomass 流体，1:1，486 FE/t。
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 486
	const AMOUNT = 27   // 与现有机表同吞吐（27mB / 17t）
	const DURATION = 17

	event.custom({
		type: 'unbound:advanced_rotary',
		duration: DURATION,
		priority: 0,
		inputs: {
			mek_chemical: [{ content: { chemical: 'mekanism:bio', amount: AMOUNT } }],
			forge_energy: [{ content: FE_PER_TICK, perTick: true }]
		},
		outputs: {
			fluid: [{ content: { fluid: 'kubejs:biomass', amount: AMOUNT } }]
		}
	}).id('kubejs:advanced_rotary/decondense_biomass')

	console.info('[生物质液化] mekanism:bio → kubejs:biomass（高级旋转冷凝器 ' + AMOUNT + 'mB/' + DURATION + 't/' + FE_PER_TICK + 'FE/t）')
})
