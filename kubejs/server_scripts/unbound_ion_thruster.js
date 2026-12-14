// ============================================================
// 离子推进器（2026-12-13 用户定稿）
//   物品：new_horizoncore:ion_thruster（COREMOD 注册，挂 unbound:devices「UNBOUND-新视野：设备」页）
//   机器：高级装配机 unbound:advanced_assembling
//   配方：UNBOUND 喷管×1 + 航天控制线束×4 + 高级力场发生器×4
//         + 钛板×8 + 高级发射器×2 + 液态焊锡 1B(1000mB) → 离子推进器×1
//   工时：600 tick（30 秒，用户定稿）；功率 352 FE/t（高精度 320×1.1）
//   —— 只走高级装配机，不注册基础机（用户明确"走高级装配机"）。
// ============================================================
ServerEvents.recipes(event => {
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 600,
		inputs: {
			item: [
				{ content: { item: 'unbound:nozzle', count: 1 } },              // UNBOUND 喷管 ×1
				{ content: { item: 'kubejs:flight_control_harness', count: 4 } }, // 航天控制线束 ×4
				{ content: { item: 'kubejs:advanced_force_field_generator', count: 4 } }, // 高级力场发生器 ×4
				{ content: { item: 'kubejs:titanium_plate', count: 8 } },        // 钛板 ×8
				{ content: { item: 'kubejs:advanced_emitter', count: 2 } }       // 高级发射器 ×2
			],
			fluid: [
				{ content: { fluid: 'kubejs:liquid_solder', amount: 1000 } }     // 液态焊锡 1B = 1000mB
			],
			forge_energy: [{ content: 352, perTick: true }]                     // 高精度 320×1.1
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:ion_thruster', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/ion_thruster')

	console.info('[离子推进器] 高级装配机配方已注册：喷管1+线束4+力场发生器4+钛板8+发射器2+焊锡1B → 离子推进器（600t/352FE/t）')
})
