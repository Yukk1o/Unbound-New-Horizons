// ============================================================
// 发射台板 unbound:launch_pad —— 配方重制（2026-12-05）
//   原配方 data/unbound/recipe/launch_pad.json：
//     ["PPP","SCS","SSS"]  P=航天板 / S=平滑石头 / C=铜板 → 6 块
//   问题：平滑石头不抗尾焰回烧、不承重；铜板太软、且和本包
//     「火箭链去铜」的定稿冲突。三层结构里没有耐热层、没有减震件。
//
//   新配方（三层承力结构，全部用现有产线的材料）：
//     ["HHH","TRT","BBB"]
//       H = unbound:hull_plate            航天级复合合金材料板 ×3
//           → 顶层承力面板，承受箭体载荷与着陆冲击
//       T = unbound:heat_tile            隔热瓦 ×2
//           → 中层耐热层，抗发动机尾焰回烧（仅 MMCR 电弧合金炉产）
//       R = kubejs:composite_alloy_ring  复合合金环 ×1
//           → 中央减震 / 导流座（IE 冲压机 + 环模具产）
//       B = kubejs:composite_alloy_plate 复合板 ×3
//           → 底层承重基座（复合合金锭辊压产）
//     产出 6 块（与原配方一致，3×3 发射台需 2 次合成）
// ============================================================

ServerEvents.recipes(event => {
	// 先删原配方：id 精确 + output 兜底（防其它包再注册同名产物）
	event.remove({ id: 'unbound:launch_pad' })
	event.remove({ output: 'unbound:launch_pad' })

	event.shaped(Item.of('unbound:launch_pad', 6), ['HHH', 'TRT', 'BBB'], {
		H: 'unbound:hull_plate',
		T: 'unbound:heat_tile',
		R: 'kubejs:composite_alloy_ring',
		B: 'kubejs:composite_alloy_plate'
	}).id('kubejs:unbound/launch_pad')

	console.info('[发射台板] 配方重制：航天板×3 + 隔热瓦×2 + 复合合金环 + 复合板×3 → 6 块（平滑石头/铜板已弃用）')
})
