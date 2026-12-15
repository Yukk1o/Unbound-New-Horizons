// ============================================================
// LV 通用接口 ×8 —— 基础装配机配方（2026-12-15 用户定稿）
//
//   缺口：new_horizoncore 的 lv_{item,fluid,energy,chemical}_port_{in,out}
//   8 个方块此前只有多人块结构引用 + 扳手拆除，没有任何产出配方 → JEI 里查不到。
//
//   用户口径（逐条确认）：
//     · 机器 = 基础装配机 unbound:assembling
//     · 用料 = 线束 + 现代化机器外壳 + 高压线圈 + 复合材料板 + 漏斗 等 LV 零件
//     · 不要焊锡、不要电路芯片
//
//   8 条按接口类型区分用料（对称摆法由装配机配方槽承载，无人工摆法）：
//     物品口 in/out = 外壳 + 复合板×4 + 漏斗×2（进/出各一向） + 传送带×2 + 机械臂 + 线束×2
//     流体口 in/out = 外壳 + 复合板×4 + 漏斗×2 + 基础泵×2 + 线束×2
//     能量口 in/out = 外壳 + 复合板×4 + 高压线圈×2 + 线束×4 + 基础马达
//     化学口 in/out = 外壳 + 复合板×4 + 漏斗×2 + 基础泵×2 + 线束×3 + 高压线圈
//
//   ⚠ 全部走 inputs.item / forge_energy，无 fluid（焊锡）、无 circuits 标签。
//   ⚠ Rhino 禁 const/let，一律 var；id 显式给，方便 JEI 反查。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var MCASE = 'kubejs:modern_machine_casing'          // 现代化机器外壳
	var PLATE = 'kubejs:composite_alloy_plate'          // 现代化复合材料板
	var WIRE = 'unbound:wiring'                          // 线束
	var HOPPER = 'minecraft:hopper'                      // 漏斗
	var HVCOIL = 'immersiveengineering:wirecoil_steel'  // 高压线圈
	var BELT = 'kubejs:basic_conveyor_belt'              // 基础传送带
	var ARM = 'kubejs:basic_mechanical_arm'              // 基础机械臂
	var PUMP = 'kubejs:basic_electric_pump'              // 基础电动泵
	var MOTOR = 'kubejs:basic_electric_motor'            // 基础电动马达
	var NS = 'new_horizoncore'

	// 统一登记函数：items 数组 + 工时 + FE/t
	function port(outId, items, duration) {
		var arr = []
		for (var i = 0; i < items.length; i++) {
			arr.push({ content: { item: items[i][0], count: items[i][1] } })
		}
		event.custom({
			type: 'unbound:assembling',
			duration: duration,
			priority: 0,
			inputs: {
				item: arr,
				forge_energy: [{ content: 32, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: NS + ':' + outId, count: 1 } }]
			}
		}).id('unbound:assembling/' + outId)
	}

	// ---- 物品输入 / 输出口 ----
	var itemCommon = [[MCASE, 1], [PLATE, 4], [HOPPER, 2], [BELT, 2], [ARM, 1], [WIRE, 2]]
	port('lv_item_port_in', itemCommon, 160)
	port('lv_item_port_out', itemCommon, 160)

	// ---- 流体输入 / 输出口 ----
	var fluidCommon = [[MCASE, 1], [PLATE, 4], [HOPPER, 2], [PUMP, 2], [WIRE, 2]]
	port('lv_fluid_port_in', fluidCommon, 160)
	port('lv_fluid_port_out', fluidCommon, 160)

	// ---- 能量输入 / 输出口 ----
	var energyCommon = [[MCASE, 1], [PLATE, 4], [HVCOIL, 2], [WIRE, 4], [MOTOR, 1]]
	port('lv_energy_port_in', energyCommon, 180)
	port('lv_energy_port_out', energyCommon, 180)

	// ---- 化学品输入 / 输出口 ----
	var chemCommon = [[MCASE, 1], [PLATE, 4], [HOPPER, 2], [PUMP, 2], [WIRE, 3], [HVCOIL, 1]]
	port('lv_chemical_port_in', chemCommon, 200)
	port('lv_chemical_port_out', chemCommon, 200)

	console.info('[LV接口] 基础装配机配方已注册 ×8：物品/流体/能量/化学品 in+out，现代化外壳+复合板+线束+高压线圈+漏斗，无焊锡无电路')
})
