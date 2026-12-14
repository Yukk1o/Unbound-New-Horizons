// ============================================================================
// Unbound | 钻头/链锯头 专用模具 + 冲压配方（2026-12-13 用户定稿）
// ────────────────────────────────────────────────────────────────────────────
// 模具（物品注册见 startup_scripts/unbound_electric_tool_molds.js）：
//   kubejs:drill_head_mold     钻头模具
//   kubejs:chainsaw_head_mold  链锯头模具
//   来源 = IE 工程师装配台·模具蓝图 molds：
//       钻头模具   = 2 钢板 + 铁镐
//       链锯头模具 = 2 钢板 + 铁斧
//   ⚠ 用铁镐/铁斧而非钻头/链锯头，避免「模具造头、头造模具」的循环依赖。
//
// 冲压（基础/高级冲压机，模具 chance=0 必配但不消耗）：
//   基础钻头   = 复合合金锭 + 钻头模具   → new_horizoncore:basic_drill_head
//   高级钻头   = 钛锭       + 钻头模具   → new_horizoncore:advanced_drill_head
//   基础链锯头 = 复合合金锭 + 链锯头模具 → new_horizoncore:basic_chainsaw_head
//   高级链锯头 = 钛锭       + 链锯头模具 → new_horizoncore:advanced_chainsaw_head
//   与剪线钳头模具同规格：基础 40 FE/t·160t；高级 320 FE/t·136t（工时×0.85）。
//   材料映射按用户定稿：基础=复合合金（对应基础款配色）、高级=钛（对应高级款原色）。
//
// 【生效】server 脚本，/kubejs reload 即可（物品注册需重启）。
// ============================================================================

ServerEvents.recipes(event => {
	// ------------------------------------------------------------
	// 0) 两个模具：IE 工程师装配台·模具蓝图 molds（2 钢板 + 铁镐/铁斧）
	//    与现有 cutter_head_mold 等模具同规格，属工具不消耗。
	// ------------------------------------------------------------
	event.remove({ output: 'kubejs:drill_head_mold' })
	event.custom({
		type: 'immersiveengineering:blueprint',
		category: 'molds',
		inputs: [
			{ basePredicate: { tag: 'c:plates/steel' }, count: 2 },
			{ item: 'minecraft:iron_pickaxe' }
		],
		result: { id: 'kubejs:drill_head_mold', count: 1 }
	}).id('kubejs:mold/drill_head')

	event.remove({ output: 'kubejs:chainsaw_head_mold' })
	event.custom({
		type: 'immersiveengineering:blueprint',
		category: 'molds',
		inputs: [
			{ basePredicate: { tag: 'c:plates/steel' }, count: 2 },
			{ item: 'minecraft:iron_axe' }
		],
		result: { id: 'kubejs:chainsaw_head_mold', count: 1 }
	}).id('kubejs:mold/chainsaw_head')
	console.info('[工具模具] 两个专用模具已注册（装配台蓝图：2钢板+铁镐 / 2钢板+铁斧）')

	// ------------------------------------------------------------
	// 1) 冲压配方：锭 + 对应模具 → 对应等级的头
	//    [材料tag, 模具id, 产物id, 配方短名]
	// ------------------------------------------------------------
	const HEAD_PRESS = [
		{ ingot: 'c:ingots/composite_alloy', mold: 'kubejs:drill_head_mold',      head: 'new_horizoncore:basic_drill_head',    id: 'drill_head_basic' },
		{ ingot: 'c:ingots/titanium',        mold: 'kubejs:drill_head_mold',      head: 'new_horizoncore:advanced_drill_head', id: 'drill_head_advanced' },
		{ ingot: 'c:ingots/composite_alloy', mold: 'kubejs:chainsaw_head_mold',   head: 'new_horizoncore:basic_chainsaw_head',  id: 'chainsaw_head_basic' },
		{ ingot: 'c:ingots/titanium',        mold: 'kubejs:chainsaw_head_mold',   head: 'new_horizoncore:advanced_chainsaw_head', id: 'chainsaw_head_advanced' }
	]

	HEAD_PRESS.forEach(h => {
		// 基础冲压机：40 FE/t，160t；2 物品入（锭+模具）、1 物品出，模具 chance=0
		event.custom({
			type: 'new_horizoncore:basic_pressing',
			priority: 0,
			duration: 160,
			inputs: {
				item: [
					{ content: { tag: h.ingot, count: 1 } },
					{ content: { item: h.mold, count: 1 }, chance: 0.0 }
				],
				forge_energy: [{ content: 40, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: h.head, count: 1 } }]
			}
		}).id('new_horizoncore:press/' + h.id + '/basic')

		// 高级冲压机：320 FE/t（3~4 项档），工时 160×0.85≈136t
		event.custom({
			type: 'new_horizoncore:advanced_pressing',
			priority: 0,
			duration: 136,
			inputs: {
				item: [
					{ content: { tag: h.ingot, count: 1 } },
					{ content: { item: h.mold, count: 1 }, chance: 0.0 }
				],
				forge_energy: [{ content: 320, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: h.head, count: 1 } }]
			}
		}).id('new_horizoncore:press/' + h.id + '/advanced')
	})
	console.info('[工具模具] 4 种头 × 基础/高级冲压机 = 8 条配方已注册（模具不消耗）')
})
