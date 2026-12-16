// ============================================================
// 尼龙 6 链配方（server，/reload 热更新）  2026-12-02
// ============================================================
// 用户定稿：六步主链 + 纤维/布下游 + T2 化学反应釜门槛
//
//   ① 氨（支线）  苯 250 + 氢 500                    → 氨 500        反应釜
//   ②A 煤焦油     煤×4（干馏，唯一吃原煤的入口）      → 煤焦油 600    反应釜
//   ②B 加氢焦油   煤焦油 600 + 氢 1000               → 加氢焦油 600  反应釜
//   ②C 苯         加氢焦油 600                        → 苯 500        反应釜（精馏）
//   ③ 环己烷      苯 500 + 氢 1500                   → 环己烷 500    反应釜
//   ④ 环己酮      环己烷 500 + 氧 750                → 环己酮 500    反应釜
//   ⑤ 环己酮肟    环己酮 500 + 氨 250 + 氧 250       → 肟 500        反应釜
//   ⑥ 己内酰胺    肟 500 + 硫酸 250                  → 己内酰胺 ×4   反应釜
//   ⑦ 尼龙 6      己内酰胺 ×2 + 蒸气 100             → 尼龙 6 ×1     加压反应室
//   ⑧ 尼龙纤维    尼龙 6 ×2                          → 纤维 ×4       HTR 拉丝
//   ⑨ 尼龙布      纤维 ×4                            → 布 ×2/×4      装配机/装配厂
//
// 数值锚点（对齐包内既有配方，不拍脑袋）：
//   · 化学反应釜常规档 = 200~300t / 32~64 FE/t
//     （环氧树脂 200t/32、EIO 液体材料 240~400t/32）
//   · PRC 聚合档 = 300t / 20000 FE（光刻胶 200t/20000 同档）
//   · HTR 拉丝档 = 200t / 120 FE/t（玻璃纤维布同档）
//   · 装配机 = 基准×2，装配厂 = 基准×4（沿用 asmAndFoundry 规则）
//
// ⚠ 机器能力边界（实证，别再试错）：
//   · 加压反应室出不了流体（只有出料气体罐），所以"液体进液体出"只能走反应釜
//   · 反应釜可以吃 mekanism:chemical（半导体链环氧配方已有先例），
//     所以氢/氧/硫酸直接从 MEK 管网进釜，不需要转形态
//   · 同一配方里不要混排"物品输出 + 流体输出"，包内没有先例，先不冒险
// ============================================================

ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// ① 氨：苯蒸汽重整制合成气 → 哈伯法
	//    真实锚点：工业合成氨的氢来自烃类蒸汽重整（C6H6 + 6H2O → 6CO + 9H2）。
	//    包内没有氮气化学品，氮沿用原配方的"取自空气"的隐含假设，只把碳源从煤换成苯。
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 200, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:benzene' }, amount: 250 },
		{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:hydrogen', amount: 500 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:ammonia', amount: 500 } },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
	])
	console.info('[尼龙链] ① 氨：苯250+氢500 → 氨500（反应釜 200t/32）')

	// --------------------------------------------------------
	// ②A 煤焦油：煤干馏（隔绝空气加热，挥发物冷凝）
	//     这是全 mod 唯一还把原煤当化工原料的入口，下游一律走苯/甲苯。
	//     收率按真实值压低：4 份煤只出 600mB 焦油。
	//     通入过热蒸汽是焦化厂的常规操作，能把残留挥发分赶出来、提高焦油收率，
	//     顺带保证这条配方不是"纯物品输入"，与其它反应釜配方同构。
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 800, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'minecraft:coal' }, count: 4 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:steam', amount: 250 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:coal_tar', amount: 600 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[尼龙链] ②A 煤焦油：煤×4+蒸汽250 → 煤焦油600（干馏 800t/64）')

	// --------------------------------------------------------
	// ②B 加氢焦油：催化加氢脱硫脱氮（HDT）
	//     不脱杂原子，后面精馏会聚合结焦，所以这一步不能省。
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 400, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:coal_tar' }, amount: 600 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:hydrogen', amount: 1000 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:hydrotreated_tar', amount: 600 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[尼龙链] ②B 加氢焦油：煤焦油600+氢1000 → 加氢焦油600（400t/64）')

	// --------------------------------------------------------
	// ②C 苯：加氢焦油精馏切低沸程馏分（苯 80℃ / 甲苯 110℃）
	//     2026-12-16：与甲苯共用同一塔、同一 600mB 输入会抢方（CL #4）；
	//     加「轻馏分精馏催化剂」（chance 0.0 不消耗）作为专属输入，
	//     两条精馏输入签名分离，设备可稳定选方。
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:hydrotreated_tar' }, amount: 600 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:benzene_catalyst' }, count: 1, consumeChance: 0.0 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:benzene', amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[尼龙链] ②C 苯：加氢焦油600 + 轻馏分催化剂(不消耗) → 苯500（精馏 200t/32）')

	// --------------------------------------------------------
	// ③ 环己烷：苯加氢（工业标准反应，3 当量氢）
	//   2026-12-16 防串方（CL #30）：与「氨=苯250+氢500」部分重叠。
	//   环己烷用量更高（苯500+氢1500），给 priority=-1 优先命中：
	//     投足 苯500+氢1500 → 环己烷；投少量 → 氨。
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:benzene' }, amount: 500 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:hydrogen', amount: 1500 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:cyclohexane', amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		], 'kubejs:chem/ammonia_to_cyclohexane_guard', -1)
	console.info('[尼龙链] ③ 环己烷：苯500+氢1500 → 环己烷500（priority=-1 优先，防串氨）')

	// --------------------------------------------------------
	// ④ 环己酮：环己烷液相空气氧化（KA 油简化，直接得酮）
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 300, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:cyclohexane' }, amount: 500 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 750 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:cyclohexanone', amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[尼龙链] ④ 环己酮：环己烷500+氧750 → 环己酮500（反应釜 300t/64）')

	// --------------------------------------------------------
	// ⑤ 环己酮肟：氨肟化（真实工艺 HPO 用双氧水，包内简化为氧气氧化）
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 300, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:cyclohexanone' }, amount: 500 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:ammonia' }, amount: 250 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 250 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:cyclohexanone_oxime', amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[尼龙链] ⑤ 肟：环己酮500+氨250+氧250 → 肟500（反应釜 300t/48）')

	// --------------------------------------------------------
	// ⑥ 己内酰胺：贝克曼重排（发烟硫酸催化，整条链的化学核心）
	//    出 4 个：重排后浓缩结晶的收率补偿，免得下游 2 个一次太亏
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 300, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:cyclohexanone_oxime' }, amount: 500 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:sulfuric_acid', amount: 250 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:caprolactam', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[尼龙链] ⑥ 己内酰胺：肟500+硫酸250 → ×4（反应釜 300t/64）')

	// --------------------------------------------------------
	// ⑦ 熔融尼龙 6：己内酰胺开环聚合（化学反应釜，蒸气引发水解聚合）
	// --------------------------------------------------------
	// ⚠ 2026-12-04 用户定案：尼龙 6 的成型改由流体固化机完成，
	//   所以这一步只出「熔融尼龙 6」流体，再由固化机（不用模具）冷成树脂粒。
	// ⚠ 为什么不在 MEK 加压反应室：Mekanism 10.7 的 BasicPressurizedReactionRecipe
	//   只有 item / chemical 两个输出槽位，根本没有流体输出字段（反编译类里确认过），
	//   出不了熔体。反应釜的 minecraft:fluid output 是成熟写法（②A 已验证）。
	//   能量对齐原 PRC 档：300t × 64 FE/t = 19200 FE，与原 20000 FE 基本一致。
	//   己内酰胺×2 + 水100 + 水蒸气100 → 熔融尼龙 200mB（200mB = 固化出 1 粒）
	global.UB_CHEM_REACTOR(event, 300, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:caprolactam' }, count: 2 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'minecraft:water' }, amount: 100 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:water_vapor', amount: 100 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:molten_nylon', amount: 200 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[尼龙链] ⑦ 熔融尼龙6：己内酰胺×2+水100+水蒸气100 → 熔体200mB（反应釜 300t/64）')

	// --------------------------------------------------------
	// ⑧ 尼龙纤维：HTR 高温拉丝 —— 已迁移 MBD2 版 HTR
	//   （unbound_htr_mbd2.js，尼龙6×2 → 纤维×4，200t/256 FE/t 原值保留）
	// --------------------------------------------------------
	console.info('[尼龙链] ⑧ 尼龙纤维：尼龙6×2 → 纤维×4（HTR 200t/256）')

	// --------------------------------------------------------
	// ⑨ 尼龙布：平纹织造
	//    a) LT 装配机：纤维×4 → 布×2
	//    b) 大装配厂：纤维×4 → 布×4（并行，192 FE/t）
	// --------------------------------------------------------
	
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:assembly_foundry',
		tick_time: 200,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:nylon_fiber' }, count: 4 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:nylon_cloth', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})
	console.info('[尼龙链] ⑨ 尼龙布：纤维×4 → 布×2（装配机）/ ×4（装配厂）')
})

// ------------------------------------------------------------
// 标签归口：包内目前没有配方消费这几个标签，先挂上是为了
// 后续（宇航服内衬 / 飞船蒙皮夹层 / 电缆护套）能按标签引用，
// 不用把 kubejs:nylon_* 硬编码进新配方
// ------------------------------------------------------------
ServerEvents.tags('item', event => {
	event.add('c:cloths', 'kubejs:nylon_cloth')
	event.add('c:fibers', 'kubejs:nylon_fiber')
	event.add('c:plastics', 'kubejs:nylon_6')
	console.info('[尼龙链] 标签：c:cloths / c:fibers / c:plastics')
})
