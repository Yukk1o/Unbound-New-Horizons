// ============================================================
// EVO vivid 级机器升级 · 去战斗化（KubeJS server，/reload 热更新）
//
// 背景（2026-11-26 用户定稿）：末影珍珠要猎杀末影人，不适合工业玩法。
//   EVO 处理机器分级已封顶到 2 级（unbound_grinder_unify.js 5 段，晶化/旋律/恒星已删），
//   所以还活着且吃珍珠/末影之眼/末影箱的升级只剩 vivid 三台：
//     vivid_alloy_sag_mill（珍珠+末影之眼）/ vivid_alloy_smelter（同）/ vivid_alloy_vat（末影箱）
//   basic 三台已在 unbound_hs_alloy_plate.js 里换掉。
//
// IE 工业材料替换表：
//   末影珍珠  → immersiveengineering:ingot_steel（钢锭）
//   末影之眼  → immersiveengineering:component_electronic（电子元件，装配台元件蓝图：
//               浸渍木板+石英+红石+琥珀金线，纯工业）
//   末影箱    → immersiveengineering:component_steel（钢质机械零件，铜锭+钢板）
//
// ⚠ 结构/电容/合金锭/上一级机器等键位原样保留，只换战斗材料。
// ============================================================
ServerEvents.recipes(event => {
	var hasEVO = Platform.mods['enderio_evolution'] != null
	var hasIE = Platform.mods['immersiveengineering'] != null
	if (!hasEVO || !hasIE) return

	var STEEL = 'immersiveengineering:ingot_steel'
	var COMP_STEEL = 'immersiveengineering:component_steel'
	var COMP_ELEC = 'immersiveengineering:component_electronic'

	var upgrade = function (rid, outId, pattern, key) {
		event.remove({ id: rid })
		event.remove({ type: 'enderio_evolution:machine_upgrade', output: outId })
		event.custom({
			type: 'enderio_evolution:machine_upgrade',
			category: 'misc',
			key: key,
			pattern: pattern,
			result: { count: 1, id: outId }
		})
	}

	var CAPS_VIVID = [{ item: 'enderio_evolution:capacitor_vivid' }, { item: 'enderio:octadic_capacitor' }]

	// 生动级半自磨机：CCC / MHM / EIE（前一件 = 基础半自磨机）
	upgrade('enderio_evolution:machine/vivid_alloy_sag_mill', 'enderio_evolution:vivid_alloy_sag_mill',
		['CCC', 'MHM', 'EIE'], {
			C: CAPS_VIVID,
			E: { item: STEEL },
			H: { item: 'enderio_evolution:basic_sag_mill' },
			I: { item: COMP_ELEC },
			M: { item: 'enderio_evolution:vivid_alloy_ingot' }
		})

	// 生动级强化合金炉：PCP / CHC / MIM（前一件 = 基础合金炉）
	upgrade('enderio_evolution:machine/vivid_alloy_smelter', 'enderio_evolution:vivid_alloy_smelter',
		['PCP', 'CHC', 'MIM'], {
			C: CAPS_VIVID,
			H: { item: 'enderio_evolution:basic_alloy_smelter' },
			I: { item: COMP_ELEC },
			M: { item: 'enderio_evolution:vivid_alloy_ingot' },
			P: { item: STEEL }
		})

	// 生动级浸泡桶：DED / MCM / DHD（前一件 = 基础浸泡桶）
	upgrade('enderio_evolution:machine/vivid_alloy_vat', 'enderio_evolution:vivid_alloy_vat',
		['DED', 'MCM', 'DHD'], {
			C: CAPS_VIVID,
			D: { item: 'enderio:dark_steel_ingot' },
			E: { item: COMP_STEEL },
			H: { item: 'enderio_evolution:basic_vat' },
			M: { item: 'enderio_evolution:energetic_silver_ingot' }
		})

	console.info('[EVO升级] vivid 三台机器升级去战斗化：珍珠→钢锭、末影之眼→电子元件、末影箱→钢质机械零件')
})
