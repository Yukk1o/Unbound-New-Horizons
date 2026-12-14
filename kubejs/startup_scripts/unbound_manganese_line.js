// ============================================================
// S3 锰线中间物注册（2026-12-11）
//
//   锰粉 abyssia:manganese_powder（矿链终点 = S3 起点）
//     →① 焙烧(铝热还原炉)        一氧化锰 MnO
//     →② 硫酸浸出(电子束炉)      硫酸锰 MnSO4 晶体
//     →③ 氧化中和除铁(化学釜)    精制锰液 + 铁渣
//     →④ 硫化净化(化学釜)        净化锰液 + 重金属渣
//     →⑤ 电解(电解离心机)        电解锰片
//     →⑥ 烧制(HTR · MK3铌线圈/tier3, 100秒)  锰锭 abyssia:manganese_ingot
//
//   ⚠② 电子束炉槽位 2入/1出/2流体入/0流体出，浸出产物只能是固体晶体，
//     故硫酸浸出落在 MnSO4 物品而非液体；液体从③中和开始出现。
//   ⚠ 贴图沿用铌线逐像素法（MEK 原版明暗材质 + 目标色相），脚本 gen_manganese_line.py
//   ⚠ startup 物品/流体，新增需完整重启客户端/服务端。
// ============================================================
StartupEvents.registry('item', event => {
	// 一氧化锰 MnO（① 焙烧产物，灰绿黑色粉末）
	event.create('manganese_monoxide')
		.texture('kubejs:item/manganese_monoxide')
		.maxStackSize(64)

	// 硫酸锰 MnSO4·H2O（② 硫酸浸出产物，淡粉晶体）
	event.create('manganese_sulfate')
		.texture('kubejs:item/manganese_sulfate')
		.maxStackSize(64)

	// 电解锰片（⑤ 电解离心机产物，银灰金属片；⑥ HTR tier3 烧制成锰锭）
	event.create('manganese_flake')
		.texture('kubejs:item/manganese_flake')
		.maxStackSize(64)

	// 718 合金锭（S3 收尾·毕业结构材料：铌×4+镍×2+锰×1 → HTR tier3 120秒）
	//   贴图由航天级复合合金锭改冷钢蓝色相 + 提对比度（脚本 gen_alloy_718.py）
	event.create('alloy_718')
		.texture('kubejs:item/alloy_718')
		.maxStackSize(64)

	// 718 合金板（高级冲压机专属：718锭 + IE板模具 → 板，模具不消耗）
	event.create('alloy_718_plate')
		.texture('kubejs:item/alloy_718_plate')
		.maxStackSize(64)

	// 718 合金棒 / 滚珠 / 环（2026-12-14 用户定稿：棒·滚珠走高级车床，环走高级冲压机）
	//   贴图 16px 冷钢蓝，gen_alloy718_parts.py 生成，与 718 锭同调色板
	event.create('alloy_718_rod')
		.texture('kubejs:item/alloy_718_rod')
		.maxStackSize(64)
	event.create('alloy_718_ball')
		.texture('kubejs:item/alloy_718_ball')
		.maxStackSize(64)
	event.create('alloy_718_ring')
		.texture('kubejs:item/alloy_718_ring')
		.maxStackSize(64)

	console.info('[S3锰线] 注册物品 8 件：一氧化锰 / 硫酸锰 / 电解锰片 / 718合金 / 718合金板 / 718棒 / 718滚珠 / 718环')
})

StartupEvents.registry('fluid', event => {
	// 精制锰液（③ 氧化中和除铁后的硫酸锰清液，淡粉透明）
	event.create('refined_manganese_solution')
		.stillTexture('kubejs:fluid/refined_manganese_solution_still')
		.flowingTexture('kubejs:fluid/refined_manganese_solution_flowing')
		.translucent()
		.type(t => t
			.density(1180)
			.viscosity(900)
			.temperature(330)
			.canConvertToSource(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	// 净化锰液（④ 硫化净化除重金属后的高纯硫酸锰液，浅玫红）
	event.create('purified_manganese_solution')
		.stillTexture('kubejs:fluid/purified_manganese_solution_still')
		.flowingTexture('kubejs:fluid/purified_manganese_solution_flowing')
		.translucent()
		.type(t => t
			.density(1160)
			.viscosity(850)
			.temperature(320)
			.canConvertToSource(false)
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)

	console.info('[S3锰线] 注册流体 2 件：精制锰液 / 净化锰液（完整重启生效）')
})
