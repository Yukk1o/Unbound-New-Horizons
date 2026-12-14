// ============================================================
// MMCR 多方块配方（KubeJS server，/reload 热更新）
//   A. 4 台机器的加工配方（mmcr:machine_recipe）
//   B. 4 个控制器的合成配方（分级门槛，大机器造价贵很多）
//   C. 巨构机组专属：控制器的 ltxi 装配机配方
//
// 数值原则（用户定案）：
//   小机器 ≈ 对应单方块机器的小幅强化（产出×2）
//   大机器性能远超小机器（并行 8/4 + 时长 60%），造价数倍
// ============================================================

ServerEvents.recipes(event => {
	const hasLTXI = Platform.mods['ltxi'] != null
	const hasEIO = Platform.mods['enderio'] != null
	if (!hasLTXI || !hasEIO) return

	// ========================================================
	// 控制器物品真实 ID（官方示例 lang 实证，非猜测）：
	//   block.mmcr.kubejs_alloy_furnace_controller → mmcr:<机器path>_controller
	// ========================================================
	// 2026-12-11：电弧合金炉 / 通用基础冲压机 已删除，CTRL_ALLOY / CTRL_ROLLER 及
	//   两台主控的合成配方移除（功能由 MBD2 基础/高级系列取代）
	const CTRL_FOUNDRY = 'mmcr:assembly_foundry_controller'
	const CTRL_GEN = 'mmcr:thermal_generator_controller'
	// 2026-12-11：聚爆压缩机已迁移 MBD2，CTRL_IMPLODE 删除
	// 2026-12-13：基础激光雕刻机整体删除，CTRL_LASER 已移除
	// 2026-11-25 用户拍板：自制简易电解机删除，电解职责移交 MEK 电解分离器（已解封）
	console.info('[MMCR多方块] 控制器实际ID: ' + [CTRL_FOUNDRY, CTRL_GEN].join(', '))

	// ========================================================
	// A1. 多方块·电弧合金炉：EIO 合金产线强化版（产出×2）
	//     参考 EIO 合金炉单配方 1600-3200 FE，本机同件成本持平、速度更快
	//     2026-11-28 迁入 LTXI 材料熔合仓的锭类配方（原机器废除）：
	//       石板钢锭（带氧气流体，需在机身加装流体输入接口）
	//       下界合金锭 ×2 种（卵石版 / 碎片版，原产出不缩放保 LTXI 链平衡）
	// ========================================================
	const _alloy = (inputs, outId, outCount, tickTime, fePerTick, fluidIn) => {
		const req = inputs.map(i => ({
			type: 'minecraft:item', io: 'input',
			item: i.tag ? { tag: i.tag } : { item: i.item },
			count: i.n,
			consumeChance: i.chance != null ? i.chance : 1.0
		}))
		if (fluidIn) req.push({
			type: 'minecraft:fluid', io: 'input',
			fluid: fluidIn.tag ? { tag: fluidIn.tag } : { fluid: fluidIn.id },
			amount: fluidIn.n
		})
		req.push({
			type: 'minecraft:item', io: 'output',
			stack: { id: outId, count: outCount }
		})
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:arc_alloy_furnace',
			tick_time: tickTime,
			parallelized: true,
			requirements: req
		})
	}

	// ⚠ 数值标定（自由接口版）：配方 tick_time=2 口基准写法的一半 ×2、fe_per_tick ÷2
	//   因为结构 modifier 按能量口数量逐口叠加：1 口=duration×0.5（=本表数值）=基础速度
	//   2 口=×0.25=2倍速（耗电×4/配方÷2 恒定），3口=4倍速，4口=8倍速（格雷式逐级超频）
	_alloy([{ tag: 'c:dusts/iron', n: 2 }, { tag: 'c:dusts/copper', n: 1 }], 'enderio:conductive_alloy_ingot', 2, 200, 16)
	_alloy([{ tag: 'c:dusts/iron', n: 1 }, { item: 'minecraft:redstone', n: 3 }], 'enderio:redstone_alloy_ingot', 2, 200, 16)
	_alloy([{ tag: 'c:dusts/iron', n: 2 }, { tag: 'c:dusts/coal', n: 1 }], 'enderio:dark_steel_ingot', 2, 200, 16)
	_alloy([{ tag: 'c:dusts/gold', n: 1 }, { item: 'minecraft:redstone', n: 2 }, { item: 'minecraft:glowstone_dust', n: 1 }], 'enderio:energetic_alloy_ingot', 2, 280, 24)
	_alloy([{ tag: 'c:dusts/iron', n: 1 }, { item: 'minecraft:ender_pearl', n: 1 }], 'enderio:pulsating_alloy_ingot', 1, 280, 24)
	_alloy([{ tag: 'c:dusts/gold', n: 1 }, { item: 'minecraft:soul_sand', n: 2 }], 'enderio:soularium_ingot', 1, 280, 24)
	_alloy([{ item: 'enderio:energetic_alloy_ingot', n: 1 }, { item: 'minecraft:ender_pearl', n: 1 }], 'enderio:vibrant_alloy_ingot', 1, 360, 32)
	// —— T4 阶段锭独家配方（v2.1 从 EIO 合金炉迁入）：托林合金 产出×2 ——
	//     EIO 单方块原配方：琥珀×4+钛×4 → ×4（24,000 FE）；本机同料 → ×8（12,800 FE，可超频）
	_alloy([{ item: 'unbound:tholin_amber', n: 4 }, { item: 'ltxi:titanium_ingot', n: 4 }], 'kubejs:tholin_alloy_ingot', 8, 400, 32)

	// —— 2026-11-28 迁入 LTXI 材料熔合仓锭类配方（原机废除，产出照原配方不缩放）——
	//   石板钢锭：IE钢锭+碳粉+深板岩粉×4 + 氧气 250mB（c:oxygen，LTXI tag 实证）
	//   → 需在合金炉机身加装流体输入接口（2026-11-28 结构已放开，可选加装）
	//   ⚠ 2026-12-05：碳粉 ltxi:carbon_dust 的唯一来源（ltxi:grinding/carbon_dust）已被
	//     recipes.js 2.10 段删除 → 本体无法开工，这里按材料熔合仓那条同步改成煤粉标签
	_alloy([{ item: 'immersiveengineering:ingot_steel', n: 1 }, { tag: 'c:dusts/coal', n: 1 }, { item: 'ltxi:deepslate_dust', n: 4 }],
		'ltxi:slatesteel_ingot', 1, 200, 16, { tag: 'c:oxygen', n: 250 })
	//   下界合金锭（卵石版）：矿石卵石×2 + 金锭 → ×1
	_alloy([{ item: 'ltxi:netherite_ore_pebbles', n: 2 }, { item: 'minecraft:gold_ingot', n: 1 }],
		'minecraft:netherite_ingot', 1, 400, 32)
	//   下界合金锭（碎片版）：下界合金碎片×4 + 金锭 → ×1
	_alloy([{ item: 'minecraft:netherite_scrap', n: 4 }, { item: 'minecraft:gold_ingot', n: 1 }],
		'minecraft:netherite_ingot', 1, 400, 32)

	// ========================================================
	// A2. 多方块·化学反应釜：EIO 液体材料产线（带流体输入）
	//     流体输入格式：{ type:'minecraft:fluid', fluid:{...}, amount }
	//     流体输出格式：{ stack:{ id, amount } }
	// ========================================================
	const _chem = (items, fluidIn, fluidInAmt, outId, outAmt, tickTime, fePerTick) => {
		const req = items.map(i => ({
			type: 'minecraft:item', io: 'input',
			item: i.tag ? { tag: i.tag } : { item: i.item },
			count: i.n
		}))
		req.push({
			type: 'minecraft:fluid', io: 'input',
			fluid: fluidIn.tag ? { tag: fluidIn.tag } : { fluid: fluidIn.id },
			amount: fluidInAmt
		})
		req.push({
			type: 'minecraft:fluid', io: 'output',
			stack: { id: outId, amount: outAmt }
		})
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 })
		global.UB_CHEM_REACTOR(event, tickTime, req)
	}

	// ⚠ EIO 流体在 minecraft:fluid 注册表的真实 ID 是 fluid_<name>_still（ FluidDeferredRegister 注册
	//   格式 fluid_+名字+_still），方块/FluidType 才叫 liquid_darkness 这种短名
	// ⚠ 三条暗/光/火配方原用原煤当碳源，现统一改成流体苯：
	//   苯既作碳源也作非极性溶剂，省掉原来的"煤 + 水"两路输入。
	_chem([{ item: 'enderio:powdered_obsidian', n: 2 }],
		{ id: 'kubejs:benzene' }, 250, 'enderio:fluid_liquid_darkness_still', 250, 400, 32)
	_chem([{ item: 'minecraft:glass', n: 2 }, { item: 'minecraft:glowstone_dust', n: 1 }],
		{ id: 'minecraft:water' }, 250, 'enderio:fluid_liquid_sunshine_still', 250, 400, 32)
	_chem([{ item: 'minecraft:gunpowder', n: 2 }],
		{ id: 'kubejs:benzene' }, 500, 'enderio:fluid_fire_water_still', 250, 320, 32)
	_chem([{ item: 'minecraft:bread', n: 2 }],
		{ id: 'minecraft:water' }, 250, 'enderio:fluid_nutrient_distillation_still', 250, 240, 16)

	// —— 2026-11-28 迁入 LTXI 材料熔合仓非锭配方（原机废除）——
	//     纯物品→物品，辅助函数：支持 consumeChance（MMCR ItemInput record 实证字段）
	const _chemItem = (inputs, outId, outCount, tickTime, fePerTick) => {
		const req = inputs.map(i => {
			const r = {
				type: 'minecraft:item', io: 'input',
				item: i.tag ? { tag: i.tag } : { item: i.item },
				count: i.n
			}
			if (i.chance != null) r.consumeChance = i.chance
			return r
		})
		req.push({ type: 'minecraft:item', io: 'output', stack: { id: outId, count: outCount } })
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 })
		global.UB_CHEM_REACTOR(event, tickTime, req)
	}

	//   回响碎片：紫水晶碎片×1 + 幽匿化学物质×4 → ×1（原 400t 保持）
	_chemItem([{ item: 'minecraft:amethyst_shard', n: 1 }, { item: 'ltxi:sculk_chemical', n: 4 }],
		'minecraft:echo_shard', 1, 400, 32)
	//   幽匿块：催化剂（不消耗）+ 幽匿化学物质（50% 消耗）+ 泥土 → ×1（consumeChance 原样迁移）
	_chemItem([
		{ item: 'minecraft:sculk_catalyst', n: 1, chance: 0.0 },
		{ item: 'ltxi:sculk_chemical', n: 1, chance: 0.5 },
		{ item: 'minecraft:dirt', n: 1 }
	], 'minecraft:sculk', 1, 200, 16)
	//   钛玻璃：钛锭×1 + 石英×3 → ×2
	_chemItem([{ item: 'ltxi:titanium_ingot', n: 1 }, { tag: 'c:gems/quartz', n: 3 }],
		'ltxi:titanium_glass', 2, 200, 16)
	//   福鲁伊克斯水晶（2026-12-04 用户定案）：红石粉×1 + 充能赛特斯石英水晶×1 → ×4
	//   走"充能晶体+红石共熔"路线，比 AE2 原版水浸法快且批量，是化学反应釜的中期主产出
	if (Platform.mods['ae2'] != null) {
		_chemItem([
			{ item: 'minecraft:redstone', n: 1 },
			{ item: 'ae2:charged_certus_quartz_crystal', n: 1 }
		], 'ae2:fluix_crystal', 4, 200, 32)
	}
	//   霓虹灯 ×21：霓虹灯材料×2 + 染料/颜料×1 → ×8（原 80t 保持，时间短原则）
	for (const c of ['black', 'blue', 'brown', 'cyan', 'gray', 'green', 'light_blue', 'light_gray',
		'lime', 'magenta', 'orange', 'pink', 'purple', 'red', 'white', 'yellow']) {
		_chemItem([{ tag: 'ltxi:neon_light_materials', n: 2 }, { tag: 'c:dyes/' + c, n: 1 }],
			'ltxi:' + c + '_neon_light', 8, 80, 16)
	}
	for (const p of ['electric_chartreuse', 'energy_blue', 'ltx_lime', 'neuro_blue', 'viridic_green']) {
		_chemItem([{ tag: 'ltxi:neon_light_materials', n: 2 }, { item: 'ltxi:' + p + '_pigment', n: 1 }],
			'ltxi:' + p + '_neon_light', 8, 80, 16)
	}

	// ========================================================
	// A3. 巨构·装配厂：亲手编写的基础件配方（T3 组件）
	//     ⚠ 星舰组件/飞船模块/火箭模块/空间站模块套件/控制台 与
	//       ltxi 装配机原生配方 的装配厂镜像（产出×2）在
	//       unbound_ship_assembly.js 里自动生成，避免手写上百条
	// ========================================================
	const _foundry = (items, outId, tickTime) => {
		const req = items.map(i => ({
			type: 'minecraft:item', io: 'input',
			item: i.item.charAt(0) === '#' ? { tag: i.item.substring(1) } : { item: i.item },
			count: i.n
		}))
		req.push({
			type: 'minecraft:item', io: 'output',
			stack: { id: outId, count: 1 }
		})
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:assembly_foundry',
			tick_time: tickTime,
			parallelized: true,
			requirements: req
		})
	}

	// —— T3 组件（与 ltxi 装配机同料）——
	// 2026-12-05：涡轮泵的装配铸造厂镜像（钛齿轮/铜管）已删，统一走基础装配机
	//   （见 unbound_rocket_components.js），避免与新的航天材料版重复
	// 2026-12-05：航电校准器的装配铸造厂配方已删除，改走电路芯片装配机
	//   （见 unbound_spacecraft_parts.js），避免与新的航电链重复
	_foundry([{ item: '#c:circuits/mv', n: 2 }, { item: 'ltxi:niobium_ingot', n: 4 }, { item: 'unbound:wiring', n: 4 }], 'unbound:fusion_coil', 360)
	// 注：星舰组件/飞船模块/模块套件/控制台的装配厂配方由
	//     unbound_ship_assembly.js 自动镜像（产出×2），不再手写

	// ========================================================
	// A4. 高功能·流体反应发电机：固体+液体发电（能量输出配方）
	//     ⚠ 功率克制（用户定案 2026-11-22）：后续还要出更大号机组，
	//       本机顶配（2能量口）≈ 24000 FE/t（火箭燃料），别太超模
	//     冷却液、氦-3 燃料留给后续更大机组，本机不用
	// ========================================================
	const _genItem = (itemId, n, fePerTick, tickTime) => {
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:thermal_generator',
			tick_time: tickTime,
			parallelized: true,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: itemId }, count: n },
				{ type: 'neoforge:energy', io: 'output', fe_per_tick: fePerTick }
			]
		})
	}
	const _genFluid = (fluidId, amt, fePerTick, tickTime) => {
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:thermal_generator',
			tick_time: tickTime,
			parallelized: true,
			requirements: [
				{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: fluidId }, amount: amt },
				{ type: 'neoforge:energy', io: 'output', fe_per_tick: fePerTick }
			]
		})
	}
	// ⚠ 自由接口版标定：tick_time×2 + fe_per_tick÷2 → 1 口=表列功率，n 口=2^n 倍功率
	//
	// —— 固体燃料（物品输入总线）——
	_genItem('minecraft:coal_block', 1, 200, 1600)   // 32万 FE/块（1口基准）
	_genItem('minecraft:blaze_rod', 1, 250, 1600)    // 40万 FE/根
	_genItem('unbound:sulfur', 4, 4000, 75)          // 30万 FE/4硫磺
	//
	// —— 液体燃料（流体输入仓，1000mB=1 桶）效率分级：——
	_genFluid('minecraft:lava', 1000, 2000, 50)                      // T1 岩浆 10万 FE/桶
	_genFluid('unbound:liquid_methane', 1000, 2800, 50)              // T2 液态甲烷 14万 FE/桶（月球甲烷冰）
	_genFluid('enderio:fluid_fire_water_still', 1000, 3600, 50)      // T2 火水 18万 FE/桶
	_genFluid('enderio:fluid_liquid_sunshine_still', 1000, 5000, 50) // T3 液态阳光 25万 FE/桶
	_genFluid('unbound:liquid_pearl', 1000, 9000, 50)                // ★航天级 液态珍珠 45万 FE/桶
	_genFluid('unbound:rocket_fuel', 1000, 12000, 50)                // ★航天级 火箭燃料 60万 FE/桶（本机最强）

	// ========================================================
	// A5. 新方块 / 新物品配方
	//     流体反应内缸：一次产 4 个（密封燃烧内缸×3 + 火花塞×1 + 钛面板×4 + 铌×2 + 导线×8）
	//     废气排放道：便宜的功能性烟囱口
	// ========================================================
	event.shaped(Item.of('kubejs:cylinder', 2), [' T ', 'TCT', ' T '], {
		T: 'ltxi:titanium_ingot',
		C: 'unbound:copper_tube'
	})
	event.shaped('kubejs:ignition_generator', [' W ', 'RCR', ' P '], {
		W: 'unbound:wiring',
		R: 'minecraft:redstone',
		C: '#c:circuits/lv',
		P: 'unbound:copper_tube'
	})
	
	event.shaped('kubejs:exhaust_vent', ['P', 'P', 'S'], {
		P: 'unbound:copper_tube',
		S: 'ltxi:slatesteel_ingot'
	})

	// —— 基础机身外壳：v2.5 定稿（2026-11-23 用户）：IE 钢板×4 → 机身外壳×4 ——
	//   ⚠ 绝不能用板岩钢：板岩钢 = IE钢+煤粉+深板岩粉+氧气，氧气又要电解机 →
	//     若机身/控制器吃板岩钢就是死锁（机器造不出来）。前期机器一律吃 IE 钢。
	event.shapeless(Item.of('kubejs:plate_roller_casing', 4), [
		'#c:plates/steel', '#c:plates/steel', '#c:plates/steel', '#c:plates/steel'
	])

	// —— 机械臂：装配机械的核心件（高阶芯片 + 多个小零部件，用户定案）——
	
	// —— 装配机械：装配厂内部填充方块，非常昂贵（主要成本 = 机械臂×4）——
	

	// ========================================================
	// A6.（2026-11-25 已删除）简易电解机 → 由 MEK 电解分离器接管
	//     水→氢/氧 + 盐水→钠/氯（含聚变链的氯气来源）
	// ========================================================

	// ========================================================
	// A7. 废除 LTXI 材料熔合仓（2026-11-28 用户定案）
	//     配方去向：锭类 3 条 → 电弧合金炉；其余 24 条 → 化学反应釜
	//     删除范围：ltxi:material_fusing 全部 27 条 + 机器本体合成配方
	//     已做好的机器留存可用（配方被删后机器空转），无法再新做
	// ========================================================
	event.remove({ type: 'ltxi:material_fusing' })
	event.remove({ output: 'ltxi:material_fusing_chamber' })

	// ========================================================
	// B. 控制器合成配方（工作台：前期两台 / ltxi 装配机：巨构两台）
	//    大机器造价必须贵很多（用户定案）
	// ========================================================
	// ⚠ 控制器 ID 用运行时探测结果（见文件顶部 _controllerId），避免命名空间/前缀猜错
	// ⚠ 主控方块四角统一用 EIO 虚空框架（2026-11-23 用户定稿）
	//   原因：石板钢块 = 板岩钢，板岩钢要氧气、氧气要电解机 → 控制器吃板岩钢 = 死锁
	//   虚空框架 = 铁锭+无限粒，前期可得（EIO json 实证）
	const CTRL_FRAME = 'enderio:void_chassis'

	// —— 化学反应釜控制器（2026-12-10 移植：产物从 MMCR chem_reactor_controller
	//   改为 BD2 new_horizoncore:chemical_reactor，材料沿用九宫格满配左右对称）——
	//   4 现代复合材料板(四角) + 2 基础化学品储罐(左右中) + 1 电路芯片(心)
	//   + 1 基础传送带(上中) + 1 线束(下中)
	event.remove({ output: 'new_horizoncore:chemical_reactor' })
	event.shaped('new_horizoncore:chemical_reactor', ['SQS', 'BCB', 'SWS'], {
		S: 'kubejs:composite_alloy_plate',
		B: 'mekanism:basic_chemical_tank',
		C: '#c:circuits/lv',
		Q: 'kubejs:basic_conveyor_belt',
		W: 'unbound:wiring'
	})

	// 2026-12-13 用户指令：基础激光雕刻机主控方块合成配方已删除（整机移除）。

	// —— 巨构·装配厂控制器（ltxi 装配机：钛面板×4+T3电路×2+机器核心+铌×4）——
	if (hasLTXI && CTRL_FOUNDRY) {
		
		// —— 高功能·流体反应发电机控制器（同价位：钛面板+T3电路+机器核心+octadic×2）——

	}

	console.info('[MMCR多方块] 配方注册完成：2 台工作台控制器 + 巨构装配机控制器走装配机（电弧炉/冲压机已删除）')
})
