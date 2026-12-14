// ============================================================
// 新型电路芯片 · 精英电路芯片自动装配机配方（2026-12-12 用户定案）
//   机器：ltxi:auto_fabricator（§9精英电路芯片自动装配机），吃 ltxi:fabricating
//   ⚠ fabricating 只有物品配料（反编译 FabricatingRecipe 确认无流体槽），
//     焊锡用「瓶装焊锡 kubejs:solder_bottle」投入（1瓶=10mB）。
//
//   ① 微型精英集成电路 unbound:micro_elite_circuit
//        SOC电路基板×1 + SOC芯片×1 + 电容器×2 + 电感×2 + 焊锡瓶×1 → 1
//   ② 精英集成电路 unbound:elite_integrated_circuit
//        SOC电路基板×1 + SOC芯片×1 + 集成电路×1 + 电容器×6 + 电感×6 + 焊锡瓶×2 → 1
//
//   能量：沿用精英自动装配机档位公式 548×ticks×复杂度 + 焊锡mB×200。
// ============================================================
ServerEvents.recipes(event => {
	// ① 微型精英集成电路：328608 FE（400t 档）
	event.custom({
		type: 'ltxi:fabricating',
		group: 'elite_chip_auto',
		energy_required: 328608,
		ingredients: [
			{ item: 'kubejs:soc_substrate', count: 1 },
			{ item: 'kubejs:soc_chip', count: 1 },
			{ item: 'kubejs:capacitor', count: 2 },
			{ item: 'kubejs:inductor', count: 2 },
			{ item: 'kubejs:solder_bottle', count: 1 }
		],
		result: { count: 4, id: 'unbound:micro_elite_circuit' }
	}).id('kubejs:fabricating/micro_elite_circuit')

	// ② 精英集成电路：572824 FE（600t 档）
	event.custom({
		type: 'ltxi:fabricating',
		group: 'elite_chip_auto',
		energy_required: 572824,
		ingredients: [
			{ item: 'kubejs:soc_substrate', count: 1 },
			{ item: 'kubejs:soc_chip', count: 1 },
			{ item: 'kubejs:integrated_circuit', count: 1 },
			{ item: 'kubejs:capacitor', count: 6 },
			{ item: 'kubejs:inductor', count: 6 },
			{ item: 'kubejs:solder_bottle', count: 2 }
		],
		result: { count: 2, id: 'unbound:elite_integrated_circuit' }
	}).id('kubejs:fabricating/elite_integrated_circuit')

	console.info('[精英自动装配机] 新增：微型精英集成电路 / 精英集成电路（焊锡走瓶装）')
})
