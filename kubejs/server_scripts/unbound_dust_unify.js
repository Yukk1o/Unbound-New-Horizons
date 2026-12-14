// ============================================================
// 矿粉统一 v2（2026-11-25 用户定稿 · MEK 为标准）
//
// 一个金属 = 一种粉。c:dusts/* 每个标签只留唯一成员：
//   铁/金/铜/铅/铀            → mekanism:dust_*        （MEK 标准）
//   镍/银/铝                  → immersiveengineering:dust_*（MEK 没有）
//   钴/锰/钨/钒/钇/碲         → abyssia:*_powder       （MEK 没有）
//
// 退役（退出标签 + 断源 + JEI 隐藏）：
//   EIO 粉末铁/金/铜（enderio:powdered_*）—— MEK 已成标准
//   IE 粉铁/金/铜/铅/铀（dust_*）—— 重复项
//   abyssia 铁粉/镍粉 —— 粉碎锤退役后无来源
//
// 刻意不动（非矿处链粉尘，维持旧定稿）：
//   c:dusts/coal（EIO 煤粉 + ltxi 碳粉 + IE 焦煤粉，标签统一体系）
//   c:dusts/steel / sulfur / lapis / obsidian / quartz（EIO/IE 唯一来源）
//   c:dusts/ender_pearl（AE2/EIO 各有用）、c:dusts/wood
//   c:dusts/tin（EIO 粉末锡；锡矿已封，死金属）
// ============================================================

// ------------------------------------------------------------
// 1. 标签手术 + JEI 隐藏
// ------------------------------------------------------------
ServerEvents.tags('item', event => {
	const REMOVE = {
		'c:dusts/iron':    ['immersiveengineering:dust_iron', 'enderio:powdered_iron', 'abyssia:iron_powder'],
		'c:dusts/gold':    ['immersiveengineering:dust_gold', 'enderio:powdered_gold'],
		'c:dusts/copper':  ['immersiveengineering:dust_copper', 'enderio:powdered_copper'],
		'c:dusts/lead':    ['immersiveengineering:dust_lead'],
		'c:dusts/uranium': ['immersiveengineering:dust_uranium'],
		'c:dusts/nickel':  ['abyssia:nickel_powder']
	}
	let n = 0
	for (const tag in REMOVE) {
		event.remove(tag, REMOVE[tag])
		n += REMOVE[tag].length
	}

	// 死物品隐藏：
	//  · EIO/IE 重复粉（断源后拿不到）
	//  · 深渊粉碎锤 + 自砸副产物
	//  · MEK 碎片（化学注射链已断，4x 链入口退役）
	const HIDE = [
		'enderio:powdered_iron', 'enderio:powdered_gold', 'enderio:powdered_copper',
		'immersiveengineering:dust_iron', 'immersiveengineering:dust_gold', 'immersiveengineering:dust_copper',
		'immersiveengineering:dust_lead', 'immersiveengineering:dust_uranium',
		'abyssia:crushing_hammer', 'abyssia:iron_powder', 'abyssia:nickel_powder',
		'mekanism:shard_iron', 'mekanism:shard_gold', 'mekanism:shard_copper',
		'mekanism:shard_lead', 'mekanism:shard_uranium', 'mekanism:shard_osmium', 'mekanism:shard_tin'
	]
	HIDE.forEach(id => event.add('c:hidden_from_recipe_viewers', id))
	console.info(`[粉统一] 标签手术 ${n} 项，隐藏 ${HIDE.length} 种退役物品`)
})

// ------------------------------------------------------------
// 2. 断源：退役粉/锤子的所有产出配方一律删除
// ------------------------------------------------------------
ServerEvents.recipes(event => {
	const DEAD = [
		'enderio:powdered_iron', 'enderio:powdered_gold', 'enderio:powdered_copper',
		'immersiveengineering:dust_iron', 'immersiveengineering:dust_gold', 'immersiveengineering:dust_copper',
		'immersiveengineering:dust_lead', 'immersiveengineering:dust_uranium',
		'abyssia:iron_powder', 'abyssia:nickel_powder'
	]
	DEAD.forEach(id => event.remove({ output: id }))

	// Abyssia 粉碎锤退役：合成配方 + 全部 13 条手砸配方
	event.remove({ input: 'abyssia:crushing_hammer' })
	event.remove({ output: 'abyssia:crushing_hammer' })
	event.remove({ id: 'abyssia:crushing_hammer' })
	console.info('[粉统一] 退役粉断源 + Abyssia 粉碎锤全删')
})
