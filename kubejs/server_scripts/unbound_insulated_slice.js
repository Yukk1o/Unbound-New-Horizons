// ============================================================
// 绝缘电路切片 insulated_circuit_slice · 锯木机配方（2026-11-26 用户定稿）
//
//   任意木台阶（#minecraft:wooden_slabs）→ 任意锯木机 → 绝缘电路切片 ×2
//   「任意锯木机」在本包 = IE 精准锯木机 + MEK 精准锯木机 + MEK 基础锯木工厂
//   （后两者共用 mekanism:sawing 配方类型，一条配方三处通用）
//
//   物品注册：startup_scripts/unbound_circuit_components.js
//   下游（2026-11-26）：装配台 3 树脂 + 切片 → 覆膜绝缘电路切片 → 合金炉 → 树脂基板
//                       见 server_scripts/unbound_coated_slice.js
//   ⚠ 新物品属 startup 注册，必须完全退出游戏重启（/reload 只热更配方）
// ============================================================
ServerEvents.recipes(event => {
	var OUT = 'kubejs:insulated_circuit_slice'
	var SLABS = 'minecraft:wooden_slabs'   // 覆盖所有木种台阶（含模组木）

	// 兜底清重复
	event.remove({ output: OUT })

	// ① IE 精准锯木机：木台阶 ×1 → 切片 ×2（与 IE 台阶配方同能耗 800）
	event.custom({
		type: 'immersiveengineering:sawmill',
		energy: 800,
		input: { tag: SLABS },
		result: { count: 2, id: OUT },
		secondaryOutputs: [],
		strippingSecondaries: []
	}).id('kubejs:insulated_slice/sawmill_ie')

	// ② MEK 精准锯木机 / 基础锯木工厂：木台阶 ×1 → 切片 ×2
	//    ⚠ mekanism 配方输出只认 {count, id}（写 tag 会 No key id in MapLike）
	event.custom({
		type: 'mekanism:sawing',
		input: { count: 1, tag: SLABS },
		main_output: { count: 2, id: OUT }
	}).id('kubejs:insulated_slice/sawmill_mek')

	console.info('[绝缘切片] IE 锯木机 + MEK 锯木机/锯木工厂：任意木台阶 ×1 → 绝缘电路切片 ×2')
})
