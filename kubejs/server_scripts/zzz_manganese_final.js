// ============================================================
// S3 · 锰线前段配方（server，/reload 生效）  2026-12-11
//
//   起点：abyssia:manganese_powder（矿链终点 = 干净锰粉，S3 入口）
//   ① 焙烧   BD2 铝热还原炉  锰粉 + 煤粉 → 一氧化锰 MnO
//   ② 硫酸浸出 BD2 电子束熔炼炉  MnO + 硫酸 1000mB → 硫酸锰 MnSO4 晶体
//      ⚠ 2026-12-11 用户改：原走化学釜 85℃，改走电子束炉、跳过温度条件。
//        电子束炉槽位 2入/1出/2流体入/0流体出 → 产物只能是固体 MnSO4。
//   ③ 氧化中和除铁 BD2 化学反应釜  MnSO4 + 水 + 方解石 + MnO2 → 精制锰液
//   ④ 硫化净化   BD2 化学反应釜  精制锰液 + 硫粉 → 净化锰液
//   ⑤ 电解      LTX 电解离心机    净化锰液 1000mB → 电解锰片×1
//   ⑥ 烧制      HTR (tier3/MK3铌线圈) 电解锰片×2 → 锰锭×1（2000t = 100秒）
//      ⚠ 2026-12-11 用户定：锰锭必须用 HTR 的 MK3 铌线圈等级（htr_tier=3）才能烧制，
//        低档线圈被 HtrEvents 取消；tier≥3 需 ≥2 能量接口。恰好 MK3 无超档加成 → 100秒原样。
//
//   ⚠ 多方块机器功率统一 2048 FE/t（沿铌线档位）；HTR 烧制走 tier3 档 240 FE/t。
//   ⚠ 硫酸走流体通道 mekanism:sulfuric_acid（MEK 10.x chemical=fluid）。
// ============================================================

ServerEvents.recipes(event => {
	const ENERGY = fe => ({ type: 'neoforge:energy', io: 'input', fe_per_tick: fe })

	// ---------- ① 焙烧：MnO2 + C → MnO（铝热还原炉，3入/2出） ----------
	//   真实工艺：软锰矿粉在 ~800℃ 还原焙烧，煤粉作还原剂生成 MnO。
	event.custom({
		type: 'new_horizoncore:aluminothermic',
		priority: 0,
		duration: 400,
		inputs: {
			item: [
				{ content: { item: 'abyssia:manganese_powder', count: 2 } },
				{ content: { tag: 'c:dusts/coal', count: 1 } }
			],
			forge_energy: [{ content: 2048, perTick: true }]
		},
		outputs: {
			item: [
				{ content: { item: 'kubejs:manganese_monoxide', count: 2 } }
			]
		}
	}).id('kubejs:manganese/roasting')

	// ---------- ② 硫酸浸出：MnO + H2SO4 → MnSO4（电子束熔炼炉，2入/1出/2流体入/0出） ----------
	//   跳过温度条件：电子束炉高真空 + 电子束轰击直接完成浸出结晶。
	//   产物落固体晶体（电子束炉无流体输出槽）。
	event.custom({
		type: 'new_horizoncore:electron_beam',
		priority: 0,
		duration: 400,
		inputs: {
			item: [
				{ content: { item: 'kubejs:manganese_monoxide', count: 2 } }
			],
			fluid: [
				{ content: { fluid: 'mekanism:sulfuric_acid', amount: 1000 } }
			],
			forge_energy: [{ content: 2048, perTick: true }]
		},
		outputs: {
			item: [
				{ content: { item: 'kubejs:manganese_sulfate', count: 2 } }
			]
		}
	}).id('kubejs:manganese/sulfuric_leach')

	// ---------- ③ 氧化中和除铁：MnSO4 + H2O + CaCO3 + MnO2 → 精制锰液（化学釜） ----------
	//   软锰矿粉(MnO2)把 Fe2+ 氧化成 Fe3+，方解石(CaCO3)中和沉淀铁，出清液。
	global.UB_CHEM_REACTOR(event, 400, [
		{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:manganese_sulfate' }, count: 2 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'minecraft:water' }, amount: 1000 },
		{ type: 'minecraft:item', io: 'input', item: { item: 'abyssia:manganese_powder' }, count: 1 },
		{ type: 'minecraft:item', io: 'input', item: { item: 'minecraft:calcite' }, count: 1 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:refined_manganese_solution', amount: 1000 } },
		ENERGY(2048)
	], 'kubejs:manganese/oxidative_neutralization')

	// ---------- ④ 硫化净化：精制锰液 + S → 净化锰液（化学釜） ----------
	//   硫化物把重金属离子（Cu/Pb/Zn 等）沉淀除去，得到高纯硫酸锰液。
	global.UB_CHEM_REACTOR(event, 400, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:refined_manganese_solution' }, amount: 1000 },
		{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/sulfur' }, count: 1 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:purified_manganese_solution', amount: 1000 } },
		ENERGY(2048)
	], 'kubejs:manganese/sulfide_purification')

	// ---------- ⑤ 电解：净化锰液 → 电解锰片（LTX 电解离心机） ----------
	//   电解硫酸锰液，阴极析出金属锰片（对齐真实电解锰 4.6~4.8V 工艺）。
	event.custom({
		type: 'ltxi:electro_centrifuging',
		craft_time: 400,
		fluid_ingredients: [
			{ amount: 1000, fluid: 'kubejs:purified_manganese_solution' }
		],
		item_results: [
			{ count: 1, id: 'kubejs:manganese_flake' }
		]
	}).id('kubejs:manganese/electrolysis')

	// ---------- ⑥ 烧制：电解锰片×2 → 锰锭（HTR, tier3 = MK3 铌线圈, 100秒） ----------
	//   htr_tier=3 要求结构内最低线圈档 ≥3（MK3 铌线圈），低档线圈被 HtrEvents 取消；
	//   tier≥3 需 ≥2 个能量接口；恰好 MK3 无超档加成 → duration 2000t 原样生效。
	event.custom({
		type: 'new_horizoncore:htr',
		priority: 0,
		duration: 2000,
		data: { htr_tier: 3 },
		inputs: {
			item: [{ content: { item: 'kubejs:manganese_flake', count: 2 } }],
			forge_energy: [{ content: 240, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'abyssia:manganese_ingot', count: 1 } }]
		}
	}).id('new_horizoncore:htr/manganese_ingot')

	// ---------- ⑦ 718 合金锭：铌×4 + 镍×2 + 锰×1（HTR tier3 / MK3铌线圈, 120秒） ----------
	//   铌为主料（S4 高纯铌 ltxi:niobium_ingot），镍为基体，锰为脱氧/脱硫辅料（S3 终点 abyssia:manganese_ingot）。
	//   htr_tier=3 → 结构内最低线圈档 ≥3（MK3 铌线圈），低档线圈被 HtrEvents 取消；tier≥3 需 ≥2 能量接口。
	//   恰好 MK3 无超档加成 → duration 2400t = 120 秒原样生效。
	event.custom({
		type: 'new_horizoncore:htr',
		priority: 0,
		duration: 2400,
		data: { htr_tier: 3 },
		inputs: {
			item: [
				{ content: { item: 'ltxi:niobium_ingot', count: 4 } },
				{ content: { item: 'immersiveengineering:ingot_nickel', count: 2 } },
				{ content: { item: 'abyssia:manganese_ingot', count: 1 } }
			],
			forge_energy: [{ content: 240, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:alloy_718', count: 1 } }]
		}
	}).id('new_horizoncore:htr/alloy_718')

	// ---------- ⑧ 718 合金板：718锭 + IE板模具 → 板（高级冲压机专属，模具不消耗） ----------
	//   ⚠ 直接注册 advanced_pressing（不进 basic 池），基础冲压机无此配方。
	//   ⚠ 槽位 Spec(2入/1出)：2 物品入 = 718锭 + 板模具；1 物品出 = 718板。
	//   ⚠ 模具不消耗 = 输入模具 chance: 0.0（同 zz_unbound_series_mirror.applyMolds 写法）。
	//   ⚠ 高级档标准：320 FE/t；工时 320t = 16 秒（毕业材料，比航天板 240t 略高）。
	event.custom({
		type: 'new_horizoncore:advanced_pressing',
		priority: 0,
		duration: 320,
		inputs: {
			item: [
				{ content: { item: 'kubejs:alloy_718', count: 1 } },
				{ content: { item: 'immersiveengineering:mold_plate', count: 1 }, chance: 0.0 }
			],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:alloy_718_plate', count: 1 } }]
		}
	}).id('kubejs:alloy_718/advanced_press_plate')

	console.info('[S3锰线] 6 步 + 718合金收尾全注册：718锭=tier3 HTR / 718板=高级冲压专属（模具不消耗）')
})
