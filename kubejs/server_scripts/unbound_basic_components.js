// ============================================================
// 基础组件 6 件 · 合成配方（2026-11-25/28 用户定稿）
//
//   传送带 / 机械臂 / 电动马达 / 电动泵 / 电动活塞 / 基础扇片
//   （物品注册在 startup_scripts/unbound_basic_components.js）
//
//   配方（用户逐条指定；①~⑤ 无序，⑥ 有序）：
//     电动马达 = 高压线圈(IE) ×2 + 复合材料棒 ×1 + 基础热导线缆(MEK) ×2
//     电动活塞 = 电动马达 ×2 + 复合材料板 ×1 + 复合材料棒 ×1 + 高压线圈(IE) ×1
//     电动泵   = 复合材料环 ×2 + 电动马达 ×1 + 复合材料板 ×2 + 复合材料棒 ×1
//     传送带   = 电动马达 ×2 + 皮革 ×3
//     机械臂   = 电动马达 ×1 + 电动活塞 ×2 + 复合材料板 ×3 + 复合材料棒 ×1 + 电路芯片 ×1
//     基础扇片 = 现代复合材料板 ×4（四角）+ 现代复合材料环 ×1（中心）
//
//   元件对照：
//     高压线圈(IE)     immersiveengineering:wirecoil_steel（物品版线圈；不是方块 coil_hv）
//     基础热导线缆     mekanism:basic_thermodynamic_conductor
//     电路芯片       ltxi:t1_circuit
//     皮革             #c:leathers（与 IE 传送带同一标签）
//
//   ⚠ 复合材料棒/环本身只能 IE 冲压机压（见 unbound_plate_roller.js），
//     所以这 5 件的实际门槛 = 材料 → 冲压棒/环 → 组装
// ============================================================
ServerEvents.recipes(event => {
	var MOTOR = 'kubejs:basic_electric_motor'
	var PISTON = 'kubejs:basic_electric_piston'
	var PUMP = 'kubejs:basic_electric_pump'
	var CONVEYOR = 'kubejs:basic_conveyor_belt'
	var ARM = 'kubejs:basic_mechanical_arm'

	var COIL = 'immersiveengineering:wirecoil_steel'          // 高压线圈（物品）
	var HEATCABLE = 'mekanism:basic_thermodynamic_conductor' // 基础热导线缆
	var ROD = 'kubejs:composite_alloy_rod'
	var RING = 'kubejs:composite_alloy_ring'
	var PLATE = 'kubejs:composite_alloy_plate'
	var CIRCUIT = '#c:circuits/lv'                          // 电路芯片

	// 先清掉可能存在的同名产出（保底，避免重复/冲突）
	var ALL_OUT = [MOTOR, PISTON, PUMP, CONVEYOR, ARM, 'kubejs:basic_fan_blade']
	ALL_OUT.forEach(function (id) {
		event.remove({ output: id })
	})

	// ① 基础电动马达
	event.shapeless(Item.of(MOTOR, 1),
		[COIL, COIL, ROD, HEATCABLE, HEATCABLE])
		.id('kubejs:basic_components/motor')

	// ② 基础电动活塞
	event.shapeless(Item.of(PISTON, 1),
		[MOTOR, MOTOR, PLATE, ROD, COIL])
		.id('kubejs:basic_components/piston')

	// ③ 基础电动泵
	event.shapeless(Item.of(PUMP, 1),
		[RING, RING, MOTOR, PLATE, PLATE, ROD])
		.id('kubejs:basic_components/pump')

	// ④ 基础传送带
	event.shapeless(Item.of(CONVEYOR, 1),
		[MOTOR, MOTOR, '#c:leathers', '#c:leathers', '#c:leathers'])
		.id('kubejs:basic_components/conveyor')

	// ⑤ 基础机械臂（8 件，无序上限 9 格）
	event.shapeless(Item.of(ARM, 1),
		[MOTOR, PISTON, PISTON, PLATE, PLATE, PLATE, ROD, CIRCUIT])
		.id('kubejs:basic_components/arm')

	// ⑥ 基础扇片（2026-11-28 用户定稿：四角=现代复合材料板 ×4，中心=现代复合材料环；摆法铁律：四角板材+中心核心）
	event.shaped(Item.of('kubejs:basic_fan_blade', 1), ['P P', ' R ', 'P P'], {
		P: PLATE,
		R: RING
	})
		.id('kubejs:basic_components/fan_blade')

	console.info('[基础组件] 马达/活塞/泵/传送带/机械臂 5 条无序 + 扇片 1 条有序配方已注册')
})
