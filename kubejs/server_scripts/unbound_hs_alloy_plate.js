// ============================================================
// 高强度铁合金板 hs_iron_alloy_plate（2026-11-24 用户定稿）
//   锭：EVO construction_alloy_ingot（中文已改名"高强度铁合金锭"）
//   板的三条路 —— 与 IE 11 种金属板完全同规格（见 unbound_plate_roller.js c 段）：
//     ① 工作台锤压：3 锭 + IE 锤 → 1 板（最贵，唯一手搓）
//     ② IE 金属冲压机：2 锭 + 板模具 → 1 板（2400 FE，模具不消耗）
//     ③ MMCR 辊压机：1 锭 + 板模具（不消耗）→ 2 板（28 FE/t × 8 秒，最省）
//   替换：EVO 基础级机器/升级件配方里的"锭"位全部换成这张板
//     basic_alloy_smelter / basic_infinity_generator / basic_sag_mill /
//     basic_vat / reinforced_drain / basic_batch_upgrade / basic_stack_upgrade
//   ⚠ 电容库不走这张板：用户定稿改用 IE 钢板（见文件末 5 段）
//   ⚠ Rhino：条件块内一律 var
// ============================================================

ServerEvents.recipes(event => {
	const hasEVO = Platform.mods['enderio_evolution'] != null
	const hasEIO = Platform.mods['enderio'] != null
	if (!hasEVO || !hasEIO) return

	const PLATE = 'kubejs:hs_iron_alloy_plate'
	const INGOT_TAG = '#c:ingots/construction_alloy'
	const HAMMER = 'immersiveengineering:hammer'
	const MOLD = 'immersiveengineering:mold_plate'

	// --------------------------------------------------------
	// 1) 工作台锤压：3 锭 + 锤 → 1 板
	// --------------------------------------------------------
	event.shapeless(Item.of(PLATE, 1), [INGOT_TAG, INGOT_TAG, INGOT_TAG, HAMMER])

	// --------------------------------------------------------
	// 2) IE 金属冲压机：2 锭 + 板模具 → 1 板
	//    ⚠ 这条配方注册在 unbound_plate_roller.js 的 b 段之后，不在这里写：
	//      那个脚本里有一句 remove({type:'immersiveengineering:metal_press'})
	//      会把同类型配方全清空，写在本脚本会因加载顺序（h 在 p 前）被一并删掉
	// --------------------------------------------------------

	// --------------------------------------------------------
	// 3) MMCR 辊压机：1 锭 + 板模具（净零，不消耗）→ 2 板
	//    tick/功率对齐辊压机里 IE 板的镜像配方（28 FE/t × 160t）
	// --------------------------------------------------------
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:plate_roller',
		tick_time: 160,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:ingots/construction_alloy' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: MOLD }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: PLATE, count: 2 } },
			{ type: 'minecraft:item', io: 'output', stack: { id: MOLD, count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})

	// --------------------------------------------------------
	// 4) EVO 基础级机器 / 升级件：键位里的"锭"→"板"（结构、数量、产出全不动）
	//    原配方类型是 enderio_evolution:machine_upgrade（自定义序列化器，字段同 shaped）
	//    → 先按原 id 删掉，再按同样 pattern/key 重注册，只把 M/B 换成板
	// --------------------------------------------------------
	const CAPS = [
		{ item: 'enderio:basic_capacitor' },
		{ item: 'enderio_evolution:capacitor_grainy' },
		{ item: 'enderio_evolution:capacitor_silver' }
	]
	const upgrade = function (rid, outId, pattern, key, count) {
		event.remove({ id: rid })
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio_evolution:machine_upgrade',
			category: 'misc',
			key: key,
			pattern: pattern,
			result: { count: count, id: outId }
		})
	}

	// 基础合金炉：PCP / CHC / MIM
	//   2026-11-26 用户定稿：升级材料去战斗化 —— 珍珠→IE钢锭、末影之眼→IE钢质机械零件
	upgrade('enderio_evolution:machine/basic_alloy_smelter', 'enderio_evolution:basic_alloy_smelter',
		['PCP', 'CHC', 'MIM'], {
			C: CAPS,
			H: { item: 'enderio:alloy_smelter' },
			I: { item: 'immersiveengineering:component_steel' },
			M: { item: PLATE },
			P: { item: 'immersiveengineering:ingot_steel' }
		}, 1)

	// 基础无限发电机：CFC / MHM / CFC
	upgrade('enderio_evolution:machine/basic_infinity_generator', 'enderio_evolution:basic_infinity_generator',
		['CFC', 'MHM', 'CFC'], {
			C: [{ item: 'enderio:basic_capacitor' }, { item: 'enderio_evolution:capacitor_grainy' }],
			F: { item: 'enderio_evolution:infinity_dust_block' },
			H: { item: 'enderio_evolution:simple_stirling_generator' },
			M: { item: PLATE }
		}, 1)

	// 基础半自磨机：CCC / MHM / EIE（珍珠→IE钢锭、末影之眼→IE钢质机械零件）
	upgrade('enderio_evolution:machine/basic_sag_mill', 'enderio_evolution:basic_sag_mill',
		['CCC', 'MHM', 'EIE'], {
			C: CAPS,
			E: { item: 'immersiveengineering:ingot_steel' },
			H: { item: 'enderio:sag_mill' },
			I: { item: 'immersiveengineering:component_steel' },
			M: { item: PLATE }
		}, 1)

	// 基础浸泡桶：DED / MCM / DHD（末影箱→IE钢质机械零件，末影箱链含珍珠+末影之眼，同样去战斗化）
	upgrade('enderio_evolution:machine/basic_vat', 'enderio_evolution:basic_vat',
		['DED', 'MCM', 'DHD'], {
			C: CAPS,
			D: { item: 'enderio:dark_steel_ingot' },
			E: { item: 'immersiveengineering:component_steel' },
			H: { item: 'enderio:vat' },
			M: { item: PLATE }
		}, 1)

	// 强化排水口： I  / CDC /  B
	upgrade('enderio_evolution:machine/reinforced_drain', 'enderio_evolution:reinforced_drain',
		[' I ', 'CDC', ' B '], {
			B: { item: 'enderio:basic_capacitor' },
			C: { item: 'minecraft:bucket' },
			D: { item: 'enderio:drain' },
			I: { item: PLATE }
		}, 1)

	// 批量升级件： A  / BCB /  D  （产出 ×2）
	upgrade('enderio_evolution:upgrade/basic_batch_upgrade', 'enderio_evolution:basic_batch_upgrade',
		[' A ', 'BCB', ' D '], {
			A: { item: 'minecraft:redstone' },
			B: { item: PLATE },
			C: { item: 'minecraft:iron_block' },
			D: { item: 'enderio:basic_capacitor' }
		}, 2)

	// 堆叠升级件： A  / BCB /  D  （产出 ×2）
	upgrade('enderio_evolution:upgrade/basic_stack_upgrade', 'enderio_evolution:basic_stack_upgrade',
		[' A ', 'BCB', ' D '], {
			A: { item: 'minecraft:redstone' },
			B: { item: PLATE },
			C: { item: 'minecraft:chest' },
			D: { item: 'enderio:basic_capacitor' }
		}, 2)

	// --------------------------------------------------------
	// 5) EIO 基础电容库：4 个铁锭 → 4 张 IE 钢板（2026-11-24 用户定稿）
	//    原配方：ICI / CRC / ICI，I = c:ingots/iron，C = 基础电容，R = 红石块
	// --------------------------------------------------------
	event.remove({ id: 'enderio:basic_capacitor_bank' })
	global.poolApi.regPoolRecipe(event, {
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			C: { item: 'enderio:basic_capacitor' },
			I: { tag: 'c:plates/steel' },
			R: { tag: 'c:storage_blocks/redstone' }
		},
		pattern: ['ICI', 'CRC', 'ICI'],
		result: { count: 1, id: 'enderio:basic_capacitor_bank' }
	})

	console.info('[Unbound/高强度铁合金板] 锤压3锭+锤 / 冲压2锭 / 辊压1锭→2板 已注册；' +
		'EVO 基础机器与升级件 7 条配方改吃板；EIO 基础电容库铁锭→钢板')
})
