// ============================================================
// 聚爆压缩机（MBD2 版）· 配方迁移（server，/reload 生效）  2026-12-11
//
//   新配方类型 new_horizoncore:implosion_compressor（Java: ImplosionMachine）。
//   【原值保留】—— 工时（duration）与功率（forge_energy perTick）与
//   MMCR 版完全一致。池内仅此 1 条配方（航天级复合合金材料锭）。
//
//   超频规则（Java ImplosionEvents）：1 个电源口正常运行，第 2 个起
//   每多 1 口 = 时长 ×0.5、功率 ×2（总耗电不变），LV/MV 口合并计数。
//
//   ⚠ 原脚本注释写 80 FE/t，但代码 fe_per_tick 实为 180 —— 按用户
//   「保留原来的工作功率」铁律以代码为准迁移 180，注释属历史遗留。
// ============================================================

ServerEvents.recipes(event => {
	const HTR = 'new_horizoncore:implosion_compressor'
	const IN = (item, count) => ({ content: { item: item, count: count || 1 } })
	const OUT = (item, count) => ({ content: { item: item, count: count || 1 } })

	// ---------- 池内唯一配方：航天级复合合金材料锭 ----------
	//   工业TNT×3 + 强化黑曜石锭 + 高强度铁合金锭 + 板岩钢锭
	//   → 航天级复合合金材料锭 ×1（400t = 20 秒 / 180 FE/t，原值）
	event.custom({
		type: HTR,
		priority: 0,
		duration: 400,
		inputs: {
			item: [
				IN('unbound:industrial_tnt', 3),
				IN('mekanism:ingot_refined_obsidian', 1),
				IN('enderio_evolution:construction_alloy_ingot', 1),
				IN('ltxi:slatesteel_ingot', 1)
			],
			forge_energy: [{ content: 180, perTick: true }]
		},
		outputs: { item: [OUT('kubejs:aerospace_composite_ingot', 1)] }
	}).id('new_horizoncore:implosion_compressor/aerospace_composite_ingot')

	console.info('[聚爆-MBD2] 1 条配方已注册（400t / 180FE/t 原值；第 2 电源口起超频 ×2 速度 ×2 功率/口）')

	// ---------- 主控合成（沿用旧版工作台配方，产出改新主控） ----------
	//   复合板  导线    复合板
	//   TNT     T1电路  铜管
	//   复合板  导线    复合板
	event.shaped('new_horizoncore:implosion_compressor', ['SWS', 'PCT', 'SWS'], {
		S: 'kubejs:composite_alloy_plate',
		W: 'unbound:wiring',
		P: 'minecraft:tnt',
		C: '#c:circuits/lv',
		T: 'unbound:copper_tube'
	}).id('new_horizoncore:implosion_compressor/controller')
	console.info('[聚爆-MBD2] 主控合成：复合材料板×4 + 导线×2 + TNT + T1电路 + 铜管')
})
