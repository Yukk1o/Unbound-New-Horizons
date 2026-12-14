// ============================================================
// 耐热砖粉 heat_resistant_brick_powder —— 配方（2026-11-24 用户定稿）
//   ① 工作台无序：3 黏土球 + 3 沙 + 2 地狱岩 → 6 耐热砖粉
//   ② 删除「下界岩 → 下界砖」的全部烧炼配方（熔炉/高炉/烟熏/营火，含其他模组镜像）
//   ③ 重挂：耐热砖粉 → 下界砖（熔炉 200t / 高炉 100t，经验 0.1 与原生一致）
//      EIO 合金炉通过 RecipeManagerMixin 继承全部 smelting，故自动同步
//   生效：/reload（物品本体需重启，见 startup_scripts/unbound_heat_brick_powder.js）
// ============================================================

ServerEvents.recipes(event => {
	var POWDER = 'kubejs:heat_resistant_brick_powder'
	var BRICK = 'minecraft:nether_brick'

	// --------------------------------------------------------
	// 1) 删「下界岩 → 下界砖」的烧炼配方
	//    原版只有 minecraft:nether_brick 一条；其余按遍历兜底
	//    ⚠ 先遍历、后统一 remove（remove 会即时改配方表，先删会让遍历数不准）
	// --------------------------------------------------------
	var COOK_TYPES = [
		'minecraft:smelting',
		'minecraft:blasting',
		'minecraft:smoking',
		'minecraft:campfire_cooking'
	]
	var kill = ['minecraft:nether_brick']
	COOK_TYPES.forEach(function (t) {
		event.forEachRecipe({ type: t }, function (r) {
			var j = r.json
			var res = j.get('result')
			if (res == null || !res.isJsonObject()) return
			var o = res.getAsJsonObject()
			var out = null
			if (o.has('id')) out = o.get('id').getAsString()
			else if (o.has('item')) out = o.get('item').getAsString()
			if (out !== BRICK) return
			var rid = null
			try { rid = String(r.getId()) } catch (e) { rid = null }
			if (rid == null || rid === 'null') return
			// 排除本脚本自己挂的配方（第二次 /reload 时会被自己删掉再重挂）
			if (rid.indexOf('kubejs:') === 0) return
			if (kill.indexOf(rid) < 0) kill.push(rid)
		})
	})
	kill.forEach(function (id) { event.remove({ id: id }) })
	console.info('[耐热砖粉] 删除「下界岩→下界砖」烧炼配方 ' + kill.length + ' 条：' + kill.join(', '))

	// --------------------------------------------------------
	// 2) 工作台：3 黏土球 + 3 沙 + 2 地狱岩 → 6 粉（无序）
	//    输入写成重复项、输出用 Item.of 指定数量 —— 不依赖 "3x id" 前缀语法
	// --------------------------------------------------------
	event.shapeless(Item.of(POWDER, 6), [
		'minecraft:clay_ball', 'minecraft:clay_ball', 'minecraft:clay_ball',
		'minecraft:sand', 'minecraft:sand', 'minecraft:sand',
		'minecraft:netherrack', 'minecraft:netherrack'
	]).id('kubejs:heat_resistant_brick_powder_craft')

	// --------------------------------------------------------
	// 3) 烧炼：耐热砖粉 → 下界砖
	// --------------------------------------------------------
	event.smelting(BRICK, POWDER).xp(0.1).cookingTime(200).id('kubejs:nether_brick_from_heat_powder')
	event.blasting(BRICK, POWDER).xp(0.1).cookingTime(100).id('kubejs:nether_brick_from_heat_powder_blasting')

	console.info('[耐热砖粉] 已挂载：工作台 3黏土+3沙+2地狱岩→6粉；烧炼 粉→下界砖（熔炉200t/高炉100t）')
})
