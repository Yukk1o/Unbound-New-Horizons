// ============================================================
// 乙醇 / 乙醛 · MEK 化工路线（server，/reload 热更新）  2026-12-03
// ============================================================
// 用户要求：给 IE 的"乙醇流体 / 乙醛流体"各补一条 MEK 更容易的来路。
//
//   ① 乙醇   乙烯 1000 + 蒸汽 1000            → 乙醇 1000      反应釜 200t/32
//   ② 乙醛   乙醇 1000 + 氧 500               → 乙醛 1000      反应釜 200t/48
//
// 真实锚点：
//   · ① 乙烯直接水合：C2H4 + H2O --H3PO4/300℃/7MPa--> C2H5OH
//     原子经济 100%，工业上就是发酵法的替代路线（石油化工起来以后把粮食法挤掉了）
//   · ② 乙醇氧化脱氢：2 C2H5OH + O2 --Ag网/500~600℃--> 2 CH3CHO + 2 H2O
//     所以乙醇:氧 = 2:1，即 1000:500；这是 Wacker 法普及之前的主流乙醛工艺
//
// 与原版 IE 的对比（这就是"更容易"的地方）：
//   · IE 发酵机：甘蔗×1 → 乙醇 80mB + 6400FE。1000mB 要 12.5 个甘蔗、80000FE，
//     还得先有作物农场；MEK 侧只要乙烯 + 蒸汽，200t 出 1000mB
//   · IE 精炼器：乙醇 8 + 银板（催化剂，会损耗）→ 乙醛 8，120FE
//     MEK 侧免银板，直接吃管网里的氧
//
// 乙烯从哪来（包内既有，不新增）：MEK 加压反应室 生物燃料 + 水 → 乙烯 + 基质，
// 即塑料（HDPE）那条线的上游。所以这两条配方属于"有 MEK 塑料线之后"的档位。
// 化学 id 是 mekanism:ethene（游戏内显示 Ethene），别名 mekanism:ethylene 也指向它。
//
// ⚠ 反应釜常规档 = 200~300t / 32~64 FE/t，同档对齐环氧树脂（200t/32）
// ⚠ 不 remove 任何 IE 配方：发酵机/精炼器保留为 IE 阶段的前置来路
// ============================================================

ServerEvents.recipes(event => {
	var hasIE = Platform.mods['immersiveengineering'] != null
	var hasMEK = Platform.mods['mekanism'] != null
	if (!hasIE || !hasMEK) return

	var ETHANOL = 'immersiveengineering:ethanol'
	var ACETALD = 'immersiveengineering:acetaldehyde'

	// --------------------------------------------------------
	// ① 乙醇：乙烯直接水合
	//    蒸汽走 mekanism:chemical（与煤焦油干馏同一种进料方式）
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:ethene', amount: 1000 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:steam', amount: 1000 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: ETHANOL, amount: 1000 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[乙醇] 反应釜：乙烯1000+蒸汽1000 → 乙醇1000（水合 200t/32）')

	// --------------------------------------------------------
	// ② 乙醛：乙醇氧化脱氢（免银板）
	//    IE 那台精炼器要银板做催化剂，MEK 侧只吃氧
	// --------------------------------------------------------
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: ETHANOL }, amount: 1000 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 500 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: ACETALD, amount: 1000 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[乙醛] 反应釜：乙醇1000+氧500 → 乙醛1000（氧化脱氢 200t/48，免银板）')
})
