// ============================================================
// 高级旋转冷凝器 · 配方表（unbound:advanced_rotary）  2026-12-10
// ============================================================
// 内容全部复制自 MEK 的 mekanism:rotary（data/mekanism/recipe/rotary/*.json，
// 共 17 种物质，气 ↔ 液 1:1 互转），只改两个系数：
//
//   · 吞吐 ×1.35：MEK 单次 1mB → 本机单次 20mB 标定，取 27mB（20×1.35，整数化）；
//     输入输出同时放大，1:1 互转比不变。
//   · 工时 ×0.85：MEK 单次 1 tick → 本机按 20 tick 标定，取 17 tick（20×0.85）；
//     合起来吞吐 = 27/17 ≈ 1.59 mB/t，即「单次 +35%」叠「时间 -15%」。
//   · 功率 486 FE/t（每条配方都带 forge_energy，perTick）。
//
// 两个方向各一条（MEK 的 rotary 配方本身是双向的，这里拆成两条单向）：
//   冷凝 condense  ：流体进 → 化学品出
//   蒸发 decondense：化学品进 → 流体出
//
// ⚠ 氢/氧额外补两条 ltxi:hydrogen / ltxi:oxygen 的入口变体：
//   LTX 电解离心机产出的是 ltxi 系列流体（同一 c:hydrogen 标签），
//   这样「水冰 → LTX 电解 → 高级旋转冷凝器 → 燃料电池」才接得上，
//   不必再摆 MEK 旋转冷凝器做中转。
// ============================================================

ServerEvents.recipes(event => {

	const FE_PER_TICK = 486
	const AMOUNT = 27          // 单次吞吐（mB）
	const DURATION = 17        // 单次工时（tick）

	// [化学名, 流体 id]
	const GASES = [
		['brine', 'mekanism:brine'],
		['chlorine', 'mekanism:chlorine'],
		['ethene', 'mekanism:ethene'],
		['hydrofluoric_acid', 'mekanism:hydrofluoric_acid'],
		['hydrogen', 'mekanism:hydrogen'],
		['hydrogen_chloride', 'mekanism:hydrogen_chloride'],
		['lithium', 'mekanism:lithium'],
		['oxygen', 'mekanism:oxygen'],
		['sodium', 'mekanism:sodium'],
		['steam', 'mekanism:steam'],
		['sulfur_dioxide', 'mekanism:sulfur_dioxide'],
		['sulfur_trioxide', 'mekanism:sulfur_trioxide'],
		['sulfuric_acid', 'mekanism:sulfuric_acid'],
		['superheated_sodium', 'mekanism:superheated_sodium'],
		['uranium_hexafluoride', 'mekanism:uranium_hexafluoride'],
		['uranium_oxide', 'mekanism:uranium_oxide'],
		['water_vapor', 'minecraft:water']      // MEK 原表就是 水 ↔ 水蒸气
	]

	// LTX 电解产出的流体（同一 c: 标签，但 id 不同，MBD2 按 id 匹配，需单列）
	const LTX_ALIAS = {
		hydrogen: 'ltxi:hydrogen',
		oxygen: 'ltxi:oxygen'
	}

	const energy = [{ content: FE_PER_TICK, perTick: true }]

	GASES.forEach(function (row) {
		const name = row[0]
		const fluidId = row[1]
		const chemicalId = 'mekanism:' + name

		// ① 冷凝：流体 → 化学品
		event.custom({
			type: 'unbound:advanced_rotary',
			duration: DURATION,
			priority: 0,
			inputs: {
				fluid: [{ content: { fluid: fluidId, amount: AMOUNT } }],
				forge_energy: energy
			},
			outputs: {
				mek_chemical: [{ content: { chemical: chemicalId, amount: AMOUNT } }]
			}
		}).id('kubejs:advanced_rotary/condense_' + name)

		// ② 蒸发：化学品 → 流体
		event.custom({
			type: 'unbound:advanced_rotary',
			duration: DURATION,
			priority: 0,
			inputs: {
				mek_chemical: [{ content: { chemical: chemicalId, amount: AMOUNT } }],
				forge_energy: energy
			},
			outputs: {
				fluid: [{ content: { fluid: fluidId, amount: AMOUNT } }]
			}
		}).id('kubejs:advanced_rotary/decondense_' + name)

		// ③ LTX 流体入口变体（仅氢/氧）
		const alias = LTX_ALIAS[name]
		if (alias != null) {
			event.custom({
				type: 'unbound:advanced_rotary',
				duration: DURATION,
				priority: 0,
				inputs: {
					fluid: [{ content: { fluid: alias, amount: AMOUNT } }],
					forge_energy: energy
				},
				outputs: {
					mek_chemical: [{ content: { chemical: chemicalId, amount: AMOUNT } }]
				}
			}).id('kubejs:advanced_rotary/condense_' + name + '_ltx')
		}
	})

	console.info('[高级旋转冷凝器] 注册 ' + GASES.length + ' 种物质 × 2 方向 + LTX 氢氧入口 = ' +
		(GASES.length * 2 + 2) + ' 条（' + AMOUNT + 'mB / ' + DURATION + 't / ' + FE_PER_TICK + 'FE/t）')
})
