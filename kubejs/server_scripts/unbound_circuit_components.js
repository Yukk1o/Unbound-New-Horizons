// ============================================================
// 强化电路（ltxi:t2_circuit）手搓链 + 新增电子元件配方
// 2026-11-23 用户定稿（布局/配方全部由用户指定）
//
//   ┌──────── 强化电路 · 工作台 ────────┐
//   │ 电阻      二极管    电阻          │
//   │ 基础电路  金线      基础电路      │
//   │ 银螺栓    酚醛树脂电路板 银螺栓   │
//   └───────────────────────────────────┘   → 强化电路 ×1
//
// T1 可做性核对（第一章内全部可达，不用钛/铌/板岩钢/月球材料）：
//   电阻      = 红石 + 铁粒×2                     （recipes.js 3 段，工程师装配台·元件蓝图）
//   基础电路  = 钢螺栓×2+铝线+基础逻辑电路×2+酚醛板+电阻×2+二极管（unbound_circuit_substrate.js v2.5）
//   基础逻辑电路 = 真空管×3 + 电路基板 + 铜线×2   （IE component_electronic_adv，装配台蓝图）
//   金线      = 金板（锤压金锭）+ 剪线钳
//   银螺栓    = 银锭 + 螺栓模具 → 辊压机（T1 多方块，模具不消耗）
//   螺栓模具  = IE 钢板×2 + 剪线钳（装配台·模具蓝图 molds）
//   砷化镓粉  = 污浊砷化镓粉洗净（IE碎石机碾粗铝土矿 15% 副产 → 灌装机/富集室/炼药锅）
//   酚醛板    = 树脂基板 + IE 酚醛树脂 250mB（灌装机；流体链：乙醇→乙醛→+杂酚油→酚醛树脂）
//   电路基板  = 树脂基板 + 红石×2 + 金粒×2（工程师装配台·元件蓝图 ×2）
//   → 全程无钛、无铌、无板岩钢、无氧气
//
// 工程师装配台配方（immersiveengineering:blueprint, category=components）
//   需要「工程师蓝图（元件）」：铜锭 + 铅锭 + 铁锭 ／ 蓝染料×3 ／ 纸×3（IE 原生，未改）
//
// 两处 T1 死锁修正（见下方 0 / 1b 段）：
//   · 树脂：SAG 研磨原木 → 树脂（unbound_circuit_substrate.js，唯一来源，无手工替代）
//           但 SAG 要电容，电容原被迁到材料熔合室（要钛）→ 电路基板卡死，故恢复手搓电容
//
// 量产路线（酚醛板 2026-11-25 v2）：
//   IE 灌装机：树脂基板 + 酚醛树脂 250mB → ×1（主路线）
//   LT 装配机 ×2 / 大装配厂 ×4（树脂基板 + 同流体）—— 见文件 8 段
// T3 以上电路不再给工作台配方（只保留装配机/组装器，见文件末段护栏）
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['ltxi'] == null) return
	const hasEIO = Platform.mods['enderio_evolution'] != null || Platform.mods['enderio'] != null
	const hasIE = Platform.mods['immersiveengineering'] != null

	// IE 剪线钳已出局（本体配方删除+标签移出）：所有用到剪线钳的配方改走标签，
	// 由 4 把 new_horizoncore 自制剪线钳接管。标签内已无 IE 剪线钳。
	const WIRE_CUTTER = { tag: 'immersiveengineering:tools/wirecutters' }

	// --------------------------------------------------------
	// 0) 基础电容的 T1 手搓版（死锁修正，2026-11-23）
	//     2.13 把 basic_capacitor 迁进了材料熔合室，而熔合室要钛锭+钛齿轮
	//     → 连锁把 SAG / EIO 合金炉 / 斯特林 / 辊压机控制器 / 电解机
	//       全部卡在月球材料上，第一章的机器一台都造不出来。
	//     这里恢复 EIO 原版配方（无限粉×2 + 铜锭 + 金粒×4）当"应急手搓"：
	//     · 无限粉 = 深板岩丢火里烧（EIO fire_crafting，40%），纯 T1
	//     · 熔合室版 ×4 保留，仍是后期主流（更便宜）
	// --------------------------------------------------------
	if (hasEIO) {
		event.remove({ id: 'enderio:basic_capacitor' })
		global.poolApi.regPoolRecipe(event, {
			type: 'minecraft:crafting_shaped',
			pattern: [' NG', 'NIN', 'GN '],
			key: {
				G: { tag: 'c:dusts/grains_of_infinity' },
				I: { tag: 'c:ingots/copper' },
				N: { tag: 'c:nuggets/gold' }
			},
			result: { id: 'enderio:basic_capacitor', count: 1 }
		})
	}

	// --------------------------------------------------------
	// 1) 砷化镓（GaAs）获取链（2026-11-25 用户定稿）
	//    ★ 旧路线作废：末影研磨机（SAG，T1）碾铝土矿 25% 直接出干净砷化镓粉
	//    ★ 新路线：
	//      ① 只允许 **IE 碎石机（T2）及以上** 的粉碎机产出 —— T1 的 SAG 不给
	//         粗铝土矿 → IE 碎石机：碎铝块×2 +25% 碎铝块，**副产 15% 污浊砷化镓粉**
	//         （挂在 unbound_ore_chain.js 2 段的 IE 碎石机配方上，见那边 aluminum 分支）
	//      ② 粉碎机只出【污浊的砷化镓粉】—— 不能直接用，必须洗净（三个洗净口）：
	//         IE 灌装机 250mB 水 / MEK 富集室 / 水炼药锅右键
	//      ③ 洗净后才是【砷化镓粉】，只用于二极管
	//    镓是铝土矿的经典伴生金属，所以原料仍挂铝土矿（c:ores/aluminum）
	// --------------------------------------------------------
	if (hasEIO && hasIE) {
		// SAG 恢复原版产出（1 粗铝 + 33% 粗铝 + 15% 圆石），不再夹带 GaAs
		event.remove({ id: 'enderio:sag_milling/aluminum_ore' })
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:sag_milling',
			energy: 2400,
			bonus: 'none',
			input: { tag: 'c:ores/aluminum' },
			outputs: [
				{ item: { count: 1, tag: 'c:raw_materials/aluminum' } },
				{ chance: 0.33, item: { count: 1, tag: 'c:raw_materials/aluminum' } },
				{ chance: 0.15, item: { count: 1, id: 'minecraft:cobblestone' } }
			]
		})

		// 污浊粉标签在 unbound_ore_chain.js 的 ServerEvents.tags 段注册
		//   （⚠ 标签 event.add 只能写在 tags 事件里，写在 recipes 事件里会整脚本崩溃）

		// 洗净口 ①：IE 灌装机（水 250mB）
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:bottling_machine',
			input: { basePredicate: { item: 'kubejs:dirty_gallium_arsenide_dust' }, count: 1 },
			fluid: { tag: 'minecraft:water', amount: 250 },
			results: [{ basePredicate: { item: 'kubejs:gallium_arsenide_dust' }, count: 1 }]
		})
		// 洗净口 ②：MEK 富集室
		global.poolApi.regPoolRecipe(event, {
			type: 'mekanism:enriching',
			input: { count: 1, tag: 'c:dirty_dusts/gallium_arsenide' },
			output: { count: 1, id: 'kubejs:gallium_arsenide_dust' }
		})
		// 洗净口 ③（炼药锅）在 unbound_ore_chain.js 的 CAULDRON_WASH 表里
		console.info('[GaAs] 污浊粉洗净：IE灌装机(水250mB) / MEK富集室 / 炼药锅')

		// ----------------------------------------------------
		// 1b) T1 琥珀金（electrum）：EIO 合金炉 金锭+银锭 → ×2
		//     IE 原版琥珀金只有 电弧炉/合金窑 两条机器路，电弧炉是第二章机器
		//     → 强化电路（第一章）会死锁。EIO 合金炉本体无电路门槛（熔炉×4+
		//     铁齿轮+黑曜石+虚空框架），是本章可达的手摇合金方案。
		//     产出比与 IE 电弧炉一致（1:1 → 2），只是更慢、更吃电。
		// ----------------------------------------------------
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:alloy_smelting',
			energy: 3200,
			experience: 0.3,
			inputs: [
				{ count: 1, tag: 'c:ingots/gold' },
				{ count: 1, tag: 'c:ingots/silver' }
			],
			output: { count: 2, id: 'immersiveengineering:ingot_electrum' }
		})
	}

	// --------------------------------------------------------
	// 2) 金线：金板 + 剪线钳 → ×1（与 IE 铜线/琥珀金线同工序）
	// --------------------------------------------------------
	if (hasIE) {
		global.poolApi.regPoolRecipe(event, {
			type: 'minecraft:crafting_shapeless',
			ingredients: [{ tag: 'c:plates/gold' }, WIRE_CUTTER],
			result: { id: 'kubejs:gold_wire', count: 1 }
		})

		// ----------------------------------------------------
		// 3) 螺栓模具：工程师装配台【模具蓝图 molds】钢板×2 + 剪线钳 → ×1
		//    2026-11-25 修订：原工作台无序合成已删，改走 IE 模具蓝图
		//    （和 IE 原生 8 种模具同一个台子、同一套流程，只是钢板少一块，
		//      定位仍是辊压机专用模具）
		// ----------------------------------------------------
		event.remove({ output: 'kubejs:bolt_mold' })
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'molds',
			inputs: [
				{ basePredicate: { tag: 'c:plates/steel' }, count: 2 },
				{ tag: 'immersiveengineering:tools/wirecutters' }
			],
			result: { id: 'kubejs:bolt_mold', count: 1 }
		})
		console.info('[电路元件] 螺栓模具：装配台模具蓝图（钢板×2 + 剪线钳，工作台配方已删）')

		// ----------------------------------------------------
		// 3b) 电极模具（2026-12-16 用户定稿）：压阳极芯/阴极芯专用
		//     工程师装配台【模具蓝图 molds】钢板×3 + 剪线钳 → ×1
		//     与 IE 原生 8 种模具同工序（模具蓝图、工具不消耗）
		// ----------------------------------------------------
		event.remove({ output: 'kubejs:electrode_mold' })
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'molds',
			inputs: [
				{ basePredicate: { tag: 'c:plates/steel' }, count: 3 },
				{ tag: 'immersiveengineering:tools/wirecutters' }
			],
			result: { id: 'kubejs:electrode_mold', count: 1 }
		})
		console.info('[电路元件] 电极模具：装配台模具蓝图（钢板×3 + 剪线钳）')

		// ----------------------------------------------------
		// 4) 银螺栓：辊压机 + 螺栓模具
		//    ⚠ 模具永不消耗（用户硬性规则）：模具 input×1 + output×1，净零
		//    银锭×1 → 银螺栓×4（8 秒，28 FE/t，与板材同配置）
		// ----------------------------------------------------
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:plate_roller',
			tick_time: 160,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/silver' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:bolt_mold' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:silver_bolt', count: 4 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:bolt_mold', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
			]
		})

		// ----------------------------------------------------
		// 4b) 钢螺栓：与银螺栓完全同工序（2026-11-24 用户要求）
		//     钢锭×1 → 钢螺栓×4（8 秒，28 FE/t，模具不消耗）
		// ----------------------------------------------------
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:plate_roller',
			tick_time: 160,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/steel' }, count: 1 },
				{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:bolt_mold' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:steel_bolt', count: 4 } },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:bolt_mold', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
			]
		})
	}

	// --------------------------------------------------------
	// 4c) 基础逻辑电路（immersiveengineering:component_electronic_adv，2026-11-24 定稿）
	//   ★ 用户发现：IE 原版就有这件「高级电子元件」，本包不该重复造物品
	//     → 原 kubejs:tube_logic_board 已删除（物品注册 / 贴图 / lang / 全部引用一并换掉）
	//     → 这件直接改显示名「基础逻辑电路」（lang 覆盖见
	//        kubejs/assets/immersiveengineering/lang/），配方改成真空管集成板
	//
	//   原版配方 = 塑料板 + 真空管×2 + 铝线（塑料板在本包无来源 → 本来就是死配方）
	//   新配方 = 真空管×3 + 电路基板×1 + 铜线×2 → ×1（2026-11-28：树脂基板→电路基板）
	//     a) 工程师装配台【元件蓝图 components】→ ×1（焊接工序不能手搓）
	//     b) LT 装配机 → ×2 / 大装配厂 → ×4（见 8) 段 asmAndFoundry）
	//
	//   ⚠ 波及面（自动生效，因为原版这些配方本来就吃这件物品）：
	//     逻辑单元、分拣器 item_batcher、机器接口 machine_interface、
	//     共振工程块 resonanz_engineering、特斯拉线圈、磁轨炮、
	//     枪炮塔/化学炮塔、电力背包磁铁/特斯拉升级
	//     → 即"所有按真空管集成的 IE 控制类机器，现在都要真空管集成电路"
	// --------------------------------------------------------
	if (hasIE) {
		event.remove({ id: 'immersiveengineering:blueprint/component_electronic_adv' })
		event.remove({ output: 'immersiveengineering:component_electronic_adv' })
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ basePredicate: { item: 'immersiveengineering:electron_tube' }, count: 3 },
				{ item: 'kubejs:circuit_substrate' },
				{ basePredicate: { tag: 'c:wires/copper' }, count: 2 }
			],
			result: { id: 'immersiveengineering:component_electronic_adv', count: 1 }
		})
		console.info('[基础逻辑电路] 工程师装配台（元件蓝图）：真空管×3 + 电路基板 + 铜线×2 → ×1')

		// 逻辑单元：原「4 真空管 + 基础工程块」→「基础逻辑电路×1 + 基础工程块×1」
		//   语义：基础逻辑电路 = 已经焊好的真空管集成板，逻辑单元 = 插这块板的机座
		event.remove({ id: 'immersiveengineering:crafting/logic_unit' })
		event.remove({ output: 'immersiveengineering:logic_unit' })
		event.shaped('immersiveengineering:logic_unit', ['L', 'W'], {
			L: 'immersiveengineering:component_electronic_adv',
			W: 'immersiveengineering:basic_engineering'
		})
		console.info('[基础逻辑电路] 逻辑单元改为：基础逻辑电路×1 + 基础工程块×1')
	}

	// --------------------------------------------------------
	// 5) 二极管：工程师装配台·元件蓝图（2026-11-25 用户定稿）
	//    原工作台无序配方已删 —— 半导体封装是焊接/键合工序，必须上装配台
	//    真实二极管构成（本次考究后重排）：
	//      ① 半导体晶片 die  = 砷化镓粉（GaAs 直接带隙，肖特基/LED/高频管主流材料）
	//      ② 引线框架/引脚    = 铜线×3（铜合金引脚，镀锡）
	//      ③ 键合丝 bonding   = 铝线×1（功率二极管用铝丝超声键合，替代金线以降本）
	//      ④ 封装/钝化        = 树脂×3（黑色环氧封装，保护 PN 结不受潮）
	//    → 砷化镓粉×1 + 铜线×3 + 铝线×1 + 树脂×3 → 二极管×1
	// --------------------------------------------------------
	if (hasIE) {
		event.remove({ output: 'kubejs:diode' })
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ basePredicate: { item: 'kubejs:gallium_arsenide_dust' }, count: 1 },
				{ basePredicate: { tag: 'c:wires/copper' }, count: 3 },
				{ basePredicate: { tag: 'c:wires/aluminum' }, count: 1 },
				{ basePredicate: { tag: 'c:resins' }, count: 3 }
			],
			result: { id: 'kubejs:diode', count: 1 }
		})
		console.info('[电路元件] 二极管：工程师装配台·元件蓝图（砷化镓粉 + 铜线×3 + 铝线 + 树脂×3）')
	}

	// --------------------------------------------------------
	// 6) 酚醛树脂电路板（2026-11-25 v2 用户定稿）
	//    IE 灌装机：树脂基板×1 + IE 酚醛树脂流体 250mB → 酚醛树脂电路板×1
	//    （原装配台蓝图版 / 化学反应器版已删）
	//    流体链（IE 精炼器）：乙醇→(银板催化)→乙醛→(+杂酚油)→酚醛树脂
	//    用量对齐 IE 自家罐装机标准（duroplast 板也是 250mB）
	// --------------------------------------------------------
	if (hasIE) {
		event.remove({ output: 'kubejs:phenolic_circuit_board' })
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:bottling_machine',
			input: { item: 'kubejs:resin_board' },
			fluid: { amount: 250, tag: 'c:phenolic_resin' },
			results: [{ id: 'kubejs:phenolic_circuit_board', count: 1 }]
		})
		console.info('[强化电路] 灌装机：树脂基板×1 + 酚醛树脂 250mB → 酚醛树脂电路板×1')
	}

	// --------------------------------------------------------
	// 7) 强化电路 → 已重制为「精英电路芯片」（2026-11-28，见文末 10) 段）
	//    旧版（电阻×4+二极管+基础电路×2+金线+银螺栓×2+酚醛板）已删，
	//    新配方材料全链自产：电路芯片×2 + 环氧基板×1 + 银螺栓×2
	//    + 二极管×1 + 电容器×2 + 集成电路×1，FR-4 基板从这里接入电路升级链
	// --------------------------------------------------------

	// --------------------------------------------------------
	// 8) LT 装配机 + 大装配厂（巨构）量产线：电阻/真空管/二极管/酚醛板/电路基板
	//    产出梯度（沿用本包既有规则）：
	//      工程师装配台（蓝图）= 基准
	//      LT 装配机         = 基准 ×2
	//      大装配厂（多方块） = 装配机 ×2（与 unbound_ship_assembly.js 的镜像规则一致）
	//    ⚠ 真空管产出是 ltxi: 前缀 → unbound_ship_assembly.js 会自动镜像到
	//      大装配厂（×2 → 12），所以这里【只登记装配机版】，避免重复配方
	// --------------------------------------------------------
	function asmAndFoundry(outId, ings, baseCount, time, fluids) {
		// fluids（可选）：[{ tag: 'c:xxx' }] 或 [{ fluid: 'mod:id', amount: 250 }]，默认 250mB
		// LT 装配机（单方块，6 格配料上限）
		var asm = {
			type: 'ltxi:assembling',
			craft_time: time,
			ingredients: ings,
			item_results: [{ count: baseCount * 2, id: outId }]
		}
		if (fluids && fluids.length) {
			asm.fluid_ingredients = fluids.map(function (f) {
				var e = { amount: f.amount || 250 }
				if (f.tag) e.tag = f.tag
				else e.fluid = f.fluid
				return e
			})
		}
		// 2026-12-05：LT 装配机版已停用（配方整体搬到基础装配机），只保留大装配厂镜像
		// event.custom(asm)
		// 大装配厂镜像（mmcr 多方块，可并行，192 FE/t）
		var req = ings.map(function (g) {
			return {
				type: 'minecraft:item',
				io: 'input',
				item: g.tag ? { tag: g.tag } : { item: g.item },
				count: g.count
			}
		})
		if (fluids && fluids.length) {
			fluids.forEach(function (f) {
				req.push({
					type: 'minecraft:fluid',
					io: 'input',
					fluid: f.tag ? { tag: f.tag } : { fluid: f.fluid },
					amount: f.amount || 250
				})
			})
		}
		req.push({ type: 'minecraft:item', io: 'output', stack: { id: outId, count: baseCount * 4 } })
		req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:assembly_foundry',
			tick_time: time,
			parallelized: true,
			requirements: req
		})
	}

	// 电阻：红石 + 铁粒×2 → 装配机2 / 装配厂4
	asmAndFoundry('kubejs:resistor', [
		{ tag: 'c:dusts/redstone', count: 1 },
		{ item: 'minecraft:iron_nugget', count: 2 }
	], 1, 100)

	// 电感器：2026-12-11 设计稿定稿改走「电感新链」（铁氧体粉→磁芯→漆包铜线绕线），
	//   配方见 unbound_soc_circuit_flow.js；此处旧简化版（铜线+铁粒）删除

	// 真空管（2026-11-24 改料）：玻璃 + 镍板 + 阳电芯 + 阴电芯
	//   红石粉 → 阴电芯（kubejs:cathode_cell）、铜线 → 阳电芯（kubejs:anode_cell）
	//   两个电芯唯一来源 = IE 冲压机 + 线缆模具（见 unbound_plate_roller.js）
	//   a) IE 工程师装配台·元件蓝图：→ ×3
	if (hasIE) {
		event.remove({ id: 'immersiveengineering:blueprint/electron_tube' })
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ tag: 'c:glass_blocks' },
				{ tag: 'c:plates/nickel' },
				{ item: 'kubejs:anode_cell' },
				{ item: 'kubejs:cathode_cell' }
			],
			result: { id: 'immersiveengineering:electron_tube', count: 3 }
		})
	}
	//   b) LT 装配机：→ ×6（大装配厂自动镜像 ×12）
	

	// 二极管：砷化镓粉 + 铜线×3 + 铝线 + 树脂×3 → 装配机2 / 装配厂4
	//   （2026-11-25 与装配台蓝图同步：铜线 4 → 3，+ 铝线键合丝）
	asmAndFoundry('kubejs:diode', [
		{ item: 'kubejs:gallium_arsenide_dust', count: 1 },
		{ tag: 'c:wires/copper', count: 3 },
		{ tag: 'c:wires/aluminum', count: 1 },
		{ tag: 'c:resins', count: 3 }
	], 1, 200)

	// 酚醛树脂电路板（2026-11-25 v2 同步）：树脂基板 + 酚醛树脂 250mB → 装配机2 / 装配厂4
	//   与灌装机版同原料（树脂基板 + IE 酚醛树脂流体）
	asmAndFoundry('kubejs:phenolic_circuit_board', [
		{ item: 'kubejs:resin_board', count: 1 }
	], 1, 300, [{ tag: 'c:phenolic_resin' }])

	// 电路基板：树脂基板 + 红石×2 + 金粒×2 → 装配机4（蓝图2×2）/ 装配厂8
	asmAndFoundry('kubejs:circuit_substrate', [
		{ item: 'kubejs:resin_board', count: 1 },
		{ item: 'minecraft:redstone', count: 2 },
		{ item: 'minecraft:gold_nugget', count: 2 }
	], 2, 200)

	// --------------------------------------------------------
	// 现代化电路基板（2026-11-28 新增）：酚醛树脂电路板 + 铜线×2 + 电阻×2
	//   a) 工程师装配台【元件蓝图】→ ×1
	//   b) LT 装配机 → ×2 / 大装配厂 → ×4（asmAndFoundry）
	//   产率梯度对齐基础逻辑电路（蓝图1 → 装配机2 → 装配厂4），240t 焊接档
	// --------------------------------------------------------
	if (hasIE) {
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ item: 'kubejs:phenolic_circuit_board' },
				{ basePredicate: { tag: 'c:wires/copper' }, count: 2 },
				{ basePredicate: { item: 'kubejs:resistor' }, count: 2 }
			],
			result: { id: 'kubejs:modern_circuit_substrate', count: 1 }
		})
		console.info('[现代化电路基板] 工程师装配台（元件蓝图）：酚醛树脂电路板 + 铜线×2 + 电阻×2 → ×1')
	}
	asmAndFoundry('kubejs:modern_circuit_substrate', [
		{ item: 'kubejs:phenolic_circuit_board', count: 1 },
		{ tag: 'c:wires/copper', count: 2 },
		{ item: 'kubejs:resistor', count: 2 }
	], 1, 240)
	console.info('[现代化电路基板] 装配机×2 / 大装配厂×4 已注册')

	// 基础逻辑电路（IE component_electronic_adv）：真空管×3 + 树脂基板 + 铜线×2 → 装配机2 / 装配厂4
	//   基准 ×1 与 4c) 的工程师装配台蓝图对齐；梯度同真空管（蓝图3→装配机6→装配厂12）
	//   焊接工序：装配机 12 秒（240t），比真空管（200t）再慢一档
	asmAndFoundry('immersiveengineering:component_electronic_adv', [
		{ item: 'immersiveengineering:electron_tube', count: 3 },
		{ item: 'kubejs:circuit_substrate', count: 1 },
		{ tag: 'c:wires/copper', count: 2 }
	], 1, 240)

	// --------------------------------------------------------
	// 9) 护栏：T3 及以上电路禁止任何工作台配方（只能走装配机/组装器）
	//    ltxi 原版 T3/T4/T5 本来就是 assembling / fabricating 专属，
	//    这里做一次清除兜底，防止后续版本或联动 mod 加回手搓配方。
	// --------------------------------------------------------
	const HIGH_CIRCUITS = ['ltxi:t3_circuit', 'ltxi:t4_circuit', 'ltxi:t5_circuit', 'kubejs:abyss_circuit']
	let wiped = 0
	HIGH_CIRCUITS.forEach(function (o) {
		var before = 0
		try {
			event.forEachRecipe({ type: 'minecraft:crafting_shaped', output: o }, function () { before++ })
			event.forEachRecipe({ type: 'minecraft:crafting_shapeless', output: o }, function () { before++ })
		} catch (e) { }
		try { event.remove({ type: 'minecraft:crafting_shaped', output: o }) } catch (e) { }
		try { event.remove({ type: 'minecraft:crafting_shapeless', output: o }) } catch (e) { }
		wiped += before
	})
	console.info('[强化电路] T3+ 电路工作台配方清理：' + wiped + ' 条（精确电路/纳米核心/现实虚拟/深渊核心 只允许机器制造）')

	// --------------------------------------------------------
	// 10) 强化电路重制（2026-11-28 用户定案）：
	//     · 改名：强化电路 → 精英电路芯片（kubejs/assets/ltxi/lang 双语覆盖）
	//     · 原 LTXI 两条配方（工作台钛金版 / 装配机电路板钛版）删除
	//     · 新配方材料（全链自产）：电路芯片×2 + 环氧树脂基板×1 + 银螺栓×2
	//       + 二极管×1 + 电容器×2 + 集成电路×1
	//     · 工作台 3×3 对称摆法（配方摆法铁律）：
	//         T B T      四角：电路芯片×2（上）+ 电容器×2（下）= 主体件
	//         D F I      上下中线：银螺栓×2（紧固件）
	//         C B C      左右中线：二极管 / 集成电路（功能件）；中心：环氧树脂电路板（核心）
	//     · 产出保持原档：工作台 ×1 / 装配机 ×2（craft_time 300 不变）
	// --------------------------------------------------------
	event.remove({ output: 'ltxi:t2_circuit' })
	event.shaped(Item.of('ltxi:t2_circuit', 1), ['TBT', 'DFI', 'CBC'], {
		T: '#c:circuits/lv',
		B: 'kubejs:silver_bolt',
		D: 'kubejs:diode',
		F: 'kubejs:epoxy_resin_circuit_board',
		I: 'kubejs:integrated_circuit',
		C: 'kubejs:capacitor'
	})
	
	console.info('[精英电路芯片] t2_circuit 重制：工作台×1 / 装配机×2（芯片2+电路板1+银螺栓2+二极管1+电容2+集成电路1）')

	// --------------------------------------------------------
	// 10b) 电路芯片（ltxi:t1_circuit）双装配机配方（2026-11-28 用户定案）
	//     环氧树脂电路板×1 + 钢螺栓×2 + 集成电路×1 + 电阻×2
	//     + 环氧树脂 150mB → ×4（仅限 LT 装配机 + MMR 装配厂，两台都产 4）
	// --------------------------------------------------------
	// a) LT 装配机（ltxi:assembling）
	
	// b) MMR 装配厂（unboundmm:assembly_foundry，192 FE/t）
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:assembly_foundry',
		tick_time: 200,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:epoxy_resin_circuit_board' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:steel_bolt' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:integrated_circuit' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:resistor' }, count: 2 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:epoxy_resin' }, amount: 150 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'ltxi:t1_circuit', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})
	console.info('[电路芯片] t1_circuit 双装配机配方：电路板1+钢螺栓2+集成电路1+电阻2+环氧150mB → ×4')

	// --------------------------------------------------------
	// 11) FR-4 环氧玻璃纤维链配方（2026-11-28 用户补充：三件此前全部无配方）
	//     玻璃纤维布 → 环氧玻璃纤维电路基板 → 环氧树脂电路板
	//     （2026-11-28 用户下令：三件的工作台配方全部删除，只留机器配方）
	// --------------------------------------------------------

	// —— 玻璃纤维布：HTR 高温拉丝 —— 已迁移 MBD2 版 HTR
	//   （unbound_htr_mbd2.js，石英粉×2 → ×1，200t / 256 FE/t 原值保留）
	console.info('[FR-4链] 玻璃纤维布：石英粉×2 → ×1（仅 HTR，200t）')

	// —— 环氧玻璃纤维电路基板：玻璃纤维布浸环氧 ——
	//   a) 装配机×2 / 装配厂×4：布×2 + 涂胶树脂×1 + 环氧树脂 125mB → ×1（流体浸渍）
	asmAndFoundry('kubejs:epoxy_fiberglass_substrate', [
		{ item: 'kubejs:fiberglass_cloth', count: 2 },
		{ item: 'kubejs:coated_resin', count: 1 }
	], 1, 200, [{ fluid: 'kubejs:epoxy_resin', amount: 125 }])
	//   b) MMR 化学反应釜（后期强化）：布×2 + 环氧树脂 200mB → ×2（无涂胶树脂打底，环氧多耗）
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:fiberglass_cloth' }, count: 2 },
			{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:epoxy_resin' }, amount: 200 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:epoxy_fiberglass_substrate', count: 2 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])
	console.info('[FR-4链] 环氧基板：布×2+涂胶树脂×1+环氧125mB（装配机）/ 布×2+环氧200mB→×2（化学釜）')

	// —— 环氧树脂电路板（2026-11-28 用户定案：全套配方统一材料）——
	//   电容器×2 + 线束×2 + 二极管×1 + 环氧树脂电路基板×1 → ×1
	//   a) 工程师装配台（IE 蓝图·合成组件）
	global.poolApi.regPoolRecipe(event, {
		type: 'immersiveengineering:blueprint',
		category: 'components',
		inputs: [
			{ basePredicate: { item: 'kubejs:capacitor' }, count: 2 },
			{ basePredicate: { item: 'unbound:wiring' }, count: 2 },
			{ basePredicate: { item: 'kubejs:diode' }, count: 1 },
			{ basePredicate: { item: 'kubejs:epoxy_fiberglass_substrate' }, count: 1 }
		],
		result: { id: 'kubejs:epoxy_resin_circuit_board', count: 1 }
	})
	//   b) 装配机×2 / 装配厂×4：同材料
	asmAndFoundry('kubejs:epoxy_resin_circuit_board', [
		{ item: 'kubejs:capacitor', count: 2 },
		{ item: 'unbound:wiring', count: 2 },
		{ item: 'kubejs:diode', count: 1 },
		{ item: 'kubejs:epoxy_fiberglass_substrate', count: 1 }
	], 1, 200)
	console.info('[FR-4链] 环氧树脂电路板：电容×2+线束×2+二极管×1+环氧基板×1（装配台/装配机）')
})
