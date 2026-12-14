// ============================================================
// 移动电池 · 装配机配方（2026-12-13 用户定稿）
//   产物均为【没电状态】电池（默认 Energy=0），与电动工具一致；
//   满电款只在创造栏给，不参与合成。
//
//   ① 小型移动电池 new_horizoncore:small_mobile_battery
//      6 铅粉(#c:dusts/lead) + 2 现代化合金板(kubejs:composite_alloy_plate)
//      + 2 线束(unbound:wiring) + 2 红石粉(#c:dusts/redstone)
//      + 液态焊锡 10mB → ×1
//      机器：基础装配机 + 高级装配机（走 UB_ASSEMBLY 双机桥）
//
//   ② 中型移动电池 new_horizoncore:medium_mobile_battery
//      12 铅粉(#c:dusts/lead) + 4 现代化合金板(kubejs:composite_alloy_plate)
//      + 4 超高压线圈(kubejs:uhv_coil) + 2 高级热导线(mekanism:advanced_thermodynamic_conductor)
//      + 液态焊锡 20mB → ×1
//      机器：仅高级装配机 unbound:advanced_assembling
// ============================================================
ServerEvents.recipes(event => {
	const LEAD = 'c:dusts/lead'
	const PLATE = 'kubejs:composite_alloy_plate'      // 现代化多层复合合金材料板
	const WIRING = 'unbound:wiring'                    // 线束
	const REDSTONE = 'c:dusts/redstone'
	const UHV = 'kubejs:uhv_coil'                      // 超高压线圈
	const HCABLE = 'mekanism:advanced_thermodynamic_conductor' // 高级热导线
	const SOLDER = 'kubejs:liquid_solder'

	// ① 小型：基础 + 高级装配机（UB_ASSEMBLY 自动再生成高级机版本）
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 240,
		priority: 0,
		inputs: {
			item: [
				{ content: { tag: LEAD, count: 6 } },        // 铅粉 ×6
				{ content: { item: PLATE, count: 2 } },      // 现代化合金板 ×2
				{ content: { item: WIRING, count: 2 } },     // 线束 ×2
				{ content: { tag: REDSTONE, count: 2 } }     // 红石粉 ×2
			],
			fluid: [
				{ content: { fluid: SOLDER, amount: 10 } }   // 液态焊锡 10mB
			],
			forge_energy: [{ content: 210, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:small_mobile_battery', count: 1 } }]
		}
	}, 'unbound:assembling/small_mobile_battery')

	// ② 中型：仅高级装配机
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 360,
		inputs: {
			item: [
				{ content: { tag: LEAD, count: 12 } },       // 铅粉 ×12
				{ content: { item: PLATE, count: 4 } },      // 现代化合金板 ×4
				{ content: { item: UHV, count: 4 } },        // 超高压线圈 ×4
				{ content: { item: HCABLE, count: 2 } }      // 高级热导线 ×2
			],
			fluid: [
				{ content: { fluid: SOLDER, amount: 20 } }   // 液态焊锡 20mB
			],
			forge_energy: [{ content: 352, perTick: true }]  // 高精度 320×1.1
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:medium_mobile_battery', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/medium_mobile_battery')

	console.info('[移动电池] 配方已注册：小型电池(基础+高级装配机)、中型电池(仅高级装配机)')
})
