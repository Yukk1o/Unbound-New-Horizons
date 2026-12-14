// ============================================================
// SoC 硅晶圆升级线（A）+ 聚酰亚胺基板线（B）+ 电感新链  2026-12-11
//
//   2026-12-11 用户设计稿定稿（修订版总览：最终产物 = 精确电路 t3_circuit）：
//
//   A 线 · 晶圆/芯片（升级现有硅链，为月球/深空环境）：
//     硅晶圆(现有) → 外延硅晶圆(外延炉) → SOI 晶圆(水汽氧化+埋氧)
//     → SoC 裸片×2(多层互连·3层) → SoC 芯片(倒装焊封装)
//     外延原料：三氯硅烷(西门子法：硅粉+盐酸气) + 电子级氢
//   B 线 · 聚酰亚胺基板（LTX 电路底板作骨架）：
//     PI 树脂(PMDA+ODA) → PI 覆铜基板(热压叠层3层) → SoC 电路基板(+LTX电路底板)
//   电感新链（3 步，全部复用现有设备档；磁芯烧结与电容器 MLCC 同走 HTR）：
//     铁氧体粉(化学釜) → 铁氧体磁芯(HTR 烧结) → 电感×2(漆包铜线绕线+焊料·装配机)
//
//   精确电路终极配方（ltxi:t3_circuit 配方顶替，600t 档不变）五路主料：
//     SoC 芯片 + SoC 电路基板 + 集成电路 + 电感×2 + 电容器×2
//     （注册于 unbound_basic_assembler_recipes.js LT_KEEP，走 LT 电路芯片装配机）
//
//   ⚠ 数值按设计稿原样：化学釜 160t 档 / HTR 400·256 档 / 装配机 200t 档。
// ============================================================

ServerEvents.recipes(event => {
	// ═══════════ 电感新链（3 步 + 产线镜像）═══════════

	// ① 铁氧体粉：铁粉×2 + 镍粉×1 → ×3（开关电源磁芯标配，抗高频干扰；化学釜 160t / 180 FE/t）
	global.UB_CHEM_REACTOR(event, 160, [
		{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/iron' }, count: 2 },
		{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/nickel' }, count: 1 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:ferrite_powder', count: 3 } },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
	], 'kubejs:soc_flow/ferrite_powder')

	// ①b 铁氧体粉（LTX 搅拌机平行路线，2026-12-11 用户要求）：铁粉×2 + 镍粉×1 → ×3
	//    湿法混料（铁氧体工艺：氧化物球磨混浆），与化学釜路线并存；160t
	global.poolApi.regPoolRecipe(event, {
		type: 'ltxi:mixing',
		craft_time: 160,
		ingredients: [
			{ count: 2, item: 'mekanism:dust_iron' },
			{ count: 1, item: 'immersiveengineering:dust_nickel' }
		],
		item_results: [
			{ count: 3, id: 'kubejs:ferrite_powder' }
		]
	}).id('kubejs:soc_flow/ferrite_powder_mixing')

	// ② 铁氧体磁芯：铁氧体粉×2 → ×1（陶瓷工艺烧结致密化；HTR 400t / 256 FE/t，与电容器烧结同档）
	global.poolApi.regPoolRecipe(event, {
		type: 'new_horizoncore:htr',
		priority: 0,
		duration: 400,
		data: { htr_tier: 1 },
		inputs: {
			item: [{ content: { item: 'kubejs:ferrite_powder', count: 2 } }],
			forge_energy: [{ content: 256, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:ferrite_core', count: 1 } }]
		}
	}).id('kubejs:soc_flow/ferrite_core')

	// ③ 漆包铜线：铜线×2 + 树脂×1 → ×2（铜杆拉丝+绝缘漆漆覆；化学釜 160t / 150 FE/t）
	global.UB_CHEM_REACTOR(event, 160, [
		{ type: 'minecraft:item', io: 'input', item: { tag: 'c:wires/copper' }, count: 2 },
		{ type: 'minecraft:item', io: 'input', item: { tag: 'c:resins' }, count: 1 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:enameled_copper_wire', count: 2 } },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 150 }
	], 'kubejs:soc_flow/enameled_wire')

	// ④ 电感×2：漆包铜线×2 + 磁芯×1 + 焊料（液态焊锡 50mB）→ ×2（绕线+浸漆+焊引脚）
	//    LT 装配机 200t（注册见 LT_KEEP）/ 装配厂×4 镜像（产率沿二极管/电容档）
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:assembly_foundry',
		tick_time: 200,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:enameled_copper_wire' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:ferrite_core' }, count: 1 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:liquid_solder' }, amount: 50 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:inductor', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	}).id('kubejs:soc_flow/inductor_foundry')

	// ④b IE 工程师装配台·元件蓝图：→ ×1（蓝图档，产率沿二极管/电容）
	if (Platform.mods['immersiveengineering'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ basePredicate: { item: 'kubejs:enameled_copper_wire' }, count: 2 },
				{ item: 'kubejs:ferrite_core' }
			],
			result: { id: 'kubejs:inductor', count: 1 }
		})
	}

	// ═══════════ A 线 · 晶圆/芯片升级 ═══════════

	// L0 润滑剂：IE 杂酚油 100mB + IE 植物油 100mB → 润滑剂 200mB
	//    （皂化调和；化学釜 160t / 120 FE/t；SoC 裸片切割冷却/润滑介质）
	global.UB_CHEM_REACTOR(event, 160, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'immersiveengineering:creosote' }, amount: 100 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'immersiveengineering:plantoil' }, amount: 100 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:lubricant', amount: 200 } },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 120 }
	], 'kubejs:soc_flow/lubricant')

	// A0 三氯硅烷：硅粉 + 盐酸气 → 三氯硅烷 150mB（西门子法原料；化学釜 160t / 150 FE/t）
	global.UB_CHEM_REACTOR(event, 160, [
		{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/silicon' }, count: 1 },
		{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:hydrogen_chloride', amount: 250 },
		{ type: 'minecraft:fluid', io: 'output', fluid: { fluid: 'kubejs:trichlorosilane' }, amount: 150 },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 150 }
	], 'kubejs:soc_flow/trichlorosilane')

	// A1 外延硅晶圆：三氯硅烷 100mB + 电子级氢 100mB → ×1（外延炉 1100°C 气相沉积）
	//    挂 HTR（高温炉档），tier 1
	global.poolApi.regPoolRecipe(event, {
		type: 'new_horizoncore:htr',
		priority: 0,
		duration: 300,
		data: { htr_tier: 1 },
		inputs: {
			item: [{ content: { item: 'kubejs:silicon_wafer', count: 1 } }],
			fluid: [
				{ content: { fluid: 'kubejs:trichlorosilane', amount: 100 } },
				{ content: { fluid: 'mekanism:hydrogen', amount: 100 } }
			],
			forge_energy: [{ content: 256, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:epitaxial_wafer', count: 1 } }]
		}
	}).id('kubejs:soc_flow/epitaxial_wafer')

	// A2 SOI 晶圆（2026-12-11 用户要求改造：走电子束炼炉 + 加辅料）：
	//   外延硅晶圆 + 石英粉（二氧化硅源）+ 熔融二氧化硅 250mB（埋氧层熔封）
	//   + 氧气 50mB（水汽氧化）+ 水 100mB（表面钝化）
	//   电子束高真空退火使埋氧层致密化；电子束炉 2048 FE/t（沿铌精炼档）/ 400t
	global.poolApi.regPoolRecipe(event, {
		type: 'new_horizoncore:electron_beam',
		priority: 0,
		duration: 400,
		inputs: {
			item: [
				{ content: { item: 'kubejs:epitaxial_wafer', count: 1 } },
				{ content: { tag: 'c:dusts/quartz', count: 2 } }
			],
			fluid: [
				{ content: { fluid: 'kubejs:molten_silica', amount: 250 } },
				{ content: { fluid: 'mekanism:oxygen', amount: 50 } },
				{ content: { fluid: 'minecraft:water', amount: 100 } }
			],
			forge_energy: [{ content: 2048, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:soi_wafer', count: 1 } }]
		}
	}).id('kubejs:soc_flow/soi_wafer')

	// A3 SoC 裸片×2：SOI 晶圆 + 光刻胶 + 润滑剂 20mB（切割冷却）→ ×2（多层互连·3 层：直写光刻；高级激光 320 FE/t / 300t）
	global.poolApi.regPoolRecipe(event, {
		type: 'new_horizoncore:advanced_laser_cutting',
		priority: 0,
		duration: 300,
		inputs: {
			item: [
				{ content: { item: 'kubejs:soi_wafer', count: 1 } },
				{ content: { item: 'kubejs:photoresist', count: 1 } }
			],
			fluid: [
				{ content: { fluid: 'kubejs:lubricant', amount: 20 } }
			],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:soc_die', count: 2 } }]
		}
	}).id('kubejs:soc_flow/soc_die')

	// A4 SoC 芯片：SoC 裸片 + 铌溅射靶料×2（凸点/溅射层）+ 液态焊锡 25mB → ×1（倒装焊封装；高级装配 320 FE/t / 300t）
	global.poolApi.regPoolRecipe(event, {
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 300,
		inputs: {
			item: [
				{ content: { item: 'kubejs:soc_die', count: 1 } },
				{ content: { item: 'kubejs:niobium_sputtering_target', count: 2 } }
			],
			fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 25 } }],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:soc_chip', count: 1 } }]
		}
	}).id('kubejs:soc_flow/soc_chip')

	// ═══════════ B 线 · 聚酰亚胺基板 ═══════════

	// B0 PI 树脂×2：苯 + 乙烯（单体聚合缩合；化学釜 180t / 150 FE/t）
	//   苯 = kubejs 流体（Mek 10.7 无苯化学品）；乙烯 = Mek 化学品对应流体形态
	global.UB_CHEM_REACTOR(event, 180, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:benzene' }, amount: 100 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'mekanism:ethene' }, amount: 100 },
		{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:pi_resin', count: 2 } },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 150 }
	], 'kubejs:soc_flow/pi_resin')

	// B1 PI 覆铜基板：PI 树脂×3 + 铜板×2 → ×1（热压叠层 3 层；高级冲压 320 FE/t / 260t）
	global.poolApi.regPoolRecipe(event, {
		type: 'new_horizoncore:advanced_pressing',
		priority: 0,
		duration: 260,
		inputs: {
			item: [
				{ content: { item: 'kubejs:pi_resin', count: 3 } },
				{ content: { tag: 'c:plates/copper', count: 2 } }
			],
			forge_energy: [{ content: 320, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:pi_copper_clad', count: 1 } }]
		}
	}).id('kubejs:soc_flow/pi_copper_clad')

	// B2 SoC 电路基板：PI 覆铜基板 + LTX 电路底板 → ×1（高级装配 280 FE/t / 200t）
	global.poolApi.regPoolRecipe(event, {
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 200,
		inputs: {
			item: [
				{ content: { item: 'kubejs:pi_copper_clad', count: 1 } },
				{ content: { item: 'ltxi:circuit_board', count: 1 } }
			],
			forge_energy: [{ content: 280, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:soc_substrate', count: 1 } }]
		}
	}).id('kubejs:soc_flow/soc_substrate')

	// ═══════════ 旧多层 PCB 链退役（设计稿 B 线顶替）═══════════
	//   半固化片/多层敷铜板/涂胶多层板/精确电路板 4 条配方移除（B 线取代）；
	//   物品保留（已产出的仍可用），铌溅射靶材配方保留（电子束炉档位配方）。
	;['prepreg', 'multilayer_laminate', 'photoresist_coat', 'laser_etch'].forEach(suffix => {
		event.remove({ id: 'kubejs:circuit_flow/' + suffix })
	})

	console.info('[SoC电路线] 电感新链 4 条 + A线 5 条 + B线 3 条已注册；旧多层 PCB 链 4 条已退役')
})
