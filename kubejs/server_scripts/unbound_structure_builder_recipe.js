// ============================================================
// 全局多方块设备生成器 unbound:structure_builder（2026-12-13 用户定稿）
//   机器：高级装配机 unbound:advanced_assembling
//   配方：2 高级电路芯片(#c:circuits/mv 标签) + 4 钛板 + 1 高级发射器
//         + 1 高级力场发生器 + 1 液晶显示面板(kubejs:lcd_panel)
//         + 液态焊锡 250mB → ×1
//   工时：200 tick（用户未指定，按短挂机惯例）；功率 320 FE/t
//   注：发射器/力场发生器按用户近期统一的偏好用高级款 advanced_*。
// ============================================================
ServerEvents.recipes(event => {
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 200,
		inputs: {
			item: [
				{ content: { tag: 'c:circuits/mv', count: 2 } },                            // 高级电路芯片 ×2（标签）
				{ content: { item: 'kubejs:titanium_plate', count: 4 } },                    // 钛板 ×4
				{ content: { item: 'kubejs:advanced_emitter', count: 1 } },                   // 高级发射器 ×1
				{ content: { item: 'kubejs:advanced_force_field_generator', count: 1 } },     // 高级力场发生器 ×1
				{ content: { item: 'kubejs:lcd_panel', count: 1 } }                           // 液晶显示面板 ×1
			],
			fluid: [
				{ content: { fluid: 'kubejs:liquid_solder', amount: 250 } }                   // 液态焊锡 250mB
			],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'unbound:structure_builder', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/structure_builder')

	console.info('[全局多方块设备生成器] 高级装配机配方已注册：高级电路芯片2+钛板4+高级发射器1+高级力场发生器1+液晶面板1+焊锡250mB（200t/320FE/t）')
})
