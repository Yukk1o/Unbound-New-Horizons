// ============================================================
// 焊锡材料链（2026-12-05）
//
//   化学成分 unbound:solder（焊锡）    ← jar 侧注册，见 registry/ModChemicals.java
//   流体形态 kubejs:liquid_solder     ← 液态焊锡，见 startup_scripts/unbound_fluids.js
//
//   ① 化学反应釜（unboundmm:chem_reactor）：
//        c:ingots/lead ×1 + c:ingots/tin ×1 → 焊锡 100mB
//        铅锡系低温焊料（锡铅共熔），两种金属在釜里熔在一起即可，不再引入新料。
//   ② 旋转冷凝器（mekanism:rotary）：
//        焊锡(chemical) ↔ 液态焊锡(fluid)，1mB 对 1mB，与氟气/四氟乙烯同规格。
//        字段铁律：输入侧 chemical_input 用 chemical、fluid_input 用 fluid；
//                  输出侧 chemical_output / fluid_output 用 id。写错则加载期静默失效。
//
//   ⚠ 一条 mekanism:rotary 配方本身即双向（chemical→fluid 与 fluid→chemical 同时成立），
//     与原生 rotary 一致；两个方向都是 1:1，不会产生任何复制/刷料。
//   ⚠ MMCR 的 chemical 输出条目必须写 io: 'output'（详见 zz_unbound_chem_infuser_to_mmcr.js）。
// ============================================================
ServerEvents.recipes(event => {

	// ① 反应釜：铅锭 + 锡锭 → 焊锡
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/lead' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/tin' }, count: 1 },
			{ type: 'mekanism:chemical', io: 'output', id: 'unbound:solder', amount: 100 },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		]).id('unbound:mmcr/chem_reactor/solder')

	// ② 旋转冷凝器：焊锡 ↔ 液态焊锡（双向）
	event.custom({
		type: 'mekanism:rotary',
		chemical_input: { amount: 1, chemical: 'unbound:solder' },
		chemical_output: { amount: 1, id: 'unbound:solder' },
		fluid_input: { amount: 1, fluid: 'kubejs:liquid_solder' },
		fluid_output: { amount: 1, id: 'kubejs:liquid_solder' }
	}).id('unbound:mek/rotary/liquid_solder')

	console.info('[焊锡] 反应釜 铅+锡→焊锡100mB（10秒/210FE/t）；旋转冷凝器 焊锡↔液态焊锡 1:1')
})
