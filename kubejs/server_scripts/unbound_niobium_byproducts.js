// ============================================================
// 铌线副产：刚玉渣 → 氧化铝陶瓷砖（2026-12-10 二轮补齐）
//
//   依据 ROADMAP S4-3 / R9：铝热还原的副产是刚玉渣 Al₂O₃，
//   它是 S5 铌基三组元线圈的「外层隔热材料」来源 ——
//   刚玉渣必须能烧结成氧化铝陶瓷砖（kubejs:alumina_brick），否则线圈缺一件。
//
//   工艺：刚玉渣在隔绝空气下高温烧结（高炉 1200℃ 档）→ 陶瓷砖；
//         普通熔炉也能烧，但慢一倍（与其它渣类一致）。
//
//   ⚠ 此前 alumina_brick 只注册了物品与贴图，没有任何来源 —— 就是用户说的
//     「刚玉那几个材料只画了贴图」。本脚本补上唯一来源。
// ============================================================
ServerEvents.recipes(event => {
	var SLAG = 'kubejs:corundum_slag'
	var BRICK = 'kubejs:alumina_brick'

	event.remove({ output: BRICK })
	event.remove({ type: 'minecraft:smelting', output: BRICK })
	event.remove({ type: 'minecraft:blasting', output: BRICK })

	// 高炉：2 渣 → 1 砖（快速档，对齐「烧结」语义）
	event.blasting(BRICK, SLAG)
		.xp(0.35)
		.id('unbound:alumina_brick_blasting')

	// 熔炉：2 渣 → 1 砖（慢速档，没高炉时也能做）
	event.smelting(BRICK, SLAG)
		.xp(0.35)
		.id('unbound:alumina_brick_smelting')

	console.info('[铌线副产] 刚玉渣 → 氧化铝陶瓷砖：高炉 / 熔炉各 1 条')
})
