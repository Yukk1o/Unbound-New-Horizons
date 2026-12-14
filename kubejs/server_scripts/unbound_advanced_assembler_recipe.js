// ============================================================
// 高级装配机 本体合成配方（2026-12-06 用户定稿）
//
//   材料（共 9 件，正好铺满 3x3）：
//     1 高级现代化机器外壳 kubejs:elite_machine_casing
//     1 高级电路芯片（LTX） ltxi:t2_circuit
//     2 高级传送带         kubejs:advanced_conveyor_belt
//     2 高级机械臂         kubejs:advanced_mechanical_arm
//     2 钛板               kubejs:titanium_plate
//     1 高级传感器         kubejs:advanced_sensor
//
//   摆法沿用包内机器控制器惯例：
//     顶行 = 钛板 + 外壳（盖）+ 钛板
//     中行 = 机械臂 + 电路芯片（心）+ 机械臂
//     底行 = 传送带 + 传感器 + 传送带（底座）
//   上下、左右均对称。
//
//   ⚠ 该机器是 jar 侧 Java 原生方块（MBD2），jar 内没有自带工作台配方，
//     这里注册的是唯一获取途径。server 脚本，/reload 即可生效。
// ============================================================
ServerEvents.recipes(event => {
	// 仅清掉可能存在的同名工作台配方；不动 unbound:assembling 类型的那条演示配方
	event.remove({ output: 'unbound:advanced_assembler', type: 'minecraft:crafting_shaped' })
	event.remove({ output: 'unbound:advanced_assembler', type: 'minecraft:crafting_shapeless' })

	event.shaped('unbound:advanced_assembler', [
		'PAP',
		'MCM',
		'BSB'
	], {
		P: 'kubejs:titanium_plate',            // 钛板 ×2（顶行两侧）
		A: 'kubejs:elite_machine_casing',     // 高级现代化机器外壳 ×1（顶盖）
		M: 'kubejs:advanced_mechanical_arm',  // 高级机械臂 ×2（中行两侧）
		C: '#c:circuits/mv',                  // 高级电路芯片（LTX）×1（正中心）
		B: 'kubejs:advanced_conveyor_belt',   // 高级传送带 ×2（底行两侧）
		S: 'kubejs:advanced_sensor'           // 高级传感器 ×1（底部核心）
	}).id('unbound:machine/advanced_assembler')

	console.info('[高级装配机] 本体配方已注册：1 高级外壳 + 1 LTX 高级电路芯片 + 2 高级传送带 + 2 高级机械臂 + 2 钛板 + 1 高级传感器')
})
