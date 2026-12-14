// ============================================================
// 铌 · S4 湿法线配方（server，/reload 生效）  2026-12-10
//
//   原料入口：kubejs:dust_niobium（铌粉，矿链粉碎/洗净产物）
//   唯一出口：ltxi:niobium_ingot（高纯铌，替换旧铌锭老链）
//
//   ⓪ 萃取剂   BD2 化学反应釜      月露果×2 + 水×1000 → 寒酮×500
//   ① 酸浸   BD2 化学反应釜      铌粉×1 + 氢氟酸(气)×2000 → 铌酸液×1000
//   ② 萃取   LTX 化学实验室       铌酸液×1000 + 寒酮×500 → 五氧化二铌 Nb₂O₅ + 钽锭(副产) + 寒酮×400(回收)
//   ③ 铝热   BD2 铝热还原炉       五氧化二铌×1 + 铝粉×3 + 铁粉×1 → 铌铁×1 + 刚玉渣×1
//   ④ 精炼   BD2 电子束熔炼炉     铌铁×1 → ltxi:niobium_ingot×1
//
//   ⚠ 2026-12-10 用户约束：铌线所有多方块机器配方功率统一 2048 FE/t（1024×2）
//   ⚠ 氢氟酸走 mekanism:chemical 通道（BD2 化学釜 CHEM_IN 端口直吃气体）
//   ⚠ 萃取吃铌酸液流体（LTX chemical_reacting 的 fluid_ingredients）
//   ⚠ 2026-12-10 落地历史方案「月露果 → 寒酮 → S4-2 分离」：
//     寒酮是自创酮类萃取剂（现实原型 MIBK），单次萃取净耗 100mB（投 500 回收 400，80% 回收率），
//     即 2 个月露果压出的 500mB 可完成 5 次萃取。月露果物品形态 id = kubejs:moondew_seg0
// ============================================================

ServerEvents.recipes(event => {
	const ENERGY = fe => ({ type: 'neoforge:energy', io: 'input', fe_per_tick: fe })

	// ---------- ⓪ 寒酮：月露果 + 水 → 寒酮（低温水提，S4-2 铌钽分离的萃取剂） ----------
	global.UB_CHEM_REACTOR(event, 200, [
		{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:moondew_seg0' }, count: 2 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'minecraft:water' }, amount: 1000 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:cryoketone', amount: 500 } },
		ENERGY(2048)
	], 'kubejs:niobium/cryoketone_extraction')

	// ---------- ① 酸浸：Nb + HF → 铌酸液（氢氟酸浸出铌矿粉） ----------
	global.UB_CHEM_REACTOR(event, 400, [
		{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:dust_niobium' }, count: 1 },
		{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:hydrofluoric_acid', amount: 2000 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:niobium_solution', amount: 1000 } },
		ENERGY(2048)
	], 'kubejs:niobium/acid_leach')

	// ---------- ② 萃取：铌酸液 + 寒酮 → 五氧化二铌 + 钽锭（酮类溶剂萃取分离钽） ----------
	//   寒酮投 500 回收 400，净耗 100mB/次（80% 回收率，对齐历史设计的 20% 净消耗）
	event.custom({
		type: 'ltxi:chemical_reacting',
		craft_time: 400,
		fluid_ingredients: [
			{ amount: 1000, fluid: 'kubejs:niobium_solution' },
			{ amount: 500, fluid: 'kubejs:cryoketone' }
		],
		item_results: [
			// 2026-12-10 20:06 用户拍板：**删掉钽锭副产**（跑一趟铌线白送一个 T5 阶段锭太便宜）
			//   钽锭仍有独立来源：spaceploitation 原矿烧炼 / 行星矿物掉落 / HTR 灼热钽锭，
			//   所以删掉本条副产不会让 spaceploitation:tantalum_ingot 变成死物品。
			{ count: 1, id: 'kubejs:niobium_pentoxide' }
		],
		fluid_results: [
			{ id: 'kubejs:cryoketone', amount: 400 }
		]
	}).id('kubejs:niobium/solvent_extraction')

	// ---------- ③ 铝热还原：Nb2O5 + Al + Fe → 铌铁 + 刚玉渣 ----------
	event.custom({
		type: 'new_horizoncore:aluminothermic',
		priority: 0,
		duration: 600,
		inputs: {
			item: [
				{ content: { item: 'kubejs:niobium_pentoxide', count: 1 } },
				{ content: { tag: 'c:dusts/aluminum', count: 3 } },
				{ content: { tag: 'c:dusts/iron', count: 1 } }
			],
			forge_energy: [
				{ content: 2048, perTick: true }
			]
		},
		outputs: {
			item: [
				{ content: { item: 'kubejs:ferroniobium', count: 1 } },
				{ content: { item: 'kubejs:corundum_slag', count: 1 } }
			]
		}
	}).id('kubejs:niobium/aluminothermic_reduction')

	// ---------- ④ 电子束精炼：铌铁 → 高纯铌锭（真空电子束挥发 Fe/O/N） ----------
	event.custom({
		type: 'new_horizoncore:electron_beam',
		priority: 0,
		duration: 800,
		inputs: {
			item: [
				{ content: { item: 'kubejs:ferroniobium', count: 1 } }
			],
			forge_energy: [
				{ content: 2048, perTick: true }
			]
		},
		outputs: {
			item: [
				{ content: { item: 'ltxi:niobium_ingot', count: 1 } }
			]
		}
	}).id('kubejs:niobium/electron_beam_melting')

	console.info('[铌线湿法] 4 条配方已注册：酸浸 / 萃取 / 铝热还原 / 电子束精炼（2048 FE/t）')
})
