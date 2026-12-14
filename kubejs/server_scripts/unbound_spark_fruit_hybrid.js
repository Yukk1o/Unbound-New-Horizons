// ============================================================
// 电浆果杂交培育链（2026-12-12 用户定稿）
//   载体：生物科技园艺机 ltxi:digital_garden（ltxi:garden_simulating）
//   ① 杂交：月露果种子 + 生物质液 → 20% 电浆果种子（保底见下）
//   ② 培育：电浆果种子 + 生物质液 → 电浆果 ltxi:spark_fruit
//
//   机制说明（反编译确认）：产物 chance 是逐条独立掷骰
//   LimaCustomRecipe.generateItemResults = itemResults.stream().map(r -> r.generateResult(random))
//   因此两条产物无法严格互斥；保底方案见脚本内注释。
//
//   产物 priority 只影响插入顺序/JEI 展示，不改概率。
//   mode 用 orchard（果树）：纯分类图标，不限制输入输出。
// ============================================================
ServerEvents.recipes(event => {

	// ---------- ① 杂交：月露果种子 → 20% 电浆果种子 ----------
	//   用户 2026-12-12 定稿「母本不消耗」：月露果种子 consume_chance=0 当接种母本，
	//   永不消耗；只挂一条产物（电浆果种子 chance=0.2），因此严格 20%、失败不亏母本。
	//   2026-12-12 09:14 用户追加：生物质液改为「消耗」（原 consume_chance=0 是培养基，
	//   截图里 JEI 显示「不消耗」被认为成本太低）——去掉 consume_chance 走默认全消耗。
	//   mode=orchard 纯分类图标。
	event.custom({
		type: 'ltxi:garden_simulating',
		craft_time: 600,
		mode: 'ltxi:orchard',
		ingredients: [
			{ item: 'kubejs:moondew_seed', count: 1, consume_chance: 0.0 }
		],
		fluid_ingredients: [
			{ fluid: 'kubejs:biomass', amount: 500 }
		],
		item_results: [
			{ id: 'kubejs:spark_fruit_seed', count: 1, chance: 0.2 }
		]
	}).id('kubejs:garden_simulating/spark_fruit_hybrid')

	// ---------- ② 培育：电浆果种子 → 电浆果 ----------
	// 2026-12-12 用户定稿：培育配方「全消耗」——种子 + 生物质液都消耗，提高养成成本。
	//   ⚠ consume_chance 合法范围是 [0.0, 1.0)，不含 1.0！
	//   之前写 1.0 导致整条配方解析失败、JEI 查不到；完全消耗 = 不写该字段。
	//   所以这里种子和流体都不写 consume_chance，走引擎默认的全消耗。
	// 电浆果方块破坏的 loot_table（成熟掉 3 个）保留，收成照常。
	event.custom({
		type: 'ltxi:garden_simulating',
		craft_time: 400,
		mode: 'ltxi:orchard',
		ingredients: [
			{ item: 'kubejs:spark_fruit_seed', count: 1 }
		],
		fluid_ingredients: [
			{ fluid: 'kubejs:biomass', amount: 500 }
		],
		item_results: [
			{ id: 'ltxi:spark_fruit', count: 1 }
		]
	}).id('kubejs:garden_simulating/spark_fruit_cultivate')

	console.info('[电浆果杂交] 培育配方：电浆果种子 + 生物质液500mB → 电浆果（400t，orchard）')
})
