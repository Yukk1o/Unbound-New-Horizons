// ============================================================
// T1 货运无人机 / 货运地址卡（2026-12-13 用户定稿）
//   机器：高级装配机 unbound:advanced_assembling
//
//   ① T1 运货无人机 unbound:cargo_drone_light
//      1 离子推进器 + 4 高级电路芯片(#c:circuits/mv 标签) + 1 钛框架
//      + 1 传送核心 + 6 钛板 + 2 力场发生器 + 1 传感器 + 1 发射器
//      + 1 T1变电站电池 + 1B 液态焊锡 → ×1
//      工时 600 tick（30 秒，用户定稿）；9 物品槽刚好用满 + 独立流体槽。
//
//   ② 货运地址卡 unbound:freight_address_card
//      1 高级电路芯片(#c:circuits/mv 标签) + 2 钛板 + 2 航天控制线束
//      + 1 传感器 + 1 发射器 → ×1（用户未指定焊锡/工时，按惯例无焊锡、200t）
//
//   注：力场发生器/传感器/发射器均为【高级版】（2026-12-13 用户改定）：
//       kubejs:advanced_force_field_generator / advanced_sensor / advanced_emitter。
// ============================================================
ServerEvents.recipes(event => {
	// ① T1 运货无人机
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 600,
		inputs: {
			item: [
				{ content: { item: 'new_horizoncore:ion_thruster', count: 1 } },            // 离子推进器 ×1
				{ content: { tag: 'c:circuits/mv', count: 4 } },                           // 高级电路芯片 ×4（标签）
				{ content: { item: 'new_horizoncore:titanium_casing_frame', count: 1 } },   // 钛框架 ×1
				{ content: { item: 'mekanism:teleportation_core', count: 1 } },             // 传送核心 ×1
				{ content: { item: 'kubejs:titanium_plate', count: 6 } },                   // 钛板 ×6
				{ content: { item: 'kubejs:advanced_force_field_generator', count: 2 } },   // 高级力场发生器 ×2
				{ content: { item: 'kubejs:advanced_sensor', count: 1 } },                  // 高级传感器 ×1
				{ content: { item: 'kubejs:advanced_emitter', count: 1 } },                 // 高级发射器 ×1
				{ content: { item: 'new_horizoncore:t1_substation_battery', count: 1 } }    // T1变电站电池 ×1
			],
			fluid: [
				{ content: { fluid: 'kubejs:liquid_solder', amount: 1000 } }                // 液态焊锡 1B = 1000mB
			],
			forge_energy: [{ content: 352, perTick: true }]                                // 高精度 320×1.1
		},
		outputs: {
			item: [{ content: { item: 'unbound:cargo_drone_light', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/cargo_drone_light')

	// ② 货运地址卡（无焊锡）
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 200,
		inputs: {
			item: [
				{ content: { tag: 'c:circuits/mv', count: 1 } },                    // 高级电路芯片 ×1（标签）
				{ content: { item: 'kubejs:titanium_plate', count: 2 } },           // 钛板 ×2
				{ content: { item: 'kubejs:flight_control_harness', count: 2 } },   // 航天控制线束 ×2
				{ content: { item: 'kubejs:advanced_sensor', count: 1 } },          // 高级传感器 ×1
				{ content: { item: 'kubejs:advanced_emitter', count: 1 } }          // 高级发射器 ×1
			],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'unbound:freight_address_card', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/freight_address_card')

	// ③ 下界维度卡：同地址卡 + 下界岩 ×2
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 200,
		inputs: {
			item: [
				{ content: { tag: 'c:circuits/mv', count: 1 } },                    // 高级电路芯片 ×1（标签）
				{ content: { item: 'kubejs:titanium_plate', count: 2 } },           // 钛板 ×2
				{ content: { item: 'kubejs:flight_control_harness', count: 2 } },   // 航天控制线束 ×2
				{ content: { item: 'kubejs:advanced_sensor', count: 1 } },          // 高级传感器 ×1
				{ content: { item: 'kubejs:advanced_emitter', count: 1 } },         // 高级发射器 ×1
				{ content: { item: 'minecraft:netherrack', count: 2 } }             // 下界岩 ×2
			],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'unbound:dim_card_nether', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/dim_card_nether')

	// ④ 末地维度卡：同地址卡 + 末地石 ×2
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 200,
		inputs: {
			item: [
				{ content: { tag: 'c:circuits/mv', count: 1 } },                    // 高级电路芯片 ×1（标签）
				{ content: { item: 'kubejs:titanium_plate', count: 2 } },           // 钛板 ×2
				{ content: { item: 'kubejs:flight_control_harness', count: 2 } },   // 航天控制线束 ×2
				{ content: { item: 'kubejs:advanced_sensor', count: 1 } },          // 高级传感器 ×1
				{ content: { item: 'kubejs:advanced_emitter', count: 1 } },         // 高级发射器 ×1
				{ content: { item: 'minecraft:end_stone', count: 2 } }              // 末地石 ×2
			],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'unbound:dim_card_end', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/dim_card_end')

	console.info('[货运无人机] 高级装配机配方已注册：T1无人机(9物品+焊锡1B/600t) + 货运地址卡(5物品/200t) + 下界/末地维度卡(6物品/200t)')
})
