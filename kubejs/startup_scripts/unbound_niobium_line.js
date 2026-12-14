// ============================================================
// 铌线（S4 湿法线）中间物物品注册（2026-12-10 用户定稿：替换老链）
//
//   月露果×2 + 水 →(⓪ 寒酮制取, 化学反应釜) → 寒酮 500mB（S4-2 的酮类萃取剂）
//   铌矿 →(S4-1 氢氟酸酸浸, 化学反应釜) → 浸出液
//        →(S4-2 溶剂萃取分离钽, 化学实验室 · 投 500 寒酮 回收 400) → 五氧化二铌 Nb₂O₅
//        →(S4-3 铝热还原, 铝热还原炉) → 铌铁 FeNb + 刚玉渣 Al₂O₃
//        →(S4-4 电子束熔炼, 电子束熔炼炉) → ltxi:niobium_ingot（高纯铌）
//
//   ⚠ 中间物全部独立物品（用户 2026-12 明确要求），贴图走质感风格：
//     亮/中/暗/out 四阶色 + 高光 + 底缘阴影，非简单色块。
//   ⚠ 最终产物 ltxi:niobium_ingot 是已有物品（ltxi），不再注册独立「高纯铌」。
//   ⚠ startup 物品，新增需完整重启客户端/服务端。
// ============================================================
StartupEvents.registry('item', event => {
	// 五氧化二铌 Nb₂O₅（S4-2 萃取产物，白色粉末）
	event.create('niobium_pentoxide')
		.texture('kubejs:item/niobium_pentoxide')
		.maxStackSize(64)

	// 铌铁 FeNb（S4-3 铝热产物，银灰金属锭）
	event.create('ferroniobium')
		.texture('kubejs:item/ferroniobium')
		.maxStackSize(64)

	// 刚玉渣 Al₂O₃（S4-3 铝热副产，灰白多孔渣，S5 隔热材料来源）
	event.create('corundum_slag')
		.texture('kubejs:item/corundum_slag')
		.maxStackSize(64)

	// 氧化铝陶瓷砖（刚玉渣烧结成型，S5 线圈隔热件）
	event.create('alumina_brick')
		.texture('kubejs:item/alumina_brick')
		.maxStackSize(64)

	console.info('[铌线] 注册中间物 4 件：五氧化二铌 / 铌铁 / 刚玉渣 / 氧化铝陶瓷砖')
})

StartupEvents.registry('fluid', event => {
	// 铌酸液（S4-1 氢氟酸酸浸的浸出液，S4-2 萃取的原料，淡黄色酸性溶液）
	event.create('niobium_solution')
		.stillTexture('kubejs:fluid/niobium_solution_still')
		.flowingTexture('kubejs:fluid/niobium_solution_flowing')
		.translucent()
		.type(t => t
			.density(1200)
			.viscosity(1000)
			.temperature(300)
			.canConvertToSource(false)
			.canExtinguish(true)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	// 寒酮 Cryoketone（月露果低温水提的酮类萃取剂，S4-2 铌钽分离用，青蓝色透明液）
	// 2026-12-10 落地：历史设计「月露果 → 寒酮 → S4-2 萃取」此前只停留在草图阶段，现补实现
	event.create('cryoketone')
		.stillTexture('kubejs:fluid/cryoketone_still')
		.flowingTexture('kubejs:fluid/cryoketone_flowing')
		.translucent()
		.type(t => t
			.density(820)
			.viscosity(700)
			.temperature(270)
			.canConvertToSource(false)
			.canExtinguish(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	console.info('[铌线] 注册流体 2 件：铌酸液 / 寒酮（完整重启生效）')
})
