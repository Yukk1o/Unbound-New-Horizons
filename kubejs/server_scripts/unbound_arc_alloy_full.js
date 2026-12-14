// ============================================================
// 多方块·电弧合金炉：EIO 合金炉配方全量同步（2026-11-26 用户定稿）
//
// 把「EIO 合金炉有、而本多方块没有」的配方全部复制进来，1:1 同输入同产出。
// 能耗换算：fe_per_tick 统一 20 FE/t，tick_time = EIO 能耗 ÷ 20
//   → 单次总耗电与 EIO 原配方完全一致；本机优势 = 4 能量口格雷式超频 + 并行。
//   （A1 段的粉尘强化版仍保留，两套输入并存，JEI 里都能查到）
//
// 来源分组：
//   A. enderio jar 原版基础合金（锭输入版；soularium 的 soul_sand/soil 复合输入
//      mmcr 不支持，拆成两条）
//   B. enderio_evolution jar 进阶合金（vivid 已按包内改版：荧石粉替代珍珠）
//   C. enderio jar 玻璃/熔融石英全家桶（含 _alt 备选路线，原样保留）
//   D. 染料/杂项（EIO 合金炉原本就能做的非合金产物）
//   E. 包内已迁入 EIO 合金炉的自制配方（琥珀金/康铜/绝缘玻璃/耐热合金/船体板/
//      隔热瓦/陶瓷件/铜齿轮/铜管；光学玻璃 2026-12-05 改化学后已从本表移除）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['mmcr'] == null || Platform.mods['enderio'] == null) return

	var POOL = 'unboundmm:arc_alloy_furnace'
	var FE = 180
	var count = 0

	var add = function (key, inputs, outId, outCount, energy) {
		var req = inputs.map(function (i) {
			return {
				type: 'minecraft:item', io: 'input',
				item: i.tag ? { tag: i.tag } : { item: i.item },
				count: i.n
			}
		})
		req.push({ type: 'minecraft:item', io: 'output', stack: { id: outId, count: outCount } })
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: FE })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: POOL,
			tick_time: energy / FE,
			parallelized: true,
			requirements: req
		}).id('kubejs:mmcr_arc/' + key)
		count++
	}

	// --------------------------------------------------------
	// A. EIO 原版基础合金（锭输入版，与 A1 段粉尘版并存）
	// --------------------------------------------------------
	add('conductive_ingot', [{ tag: 'c:ingots/iron', n: 1 }, { tag: 'c:ingots/copper', n: 1 }], 'enderio:conductive_alloy_ingot', 2, 3200)
	add('redstone_ingot', [{ tag: 'c:dusts/redstone', n: 1 }, { tag: 'c:ingots/copper', n: 1 }], 'enderio:redstone_alloy_ingot', 1, 3200)
	add('dark_steel_ingot', [{ tag: 'c:ingots/iron', n: 1 }, { tag: 'c:dusts/coal', n: 1 }, { tag: 'c:obsidians', n: 1 }], 'enderio:dark_steel_ingot', 2, 3200)
	add('energetic_ingot', [{ tag: 'c:dusts/redstone', n: 1 }, { tag: 'c:ingots/conductive_alloy', n: 1 }, { tag: 'c:ingots/gold', n: 1 }], 'enderio:energetic_alloy_ingot', 2, 4800)
	add('pulsating_ingot', [{ tag: 'c:ingots/iron', n: 1 }, { tag: 'c:ender_pearls', n: 1 }], 'enderio:pulsating_alloy_ingot', 2, 4800)
	add('soularium_sand', [{ tag: 'c:ingots/gold', n: 1 }, { item: 'minecraft:soul_sand', n: 1 }], 'enderio:soularium_ingot', 1, 5600)
	add('soularium_soil', [{ tag: 'c:ingots/gold', n: 1 }, { item: 'minecraft:soul_soil', n: 1 }], 'enderio:soularium_ingot', 1, 5600)
	add('vibrant_ingot', [{ tag: 'c:ingots/energetic_alloy', n: 1 }, { tag: 'c:ender_pearls', n: 1 }, { tag: 'c:dusts/glowstone', n: 1 }], 'enderio:vibrant_alloy_ingot', 2, 5600)
	add('end_steel_ingot', [{ tag: 'c:end_stones', n: 1 }, { tag: 'c:ingots/dark_steel', n: 1 }, { tag: 'c:obsidians', n: 1 }], 'enderio:end_steel_ingot', 2, 6400)
	add('ender_pearl_compress', [{ tag: 'c:dusts/ender_pearl', n: 9 }], 'minecraft:ender_pearl', 1, 2000)

	// --------------------------------------------------------
	// B. EVO 进阶合金（vivid = 包内改版：蓄能银 + 荧石粉×4 → ×2，无珍珠）
	//    2026-12-06 粗钢锭退役：crude_steel / construction_alloy（含粗钢锭）
	//    两条已删除（见 unbound_crude_steel_cut.js），粗钢锭无产出配方。
	// --------------------------------------------------------
	add('energetic_silver_iron', [{ item: 'minecraft:redstone', n: 1 }, { item: 'minecraft:iron_ingot', n: 1 }, { item: 'minecraft:glowstone_dust', n: 1 }], 'enderio_evolution:energetic_silver_ingot', 1, 10000)
	add('energetic_silver_silver', [{ item: 'minecraft:redstone', n: 1 }, { tag: 'c:ingots/silver', n: 1 }, { item: 'minecraft:glowstone_dust', n: 1 }], 'enderio_evolution:energetic_silver_ingot', 1, 10000)
	add('vivid', [{ item: 'enderio_evolution:energetic_silver_ingot', n: 1 }, { item: 'minecraft:glowstone_dust', n: 4 }], 'enderio_evolution:vivid_alloy_ingot', 2, 10000)
	add('crystalline', [{ item: 'enderio:pulsating_powder', n: 1 }, { item: 'enderio:pulsating_alloy_ingot', n: 1 }, { item: 'enderio_evolution:vivid_alloy_ingot', n: 1 }], 'enderio_evolution:crystalline_alloy_ingot', 2, 10000)
	add('crystalline_from_vibrant', [{ item: 'enderio:pulsating_powder', n: 1 }, { item: 'enderio:pulsating_alloy_ingot', n: 1 }, { item: 'enderio:vibrant_alloy_ingot', n: 1 }], 'enderio_evolution:crystalline_alloy_ingot', 2, 10000)
	add('pink_slime_synthetic', [{ item: 'minecraft:slime_ball', n: 2 }, { item: 'enderio_evolution:crystalline_alloy_ingot', n: 1 }, { tag: 'c:dyes/pink', n: 1 }], 'enderio_evolution:crystalline_pink_slime_ingot', 1, 15000)
	add('melodic', [{ item: 'enderio_evolution:crystalline_pink_slime_ingot', n: 1 }, { item: 'minecraft:popped_chorus_fruit', n: 1 }, { item: 'enderio:end_steel_ingot', n: 1 }], 'enderio_evolution:melodic_alloy_ingot', 2, 10000)
	add('stellar', [{ item: 'minecraft:nether_star', n: 1 }, { item: 'enderio_evolution:melodic_alloy_ingot', n: 1 }, { item: 'minecraft:clay_ball', n: 4 }], 'enderio_evolution:stellar_alloy_ingot', 2, 20000)

	// --------------------------------------------------------
	// C. EIO 玻璃 / 熔融石英全家桶（含 _alt 备选路线，原样照搬）
	// --------------------------------------------------------
	add('clear_glass', [{ tag: 'c:glass_blocks/colorless', n: 1 }], 'enderio:clear_glass', 1, 3200)
	add('clear_glass_d_base', [{ item: 'enderio:clear_glass', n: 1 }, { tag: 'c:gems/amethyst', n: 4 }], 'enderio:clear_glass_d', 1, 1600)
	add('clear_glass_d_base_alt', [{ item: 'enderio:clear_glass', n: 1 }, { tag: 'c:storage_blocks/amethyst', n: 1 }], 'enderio:clear_glass_d', 1, 1600)
	add('clear_glass_d_main', [{ tag: 'c:glass_blocks/colorless', n: 1 }, { tag: 'c:gems/amethyst', n: 4 }], 'enderio:clear_glass_d', 1, 3200)
	add('clear_glass_d_main_alt', [{ tag: 'c:glass_blocks/colorless', n: 1 }, { tag: 'c:storage_blocks/amethyst', n: 1 }], 'enderio:clear_glass_d', 1, 3200)
	add('clear_glass_e_base', [{ item: 'enderio:clear_glass', n: 1 }, { tag: 'c:dusts/glowstone', n: 4 }], 'enderio:clear_glass_e', 1, 1600)
	add('clear_glass_e_base_alt', [{ item: 'enderio:clear_glass', n: 1 }, { item: 'minecraft:glowstone', n: 1 }], 'enderio:clear_glass_e', 1, 1600)
	add('clear_glass_e_main', [{ tag: 'c:glass_blocks/colorless', n: 1 }, { tag: 'c:dusts/glowstone', n: 4 }], 'enderio:clear_glass_e', 1, 3200)
	add('clear_glass_e_main_alt', [{ tag: 'c:glass_blocks/colorless', n: 1 }, { item: 'minecraft:glowstone', n: 1 }], 'enderio:clear_glass_e', 1, 3200)
	add('fused_quartz', [{ tag: 'c:gems/quartz', n: 4 }], 'enderio:fused_quartz', 1, 6400)
	add('fused_quartz_alt', [{ tag: 'c:storage_blocks/quartz', n: 1 }], 'enderio:fused_quartz', 1, 6400)
	add('fused_quartz_d_base', [{ item: 'enderio:fused_quartz', n: 1 }, { tag: 'c:gems/amethyst', n: 4 }], 'enderio:fused_quartz_d', 1, 3200)
	add('fused_quartz_d_base_alt', [{ item: 'enderio:fused_quartz', n: 1 }, { tag: 'c:storage_blocks/amethyst', n: 1 }], 'enderio:fused_quartz_d', 1, 3200)
	add('fused_quartz_d_main', [{ tag: 'c:gems/quartz', n: 4 }, { tag: 'c:gems/amethyst', n: 4 }], 'enderio:fused_quartz_d', 1, 6400)
	add('fused_quartz_d_main_alt', [{ tag: 'c:gems/quartz', n: 4 }, { tag: 'c:storage_blocks/amethyst', n: 1 }], 'enderio:fused_quartz_d', 1, 6400)
	add('fused_quartz_d_storage', [{ tag: 'c:storage_blocks/quartz', n: 1 }, { tag: 'c:gems/amethyst', n: 4 }], 'enderio:fused_quartz_d', 1, 6400)
	add('fused_quartz_d_storage_alt', [{ tag: 'c:storage_blocks/quartz', n: 1 }, { tag: 'c:storage_blocks/amethyst', n: 1 }], 'enderio:fused_quartz_d', 1, 6400)
	add('fused_quartz_e_base', [{ item: 'enderio:fused_quartz', n: 1 }, { tag: 'c:dusts/glowstone', n: 4 }], 'enderio:fused_quartz_e', 1, 3200)
	add('fused_quartz_e_base_alt', [{ item: 'enderio:fused_quartz', n: 1 }, { item: 'minecraft:glowstone', n: 1 }], 'enderio:fused_quartz_e', 1, 3200)
	add('fused_quartz_e_main', [{ tag: 'c:gems/quartz', n: 4 }, { tag: 'c:dusts/glowstone', n: 4 }], 'enderio:fused_quartz_e', 1, 6400)
	add('fused_quartz_e_main_alt', [{ tag: 'c:gems/quartz', n: 4 }, { item: 'minecraft:glowstone', n: 1 }], 'enderio:fused_quartz_e', 1, 6400)
	add('fused_quartz_e_storage', [{ tag: 'c:storage_blocks/quartz', n: 1 }, { tag: 'c:dusts/glowstone', n: 4 }], 'enderio:fused_quartz_e', 1, 6400)
	add('fused_quartz_e_storage_alt', [{ tag: 'c:storage_blocks/quartz', n: 1 }, { item: 'minecraft:glowstone', n: 1 }], 'enderio:fused_quartz_e', 1, 6400)

	// --------------------------------------------------------
	// D. 染料 / 杂项（EIO 合金炉原生非合金产物）
	// --------------------------------------------------------
	add('black_dye', [{ tag: 'c:dusts/coal', n: 1 }, { item: 'minecraft:egg', n: 1 }], 'minecraft:black_dye', 1, 1000)
	add('black_dye_double', [{ tag: 'c:dusts/coal', n: 2 }, { tag: 'c:slimeballs', n: 1 }], 'minecraft:black_dye', 2, 1600)
	add('brown_dye', [{ item: 'enderio:plant_matter_brown', n: 6 }, { item: 'minecraft:egg', n: 1 }], 'minecraft:brown_dye', 1, 1000)
	add('brown_dye_double', [{ item: 'enderio:plant_matter_brown', n: 12 }, { tag: 'c:slimeballs', n: 1 }], 'minecraft:brown_dye', 2, 1600)
	add('green_dye', [{ item: 'enderio:plant_matter_green', n: 6 }, { item: 'minecraft:egg', n: 1 }], 'minecraft:green_dye', 1, 1000)
	add('green_dye_double', [{ item: 'enderio:plant_matter_green', n: 12 }, { tag: 'c:slimeballs', n: 1 }], 'minecraft:green_dye', 2, 1600)
	add('red_dye', [{ item: 'minecraft:beetroot', n: 1 }, { item: 'minecraft:clay_ball', n: 3 }, { item: 'minecraft:egg', n: 6 }], 'minecraft:red_dye', 12, 1600)
	add('dead_bush', [{ tag: 'minecraft:saplings', n: 1 }], 'minecraft:dead_bush', 1, 500)
	add('industrial_insulation', [{ tag: 'c:dusts/lapis', n: 1 }, { tag: 'minecraft:wool', n: 1 }, { tag: 'enderio:insulation_metals', n: 1 }], 'enderio:industrial_insulation', 1, 3200)
	add('photovoltaic_plate', [{ item: 'enderio:photovoltaic_composite', n: 2 }], 'enderio:photovoltaic_plate', 1, 5600)

	// --------------------------------------------------------
	// E. 包内已迁入 EIO 合金炉的自制配方（源配方不动，多方块同步一份）
	// --------------------------------------------------------
	add('electrum', [{ tag: 'c:ingots/gold', n: 1 }, { tag: 'c:ingots/silver', n: 1 }], 'immersiveengineering:ingot_electrum', 2, 3200)
	add('constantan', [{ tag: 'c:ingots/copper', n: 1 }, { tag: 'c:ingots/nickel', n: 1 }], 'immersiveengineering:ingot_constantan', 2, 3200)
	add('insulating_glass', [{ tag: 'c:glass_blocks', n: 2 }, { tag: 'c:dusts/iron', n: 1 }], 'immersiveengineering:insulating_glass', 2, 3200)
	// heat_resist_alloy（耐热合金锭）：2026-12-05 起唯一来源（EIO 合金炉配方已删），
	// 岩浆膏换下界砖，产出 2 → 4
	add('heat_resist_alloy', [{ item: 'minecraft:iron_ingot', n: 2 }, { item: 'minecraft:copper_ingot', n: 2 }, { item: 'minecraft:brick', n: 2 }, { item: 'minecraft:nether_brick', n: 4 }], 'kubejs:heat_resist_alloy', 4, 4000)
	// hull_plate（蒙皮板）：2026-11-28 用户定稿已删 —— 唯一来源 = MMCR 基础冲压机冲压航天级复合材料锭
	add('heat_tile', [{ item: 'enderio:powdered_obsidian', n: 1 }, { tag: 'c:dusts/iron', n: 2 }, { tag: 'c:dusts/coal', n: 1 }], 'unbound:heat_tile', 2, 3200)
	add('ceramic_insulator_blank', [{ item: 'minecraft:nether_brick', n: 3 }, { item: 'minecraft:clay_ball', n: 3 }, { item: 'minecraft:magma_cream', n: 3 }], 'kubejs:ceramic_insulator_blank', 3, 4800)
	add('ceramic_insulator_pad', [{ item: 'kubejs:ceramic_insulator_blank', n: 1 }], 'kubejs:ceramic_insulator_pad', 1, 1600)
	// copper_gear（航天级合金齿轮）：2026-11-29 用户定稿已删 —— 唯一来源 = MMCR 基础冲压机
	// copper_tube（铜管）：2026-12-06 用户定稿已删 —— 唯一来源 = 冲压机 + 弹壳模具
	//   见 unbound_plate_roller.js「铜管」段（IE 金属冲压机 + MMCR 冲压机 双版本）
	// optical_glass（光学玻璃）：2026-12-05 用户定稿已删 —— 改化学合成，
	//   见 unbound_optical_glass.js（反应釜熔体 → 流体固化机）

	console.info('[MMCR多方块] 电弧合金炉全量同步：新增 ' + count + ' 条 EIO 合金炉配方（1:1 同输入同产出，20FE/t）')
})
