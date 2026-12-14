// ============================================================
// 钛 · 金红石产线：新物品 + 四氯化钛流体（startup，2026-12-06）
//
//   原料：unbound:titanium_dust（钛粉，MEK 矿链最终产物，主世界钛铁矿产）
//   主产物：ltxi:titanium_ingot（唯一钛锭）
//   唯一新增流体：kubejs:titanium_tetrachloride（四氯化钛，淡黄发烟液体）
//
//   ⚠ startup 脚本：新增内容必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================

StartupEvents.registry('item', event => {
	// ——— 钛铁矿专属矿链（与 LTX 纯净钛链的 clump_titanium/dirty_dust_titanium 并行）———
	// 钛铁矿碎块：粗钛铁矿粉碎所得
	event.create('ilmenite_clump')
		.texture('kubejs:item/ilmenite_clump')
		.maxStackSize(64)

	// 污浊钛铁矿粉：碎块再粉碎所得，含脉石杂质
	event.create('dirty_ilmenite_dust')
		.texture('kubejs:item/dirty_ilmenite_dust')
		.maxStackSize(64)

	// 钛铁矿粉：洗净后的最终粉，金红石产线唯一入口
	event.create('ilmenite_dust')
		.texture('kubejs:item/ilmenite_dust')
		.maxStackSize(64)

	// 金红石（TiO2）：四氯化钛氧化产物，还原前的纯净钛源
	event.create('rutile')
		.texture('kubejs:item/rutile')
		.maxStackSize(64)

	// 海绵钛：钠热还原出的多孔粗钛，进 HTR 熔成锭
	event.create('sponge_titanium')
		.texture('kubejs:item/sponge_titanium')
		.maxStackSize(64)

	// 氯化铁渣（副产）：氯化时铁以 FeCl3 形式析出，可回收铁粒
	event.create('iron_chloride_slag')
		.texture('kubejs:item/iron_chloride_slag')
		.maxStackSize(64)

	// 氯化杂质渣：离心除掉的 VOCl3 / SiCl4 等，可回收残余钛粉
	event.create('impurity_slag')
		.texture('kubejs:item/impurity_slag')
		.maxStackSize(64)

	// 氧化钠渣：钠还原副产，电解回收钠
	event.create('sodium_oxide_slag')
		.texture('kubejs:item/sodium_oxide_slag')
		.maxStackSize(64)
})

StartupEvents.registry('fluid', event => {
	// 四氯化钛 TiCl4：常温淡黄色发烟液体，密度 1.726、沸点 136℃、遇水剧烈水解
	event.create('titanium_tetrachloride')
		.stillTexture('kubejs:fluid/titanium_tetrachloride_still')
		.flowingTexture('kubejs:fluid/titanium_tetrachloride_flowing')
		.translucent()
		.type(t => t
			.density(1726)
			.viscosity(900)
			.temperature(300)
			.canConvertToSource(false)
			.canExtinguish(true)   // 遇水放热发烟，能压火（氯化物水解）
			.canDrown(true)
			.canSwim(true)
		)
		.slopeFindDistance(3)
		.levelDecreasePerBlock(2)
		.tickRate(15)
})

console.info('[钛产线] 已注册 8 个物品（3 钛铁矿链 + 5 金红石链）+ 四氯化钛流体（完整重启生效）')
