// ============================================================
// 基础装配机 本体合成配方（2026-12-05 用户定稿）
//
//   材料（共 9 件，正好铺满 3x3）：
//     1 现代化机器外壳   kubejs:modern_machine_casing
//     1 电路芯片（LTX）  ltxi:t1_circuit
//     2 基础传送带       kubejs:basic_conveyor_belt
//     2 基础机械臂       kubejs:basic_mechanical_arm
//     2 现代化复合材料板 kubejs:composite_alloy_plate
//     1 传感器           kubejs:signal_sensor
//
//   摆法沿用包内机器控制器惯例：
//     顶行 = 复合材料板 + 外壳（盖）+ 复合材料板
//     中行 = 机械臂 + 电路芯片（心）+ 机械臂
//     底行 = 传送带 + 传感器 + 传送带（底座）
//   上下、左右均对称。
//
//   ⚠ 该机器是 jar 侧 Java 原生方块（MBD2），jar 内没有自带工作台配方，
//     这里注册的是唯一获取途径。server 脚本，/reload 即可生效。
// ============================================================
ServerEvents.recipes(event => {
	// 仅清掉可能存在的同名工作台配方；不动 unbound:assembling 类型的那条演示配方
	event.remove({ output: 'unbound:basic_assembler', type: 'minecraft:crafting_shaped' })
	event.remove({ output: 'unbound:basic_assembler', type: 'minecraft:crafting_shapeless' })

	event.shaped('unbound:basic_assembler', [
		'PAP',
		'MCM',
		'BSB'
	], {
		P: 'kubejs:composite_alloy_plate',   // 现代复合材料板 ×2（顶行两侧）
		A: 'kubejs:modern_machine_casing',   // 现代化机器外壳 ×1（顶盖）
		M: 'kubejs:basic_mechanical_arm',    // 基础机械臂 ×2（中行两侧）
		C: '#c:circuits/lv',                // 电路芯片（LTX）×1（正中心）
		B: 'kubejs:basic_conveyor_belt',     // 基础传送带 ×2（底行两侧）
		S: 'kubejs:signal_sensor'            // 传感器 ×1（底部核心）
	}).id('unbound:machine/basic_assembler')

	console.info('[基础装配机] 本体配方已注册：1 外壳 + 1 LTX 电路芯片 + 2 传送带 + 2 机械臂 + 2 复合材料板 + 1 传感器')
})
