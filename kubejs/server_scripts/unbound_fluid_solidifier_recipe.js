// ============================================================
// 流体固化机 本体合成配方（2026-12-04 用户定稿）
//
//   材料（共 7 件）：
//     1 现代化机器外壳   kubejs:modern_machine_casing
//     1 基础电动泵       kubejs:basic_electric_pump
//     1 基础化学品储罐   mekanism:basic_chemical_tank
//     1 基础传送带       kubejs:basic_conveyor_belt
//     2 线束             unbound:wiring
//     1 电路芯片（LTX）  ltxi:t1_circuit
//
//   摆法沿用包内机器控制器惯例：芯片居中、外壳顶盖、流体件左右分列、
//   传送带底座、线束上两角。左右对称。
//
//   ⚠ 该机器是 jar 侧 Java 原生方块，jar 内没有自带合成配方，
//     所以这里注册是唯一来源。server 脚本，/reload 即可生效。
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ output: 'unbound:fluid_solidifier' })

	event.shaped('unbound:fluid_solidifier', [
		'WAW',
		'PCT',
		' B '
	], {
		W: 'unbound:wiring',
		A: 'kubejs:modern_machine_casing',
		P: 'kubejs:basic_electric_pump',
		C: '#c:circuits/lv',
		T: 'mekanism:basic_chemical_tank',
		B: 'kubejs:basic_conveyor_belt'
	}).id('unbound:machine/fluid_solidifier')

	console.info('[流体固化机] 本体配方已注册：1 外壳 + 1 电动泵 + 1 化学品储罐 + 1 传送带 + 2 线束 + 1 LTX 电路芯片')
})
