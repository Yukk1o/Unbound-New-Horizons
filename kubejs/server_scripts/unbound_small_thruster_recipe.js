// ============================================================
// 小型火箭推进器 · 基础装配机配方（2026-12-05 用户委托）
//
//   用户要求：参考登月火箭一/二级引擎的配方构成，但【材料不能像它们那么多】
//             同样走【基础装配机】unbound:assembling（液态焊锡焊接）
//
//   参照（unbound_lunar_rocket_parts.js 同类配方）：
//     喷口     nozzle×1 + heat_tile×4 + hull_plate×2 + 复合合金环×2          焊锡 400  30s
//     燃烧室   combustion_chamber×1 + valve×2 + hull_plate×2 + 航天锭×2 + 银螺栓×4  焊锡 400  35s
//     二级引擎 turbopump×1 + 铜齿轮×2 + hull_plate×3 + 航天锭×1 + 线束×1     焊锡 500  45s
//
//   本件（一体化小推力，压送式·无涡轮泵）＝ 4 种物品 / 6 件 + 焊锡 250mB / 25s
//   2026-12-05 追加：一次产出 4 个（一批正好够装一艘载人飞船的 4 角反推组）
//     喷管 + 燃烧室本体来自原版引擎子件（nozzle / combustion_chamber），
//     冷却靠 1 只复合合金环，法兰用 2 颗银螺栓锁；省掉涡轮泵、线束、阀门、
//     隔热瓦与航天锭 —— 逐项对应上面三件里"重"的部分。
//   机器：9 物品槽 / 1 流体罐(32000mB) / 1 输出槽；能量与航天部件链一致 32 FE/t
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 32

	// 防止旧版本残留同名产物配方
	event.remove({ id: 'unbound:assembling/small_rocket_thruster' })

	var ing = [
		{ content: { item: 'unbound:nozzle', count: 1 } },
		{ content: { item: 'unbound:combustion_chamber', count: 1 } },
		{ content: { item: 'kubejs:composite_alloy_ring', count: 1 } },
		{ content: { item: 'kubejs:silver_bolt', count: 2 } }
	]

	try {
		global.UB_ASSEMBLY(event, {
			type: 'unbound:assembling',
			duration: 500,          // 25s（一/二级引擎是 30~45s）
			priority: 0,
			inputs: {
				item: ing,
				fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 250 } }],
				forge_energy: [{ content: FE_PER_TICK, perTick: true }]
			},
			outputs: { item: [{ content: { item: 'kubejs:small_rocket_thruster', count: 4 } }] }
		}, 'unbound:assembling/small_rocket_thruster')
		console.info('[小型火箭推进器] 装配机配方已注册：喷管×1 + 燃烧室×1 + 复合合金环×1 + 银螺栓×2 + 焊锡 250mB / 25s → 4 个')
	} catch (e) {
		console.error('[小型火箭推进器] 配方注册失败：' + e)
	}
})
