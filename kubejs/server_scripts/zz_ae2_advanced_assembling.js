// ============================================================
// AE2 关键部件 · 改走【高级装配机】（2026-12-13 用户定稿）
//   机器：unbound:advanced_assembling
//   物品（7 种）：
//     ① 福鲁伊克斯色ME包层线缆  ae2:fluix_covered_cable
//     ② 福鲁伊克斯色ME智能线缆  ae2:fluix_smart_cable
//     ③ 福鲁伊克斯色ME致密线缆  ae2:fluix_smart_dense_cable
//     ④ 加速卡（ME速度卡）      ae2:speed_card
//     ⑤ ME存储总线              ae2:storage_bus
//     ⑥ ME输入总线              ae2:import_bus
//     ⑦ ME输出总线              ae2:export_bus
//
//   材料替换（用户追加指令）：
//     · 包层线缆：羊毛      → 液态橡胶 10mB (kubejs:liquid_rubber)
//     · 致密线缆：萤石+红石 → 四氟乙烯 10mB (kubejs:tetrafluoroethylene 流体)
//
//   实现：先 remove 该输出的全部原配方（工作台 / 去色 / 其它），
//         再注册高级装配机配方。zz_ 前缀保证最后加载、覆盖在前脚本。
//   时长：线缆 100t；加速卡 150t；总线 200t。功率统一 320 FE/t。
// ============================================================
ServerEvents.recipes(event => {
	const MACHINE = 'unbound:advanced_assembling'
	const FE = 320

	function adv(id, duration, items, fluid, out, count) {
		const inputs = { item: items }
		if (fluid) inputs.fluid = [fluid]
		inputs.forge_energy = [{ content: FE, perTick: true }]
		event.custom({
			type: MACHINE,
			priority: 0,
			duration: duration,
			inputs: inputs,
			outputs: { item: [{ content: { item: out, count: count || 1 } }] }
		}).id(MACHINE + '/ae2_' + id)
	}

	// —— ① 包层线缆：玻璃线缆 + 液态橡胶 10mB（羊毛已去掉）——
	event.remove({ output: 'ae2:fluix_covered_cable' })
	adv('fluix_covered_cable', 100,
		[{ content: { item: 'ae2:fluix_glass_cable', count: 1 } }],
		{ content: { fluid: 'kubejs:liquid_rubber', amount: 10 } },
		'ae2:fluix_covered_cable', 1)

	// —— ② 智能线缆：包层线缆 + 电容器 + 四氟乙烯 5mB（红石+萤石已去掉，用户改定）——
	event.remove({ output: 'ae2:fluix_smart_cable' })
	adv('fluix_smart_cable', 100,
		[
			{ content: { item: 'ae2:fluix_covered_cable', count: 1 } },
			{ content: { item: 'kubejs:capacitor', count: 1 } }
		],
		{ content: { fluid: 'kubejs:tetrafluoroethylene', amount: 5 } },
		'ae2:fluix_smart_cable', 1)

	// —— ③ 致密线缆：致密包层线缆 + 四氟乙烯 10mB（萤石+红石已去掉）——
	event.remove({ output: 'ae2:fluix_smart_dense_cable' })
	adv('fluix_smart_dense_cable', 100,
		[{ content: { item: 'ae2:fluix_covered_dense_cable', count: 1 } }],
		{ content: { fluid: 'kubejs:tetrafluoroethylene', amount: 10 } },
		'ae2:fluix_smart_dense_cable', 1)

	// —— ④ 加速卡：高级卡 + 高级力场发生器 + 福鲁伊克斯珍珠（用户改定）——
	event.remove({ output: 'ae2:speed_card' })
	adv('speed_card', 150,
		[
			{ content: { item: 'ae2:advanced_card', count: 1 } },
			{ content: { item: 'kubejs:advanced_force_field_generator', count: 1 } },
			{ content: { item: 'ae2:fluix_pearl', count: 1 } }
		],
		null, 'ae2:speed_card', 1)

	// —— ⑤ ME存储总线：高级电动活塞×2 + ME接口（2026-12-13 用户改定）——
	event.remove({ output: 'ae2:storage_bus' })
	adv('storage_bus', 200,
		[
			{ content: { item: 'kubejs:advanced_electric_piston', count: 2 } },
			{ content: { tag: 'ae2:interface', count: 1 } }
		],
		null, 'ae2:storage_bus', 1)

	// —— ⑥ ME输入总线：湮灭核心 + 高级电动活塞×2 + 高级传送带（用户改定）——
	event.remove({ output: 'ae2:import_bus' })
	adv('import_bus', 200,
		[
			{ content: { item: 'ae2:annihilation_core', count: 1 } },
			{ content: { item: 'kubejs:advanced_electric_piston', count: 2 } },
			{ content: { item: 'kubejs:advanced_conveyor_belt', count: 1 } }
		],
		null, 'ae2:import_bus', 1)

	// —— ⑦ ME输出总线：高级电动活塞×2 + 成型核心 + 高级传送带（用户改定）——
	event.remove({ output: 'ae2:export_bus' })
	adv('export_bus', 200,
		[
			{ content: { item: 'kubejs:advanced_electric_piston', count: 2 } },
			{ content: { item: 'ae2:formation_core', count: 1 } },
			{ content: { item: 'kubejs:advanced_conveyor_belt', count: 1 } }
		],
		null, 'ae2:export_bus', 1)

	// —— ⑧ ME接口 ae2:interface：成型核心 + 破坏核心 + 高级传送带×2 + 高级机械臂 + 液态聚乙烯 10mB ——
	event.remove({ output: 'ae2:interface' })
	adv('interface', 200,
		[
			{ content: { item: 'ae2:formation_core', count: 1 } },
			{ content: { item: 'ae2:annihilation_core', count: 1 } },
			{ content: { item: 'kubejs:advanced_conveyor_belt', count: 2 } },
			{ content: { item: 'kubejs:advanced_mechanical_arm', count: 1 } }
		],
		{ content: { fluid: 'kubejs:molten_polyethylene', amount: 10 } },
		'ae2:interface', 1)

	// —— ⑨ 4k合成存储器 ae2:4k_crafting_storage：4k ME存储组件 + 高级力场发生器 + 高级电路芯片×2(标签) + 液态聚乙烯 10mB ——
	event.remove({ output: 'ae2:4k_crafting_storage' })
	adv('4k_crafting_storage', 200,
		[
			{ content: { item: 'ae2:cell_component_4k', count: 1 } },
			{ content: { item: 'kubejs:advanced_force_field_generator', count: 1 } },
			{ content: { tag: 'c:circuits/mv', count: 2 } }
		],
		{ content: { fluid: 'kubejs:molten_polyethylene', amount: 10 } },
		'ae2:4k_crafting_storage', 1)

	// —— ⑩ 高级卡 ae2:advanced_card：高级电路芯片(标签) + 钛板×3 + 高级传感器 + 液态聚乙烯 10mB ——
	event.remove({ output: 'ae2:advanced_card' })
	adv('advanced_card', 200,
		[
			{ content: { tag: 'c:circuits/mv', count: 1 } },
			{ content: { item: 'kubejs:titanium_plate', count: 3 } },
			{ content: { item: 'kubejs:advanced_sensor', count: 1 } }
		],
		{ content: { fluid: 'kubejs:molten_polyethylene', amount: 10 } },
		'ae2:advanced_card', 1)

	console.info('[AE2高级装配机] 包层/智能/致密线缆 + 加速卡/高级卡 + 存储/输入/输出总线 + ME接口 + 4k合成存储器 共10条配方已注册')
})
