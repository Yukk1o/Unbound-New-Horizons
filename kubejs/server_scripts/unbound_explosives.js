// ============================================================
// 工业炸药链配方（server，/reload 热更新）  2026-12-03
// ============================================================
// 用户定稿：LV 阶段补一条「固体炸药 → 工业 TNT」支线，
// 全部接在既有 MEK 化工链上（氨 / 氧 / 硫酸），不新增矿种。
//
//   ① 甲苯     加氢焦油 600（精馏高沸程）              → 甲苯 500      反应釜
//   ② 硝酸     氨 500 + 氧 1000                       → 硝酸 500      反应釜
//   ③ 固体炸药 甲苯 500 + 硝酸 1500 + 硫酸 500        → 固体炸药 ×4   反应釜
//   ④ 工业TNT  固体炸药 ×4（2×2）                     → 工业TNT ×1    工作台
//   ⑤ 拆箱     工业TNT ×1                             → 固体炸药 ×4   工作台
//
// 数值锚点（对齐包内既有配方，不拍脑袋）：
//   · 甲苯不再直接吃原煤：改走与苯同一条煤焦油链的高沸程馏分（110 ℃），
//     上游 ②A 干馏 / ②B 加氢在 unbound_nylon.js，本文件只做切分
//   · 硝酸 300t / 48 FE/t —— 氨氧化要铂铑催化 + 800~900 ℃，比常温反应贵一档，
//     对齐环氧树脂 200t/32 往上、不上 PRC 的 20000 FE 档
//   · 氧:氨 = 2:1 是奥斯特瓦尔德法的净式配平（NH3 + 2O2 → HNO3 + H2O）
//   · 硝化 甲苯:硝酸 = 1:3 是 C7H8 + 3HNO3 → C7H5N3O6 + 3H2O 的配平；
//     硫酸按工业混酸不参与计量，只做脱水剂/提供硝酰阳离子，游戏里计 500 消耗
//   · 收率 ×4：500 mB 甲苯（约 0.44 kg）→ 227 g×… 折成 4 个物品，
//     对齐尼龙链「己内酰胺 ×4」的收率手感
//
// ⚠ 机器能力边界（沿用尼龙链实证）：
//   · 反应釜能吃 mekanism:chemical（氢/氧/硫酸直接进釜，不用转形态）
//   · 同一配方里不要混排「物品输出 + 流体输出」，本链全是流体进、单流体出
// ============================================================

ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// ① 甲苯：加氢焦油精馏切高沸程（与苯同塔，110℃ 馏分）
	//    上游煤焦油链在 unbound_nylon.js 的 ②A/②B，这里只做切分，
	//    原煤不再直接进炸药链。
	//    2026-12-16：加「重馏分精馏催化剂」（chance 0.0 不消耗）与苯区分，
	//    消除与苯精馏的同输入冲突（CL #4）。
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:hydrotreated_tar' }, amount: 600 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:toluene_catalyst' }, count: 1, consumeChance: 0.0 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:toluene', amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[炸药链] ① 甲苯：加氢焦油600 + 重馏分催化剂(不消耗) → 甲苯500（精馏 200t/32）')

	// --------------------------------------------------------
	// ② 硝酸：氨氧化（奥斯特瓦尔德法三步压成一锅）
	//    NH3 + 2O2 → HNO3 + H2O，水是副产物，游戏里不单独产出
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 300, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:ammonia' }, amount: 500 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 1000 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:nitric_acid', amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[炸药链] ② 硝酸：氨500+氧1000 → 硝酸500（反应釜 300t/48）')

	// --------------------------------------------------------
	// ③ 固体炸药：混酸硝化（甲苯 + 硝酸 + 硫酸脱水）
	//    真实工艺是三段硝化（一硝/二硝/三硝，逐段升温、逐段换混酸），
	//    这里压成一锅，硫酸当脱水剂消耗掉
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 300, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:toluene' }, amount: 500 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:nitric_acid' }, amount: 1500 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:sulfuric_acid', amount: 500 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:solid_explosive', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[炸药链] ③ 固体炸药：甲苯500+硝酸1500+硫酸500 → ×4（反应釜 300t/64）')

	// --------------------------------------------------------
	// ④ 工业 TNT：4 个固体炸药装一箱（2×2）  2026-12-03 用户改定（原 9 个）
	//    下调原因：工业TNT 现在是聚爆压缩机的耗材（每次 3 个），
	//    按 9 个一箱算，合成 1 个航天级复合合金锭要 27 份固体炸药，太贵
	// --------------------------------------------------------
	event.shaped('unbound:industrial_tnt', [
		'XX',
		'XX'
	], {
		X: 'kubejs:solid_explosive'
	}).id('kubejs:industrial_tnt')
	console.info('[炸药链] ④ 工业TNT：固体炸药×4 → 工业TNT×1')

	// --------------------------------------------------------
	// ⑤ 反向：工业 TNT 拆回 4 个（与合成对齐，防止"拆箱赚差价"）
	// --------------------------------------------------------
	event.shapeless('4x kubejs:solid_explosive', ['unbound:industrial_tnt'])
		.id('kubejs:solid_explosive_from_block')
	console.info('[炸药链] ⑤ 拆箱：工业TNT×1 → 固体炸药×4')
})
