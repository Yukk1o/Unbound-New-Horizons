// ============================================================
// 硅链配方（server）  2026-11-26
//   ① MMCR 化学反应釜：任意沙(含红沙) → 250 mB 熔融二氧化硅（熔炼）
//   ② MEK 加压反应室(PRC)：1 沙 + 250 mB 熔融二氧化硅 + 200 mB 氢气
//                          → 1 硅粉 + 200 mB 水蒸汽(副产物，可冷凝回水闭环)
//   设计：全程 MEK + 本包 MMCR，零 IE/EIO
//
//   ⚠ 为什么第②步不是电解分离器（2026-11-26 改动说明）：
//     mekanism:separating 的输出 leftChemicalOutput / rightChemicalOutput
//     反编译确认类型都是 ChemicalStack（只认 mekanism:chemical 注册表里的化学品），
//     填物品会直接报 Unknown registry key in ResourceKey[mekanism:chemical]，
//     且本包没有 MEK 的 KubeJS 扩展、化学品也不能用数据包新增 → 物理上做不到。
//     PRC 是 MEK 里唯一「流体进 → 物品 + 化学品 同出」的机器，基础期即可造。
//
//   ⚠ PRC 字段（2026-11-26 第二次修正）：
//     mekanism:reaction 的 item_input / chemical_input 是【必填】，
//     jar 内 16 条原版 reaction 配方无一省略；只给 fluid_input + 输出会报
//     "No key chemical_input / No key item_input"。chemical_output 才是可选的。
//     energy_required 是【整次加工的总焦耳】，不是每 tick（原版 water_ethene 为 200）。
// ============================================================

ServerEvents.recipes(event => {
	// ---------- ① 化学反应釜：熔沙 ----------
	// 为何不用电弧合金炉：其壳面只通配 物品输入/输出 + 能量 接口，没有流体仓，
	// 流体输出无处可出；反应釜原生带 流体输入/输出仓，是包内唯一能吃「物品进→流体出」的多方块
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:item', io: 'input', item: { tag: 'minecraft:sand' }, count: 1 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:molten_silica', amount: 250 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])

	// ---------- ② 加压反应室：熔融硅石 + 砂料 + 氢气 → 硅粉 + 水蒸汽 ----------
	// 化学：SiO2(熔融) + 2H2 → Si + 2H2O(汽)，氢气来自 MEK 电解分离器（水电解），
	// 副产水蒸汽可经 旋转冷凝器 冷凝回水再电解，形成闭环。
	// item_input 填 1 沙：补充硅源的砂料（PRC 结构上必须有一格物品输入，非可选）
	event.custom({
		type: 'mekanism:reaction',
		item_input: { count: 1, tag: 'minecraft:sand' },
		fluid_input: { amount: 250, fluid: 'kubejs:molten_silica' },
		chemical_input: { amount: 200, chemical: 'mekanism:hydrogen' },
		item_output: { count: 1, id: 'kubejs:silicon_dust' },
		chemical_output: { amount: 200, id: 'mekanism:water_vapor' },
		duration: 200,
		energy_required: 20000
	}).id('kubejs:mek/silicon_from_molten_silica')
})
