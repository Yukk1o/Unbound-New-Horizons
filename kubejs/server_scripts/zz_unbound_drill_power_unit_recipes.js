// ============================================================
// 电动钻头·电动单元 配方（2026-12-13 用户定稿，server / kubejs reload）
//
//   ① 基础电动单元 new_horizoncore:basic_power_unit
//      2 基础马达 + 1 小型移动电池 + 2 现代化复合材料板 + 4 线束
//      + 液态焊锡 10mB → ×1
//      机器：基础装配机 + 高级装配机（走 UB_ASSEMBLY 双机桥）
//
//   ② 高级电动单元 new_horizoncore:advanced_power_unit
//      2 高级马达 + 1 中型移动电池 + 3 钛板 + 6 超高压线圈
//      + 液态焊锡 15mB → ×1
//      机器：仅高级装配机 unbound:advanced_assembling
//
//   ③④ 链锯电动单元（2026-12-13 追加）：与钻头单元配方相同，各多 1 个合金：
//      基础链锯单元 = ①全部材料 + 1 灌注合金，走基础/高级装配机
//      高级链锯单元 = ②全部材料 + 1 强化合金，仅高级装配机
//
//   注：产物是【电动单元】（普通物品），组装进完整电钻/电链锯后由其 FE 能力供电；
//       电池作为能量载体消耗在此配方中（不返还），与电动工具整体逻辑一致。
// ============================================================
ServerEvents.recipes(event => {
	const BMOTOR = 'kubejs:basic_electric_motor'
	const AMOTOR = 'kubejs:advanced_electric_motor'
	const SBATT = 'new_horizoncore:small_mobile_battery'
	const MBATT = 'new_horizoncore:medium_mobile_battery'
	const PLATE = 'kubejs:composite_alloy_plate'     // 现代化复合材料板
	const TIPLATE = 'kubejs:titanium_plate'          // 钛板
	const WIRING = 'unbound:wiring'                   // 线束
	const UHV = 'kubejs:uhv_coil'                     // 超高压线圈
	const SOLDER = 'kubejs:liquid_solder'
	const IALLOY = 'mekanism:alloy_infused'           // 灌注合金（低级·链锯）
	const RALLOY = 'mekanism:alloy_reinforced'        // 强化合金（高级·链锯）

	// ① 基础电动单元：基础 + 高级装配机
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 300,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: BMOTOR, count: 2 } },  // 基础马达 ×2
				{ content: { item: SBATT, count: 1 } },   // 小型电池 ×1
				{ content: { item: PLATE, count: 2 } },   // 现代化复合材料板 ×2
				{ content: { item: WIRING, count: 4 } }   // 线束 ×4
			],
			fluid: [
				{ content: { fluid: SOLDER, amount: 10 } } // 液态焊锡 10mB
			],
			forge_energy: [{ content: 210, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:basic_power_unit', count: 1 } }]
		}
	}, 'unbound:assembling/basic_power_unit')

	// ② 高级电动单元：仅高级装配机
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 420,
		inputs: {
			item: [
				{ content: { item: AMOTOR, count: 2 } },  // 高级马达 ×2
				{ content: { item: MBATT, count: 1 } },   // 中型电池 ×1
				{ content: { item: TIPLATE, count: 3 } }, // 钛板 ×3
				{ content: { item: UHV, count: 6 } }      // 超高压线圈 ×6
			],
			fluid: [
				{ content: { fluid: SOLDER, amount: 15 } } // 液态焊锡 15mB
			],
			forge_energy: [{ content: 352, perTick: true }] // 高精度 320×1.1
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:advanced_power_unit', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/advanced_power_unit')

	// ③ 基础链锯电动单元：与①相同 + 1 灌注合金，基础 + 高级装配机
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 300,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: BMOTOR, count: 2 } },  // 基础马达 ×2
				{ content: { item: SBATT, count: 1 } },   // 小型电池 ×1
				{ content: { item: PLATE, count: 2 } },   // 现代化复合材料板 ×2
				{ content: { item: WIRING, count: 4 } },  // 线束 ×4
				{ content: { item: IALLOY, count: 1 } }   // 灌注合金 ×1（链锯专属）
			],
			fluid: [
				{ content: { fluid: SOLDER, amount: 10 } } // 液态焊锡 10mB
			],
			forge_energy: [{ content: 210, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:basic_chainsaw_power_unit', count: 1 } }]
		}
	}, 'unbound:assembling/basic_chainsaw_power_unit')

	// ④ 高级链锯电动单元：与②相同 + 1 强化合金，仅高级装配机
	event.custom({
		type: 'unbound:advanced_assembling',
		priority: 0,
		duration: 420,
		inputs: {
			item: [
				{ content: { item: AMOTOR, count: 2 } },  // 高级马达 ×2
				{ content: { item: MBATT, count: 1 } },   // 中型电池 ×1
				{ content: { item: TIPLATE, count: 3 } }, // 钛板 ×3
				{ content: { item: UHV, count: 6 } },     // 超高压线圈 ×6
				{ content: { item: RALLOY, count: 1 } }   // 强化合金 ×1（链锯专属）
			],
			fluid: [
				{ content: { fluid: SOLDER, amount: 15 } } // 液态焊锡 15mB
			],
			forge_energy: [{ content: 352, perTick: true }] // 高精度 320×1.1
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:advanced_chainsaw_power_unit', count: 1 } }]
		}
	}).id('unbound:advanced_assembling/advanced_chainsaw_power_unit')

	console.info('[电动单元] 配方已注册：基础/高级钻头单元 + 基础/高级链锯单元')
})
