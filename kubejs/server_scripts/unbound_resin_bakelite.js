// ============================================================
// 电木 / 聚乙烯  · 配方（server，/reload 热更新）
//
// 2026-12-06 15:34 修正（用户拍板）：电木【两条路线并存】，不是只留一条！
//   原 MMCR 反应釜链【保留】：
//     锯末×2 + 酚醛树脂250mB --反应釜 200t/16FE--> 液态电木500mB
//     液态电木250mB + IE板模具 --固化机 120t/60FE--> 电木片×1
//   新增 IE 阶段链（本次新增物品「电木混合物」）：
//     锯末×2 + 酚醛树脂250mB --IE灌装机--> 电木混合物×1
//     电木混合物×1 + IE板模具 --IE冲压机 2400FE--> 电木片×1
//   两条链都能产出同一「电木片」，玩家任选；聚乙烯链不动。
//
// 链路汇总：
//   [MMCR] 锯末×2 + 酚醛树脂250mB --反应釜--> 液态电木500mB
//          液态电木250mB + IE板模具 --固化机--> 电木片×1
//   [IE]   锯末×2 + 酚醛树脂250mB --灌装机--> 电木混合物×1
//          电木混合物 + IE板模具 --冲压机 2400FE--> 电木片×1
//   乙烯 1000 + 氧 200       --反应釜 160t/40FE--> 液态聚乙烯 1000mB
//   液态聚乙烯 500mB    + IE 板模具 --固化机 120t/50FE--> 聚乙烯片×1
//
// ⚠ 固化机两条配方在 jar 里（FluidSolidifierBlockEntity.RECIPES 静态表），
//   由 jarpatch/rebuild.py 注入，数据包/event.remove 都改不了；电木那条【保留在 jar】。
// ⚠ 本文件排序必须晚于 unbound_plate_roller.js（它会 remove 全部 metal_press）
// ⚠ 冲压配方必须写在 remove({type:metal_press}) 之后，否则被整类型删除清掉
// ⚠ event.remove({output:SHEET}) 只清 KubeJS/数据包来源，jar 固化机配方不受影响，
//   所以「反应釜→固化机」与「灌装机→冲压机」两条链可以并存。
// ============================================================

ServerEvents.recipes(event => {
	var hasIE = Platform.mods['immersiveengineering'] != null
	var hasMEK = Platform.mods['mekanism'] != null

	var SHEET = 'kubejs:bakelite_sheet'
	var MIXTURE = 'kubejs:bakelite_mixture'
	var MOLTEN_BAKELITE = 'kubejs:molten_bakelite'
	var POLY = 'kubejs:polyethylene_sheet'
	var MOLTEN_PE = 'kubejs:molten_polyethylene'
	// 锯末走 c:dusts/wood 标签：IE 锯木机锯原木的副产物（100% 稳定产出）
	var SAWDUST = { tag: 'c:dusts/wood' }

	// 兜底：清掉 KubeJS/数据包里电木片、聚乙烯片的其它来源（jar 固化机配方不受影响）
	event.remove({ output: SHEET })
	event.remove({ output: POLY })

	if (hasMEK) {
		// --------------------------------------------------------
		// ①【原有·保留】电木：酚醛树脂浸木粉，反应釜内成熔体
		//    真实电木就是「酚醛树脂 + 木粉填料」，加热加压固化成型；
		//    加热混料留在釜里，固化交给 jar 里固化机的板模具。
		// --------------------------------------------------------
		global.UB_CHEM_REACTOR(event, 200, [
				{ type: 'minecraft:item', io: 'input', item: SAWDUST, count: 2 },
				{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'immersiveengineering:phenolic_resin' }, amount: 250 },
				{ type: 'minecraft:fluid', io: 'output', stack: { id: MOLTEN_BAKELITE, amount: 500 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
			])
		console.info('[电木][MMCR·保留] 反应釜：锯末×2 + 酚醛树脂250mB → 液态电木500mB（200t/16）')

		// ----------------------------------------------------
		// ② 聚乙烯：乙烯聚合（保持不变）
		//    真实高压法（LDPE）：乙烯 150~250MPa / 200℃ + 微量氧作引发剂 → 熔体。
		// ----------------------------------------------------
		global.UB_CHEM_REACTOR(event, 160, [
				{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:ethene', amount: 1000 },
				{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 200 },
				{ type: 'minecraft:fluid', io: 'output', stack: { id: MOLTEN_PE, amount: 1000 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
			])
		console.info('[聚乙烯] 反应釜：乙烯1000 + 氧200 → 液态聚乙烯1000mB（聚合 160t/40）')

		// ----------------------------------------------------
		// ③ 酚醛树脂 · MEK 版（一锅法，保留）
		// ----------------------------------------------------
		global.UB_CHEM_REACTOR(event, 80, [
				{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:benzene' }, amount: 1000 },
				{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 500 },
				{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'immersiveengineering:acetaldehyde' }, amount: 500 },
				{ type: 'minecraft:fluid', io: 'output', stack: { id: 'immersiveengineering:phenolic_resin', amount: 1000 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
			])
		console.info('[电木] 反应釜：苯1000 + 氧500 + 乙醛500 → 酚醛树脂1000（80t/64，比 IE 快）')
	}

	// --------------------------------------------------------
	// ④【本次新增】电木混合物 → IE 灌装机（流体 + 物品 → 物品）
	//    真实电木 = 酚醛树脂浸木粉填料；灌装机把树脂浸到锯末里成湿料，
	//    再交 IE 冲压机 + 板模具压制固化成片。全程 IE 阶段，无 MEK 机器。
	//    与上面的 MMCR 反应釜链并存，玩家任选其一。
	// --------------------------------------------------------
	if (hasIE) {
		event.custom({
			type: 'immersiveengineering:bottling_machine',
			input: { basePredicate: SAWDUST, count: 2 },
			fluid: { tag: 'c:phenolic_resin', amount: 250 },
			results: [{ basePredicate: { item: MIXTURE }, count: 1 }]
		})
		console.info('[电木][IE·新增] IE灌装机：锯末×2 + 酚醛树脂250mB → 电木混合物×1')

		// ----------------------------------------------------
		// ⑤【本次新增】电木片：IE 冲压机 + IE 板模具（模具不消耗，装备在模具槽）
		//    2400 FE 压制，与 IE 原生板同规格。
		// ----------------------------------------------------
		event.custom({
			type: 'immersiveengineering:metal_press',
			energy: 2400,
			input: { basePredicate: { item: MIXTURE }, count: 1 },
			mold: 'immersiveengineering:mold_plate',
			result: { id: SHEET, count: 1 }
		})
		console.info('[电木][IE·新增] IE冲压机：电木混合物 + 板模具 → 电木片×1（2400FE）')
	}
})

// ------------------------------------------------------------
// 标签：电木片挂 c:plates/bakelite，后续配方统一引用
// ------------------------------------------------------------
ServerEvents.tags('item', event => {
	event.add('c:plates/bakelite', 'kubejs:bakelite_sheet')
})
