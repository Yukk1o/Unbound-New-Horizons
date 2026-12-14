// ============================================================
// IE 高炉砖（immersiveengineering:blastbrick）配方改造（2026-11-24 用户定稿）
//   原配方：csc / sms / csc
//     c = 标签 c:bricks/nether（= 下界砖物品，NeoForge 定义为 minecraft:nether_brick）
//     s = 标签 c:bricks（= 普通砖 + 下界砖，任意砖都能顶）
//     m = minecraft:magma_block（岩浆块，居中）
//     → 3 个高炉砖
//   现配方：BBB / BMB / BBB —— 除中心岩浆块外，8 格**只接受**下界砖（minecraft:nether_brick）
//     写死物品而非标签，普通砖 / 其他模组的"砖"一律不再顶替
//   产出仍为 3（原值），高炉多方块按原量搭
//   生效：/reload
// ============================================================

ServerEvents.recipes(event => {
	// 1.21 配方 id 带子目录 crafting/，两种写法都删一遍兜底
	event.remove({ id: 'immersiveengineering:crafting/blastbrick' })
	event.remove({ id: 'immersiveengineering:blastbrick' })

	event.shaped(Item.of('immersiveengineering:blastbrick', 3), ['BBB', 'BMB', 'BBB'], {
		B: 'minecraft:nether_brick',
		M: 'minecraft:magma_block'
	}).id('kubejs:blastbrick_nether_only')

	console.info('[IE高炉砖] 8 格砖料已锁定为下界砖（minecraft:nether_brick），中心岩浆块不变，产出 3')

	// --------------------------------------------------------
	// 2) 强化高炉砖（blastbrick_reinforced）—— 2026-11-24 用户要求
	//   原配方（无序）：高炉砖 ×1 + 标签 c:plates/steel（钢板）×1 → ×1
	//   现配方：高炉砖 ×1 + 标签 c:plates/construction_alloy
	//          （= kubejs:hs_iron_alloy_plate 高强度铁合金板，见 tags.js）
	//   产出与无序形式保持原样，只换板位
	// --------------------------------------------------------
	event.remove({ id: 'immersiveengineering:crafting/blastbrick_reinforced' })
	event.remove({ id: 'immersiveengineering:blastbrick_reinforced' })
	event.shapeless('immersiveengineering:blastbrick_reinforced', [
		'immersiveengineering:blastbrick',
		'#c:plates/construction_alloy'
	]).id('kubejs:blastbrick_reinforced_hs_plate')

	console.info('[IE高炉砖] 强化高炉砖：钢板 → 高强度铁合金板（c:plates/construction_alloy）')
})
