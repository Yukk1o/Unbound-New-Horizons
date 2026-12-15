// ============================================================
// 水冰采集器 new_horizoncore:water_ice_harvester —— 高级装配机配方
//                                              2026-12-15 用户定稿
//
//   缺口：单方块 MBD2 机器，产出由环境驱动（月球冷陷群系 + 下方水冰 + 248FE/t），
//   不接 MBD2 配方系统 → 此前无任何产出配方，JEI 里查不到本体。
//
//   定位（源码 WaterIceHarvesterMachine 注释）：
//     · 机身五面复用【高级现代化机器外壳】kubejs:elite_machine_casing
//     · 正面钻头观察窗 + 底部钻头洞 → 高级机械臂 / 电动马达 / 传感器体现钻探机构
//     · 高级装配机 unbound:advanced_assembling + 焊锡 + 高级电路（与同档机器一致）
//
//   摆法（对称）：
//     高级外壳×4（四角）+ 中心高级电路 + 上下高级复合板... 由装配机槽承载，不人工摆。
//   用量核对：9 物品输入（高级装配机上限 9）+ 焊锡流体 1 槽。
//
//   ⚠ Rhino 禁 const/let，一律 var；id 显式给。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var ECASE = 'kubejs:elite_machine_casing'             // 高级现代化机器外壳（机身五面）
	var PLATE = 'kubejs:titanium_plate'                   // 钛板（钻探结构）
	var MOTOR = 'kubejs:advanced_electric_motor'          // 高级马达（钻头驱动）
	var ARM = 'kubejs:advanced_mechanical_arm'            // 高级机械臂（钻探进给）
	var SENSOR = 'kubejs:advanced_sensor'                 // 高级传感器（冰层探测）
	var PUMP = 'kubejs:advanced_electric_pump'            // 高级泵（冰屑抽吸）
	var CIRC = '#c:circuits/mv'                           // 高级电路芯片
	var SOLDER = 'kubejs:liquid_solder'                   // 液态焊锡

	event.custom({
		type: 'unbound:advanced_assembling',
		duration: 400,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: ECASE, count: 4 } },
				{ content: { item: PLATE, count: 4 } },
				{ content: { item: MOTOR, count: 2 } },
				{ content: { item: ARM, count: 1 } },
				{ content: { item: SENSOR, count: 1 } },
				{ content: { item: PUMP, count: 1 } },
				{ content: { tag: 'c:circuits/mv', count: 2 } }
			],
			fluid: [{ content: { fluid: SOLDER, amount: 50 } }],
			forge_energy: [{ content: 352, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:water_ice_harvester', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/water_ice_harvester')

	console.info('[水冰采集器] 高级装配机配方已注册：高级外壳×4 + 钛板×4 + 高级马达×2 + 机械臂/传感器/泵 + 高级电路×2 + 焊锡50mB（400t/352FE·t）')
})
