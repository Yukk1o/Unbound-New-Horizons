// ============================================================
// 月球基地维生舱 · 运行配方（server，/reload 生效）  2026-12-12
//
//   两套配方类型，消耗量不同（走廊 = 核心舱 1/4）：
//     new_horizoncore:habitat_life   核心舱：500mB O2 + 1000mB 燃料 + 1280 FE/t
//     new_horizoncore:corridor_life  走廊：  125mB O2 + 250mB 燃料 + 320 FE/t
//   duration 保持一致，所以单位时间消耗也是 1/4。
//
//   氧气两种形式都支持（MEK 氧气同时注册了流体和化学品，二选一即可）：
//     ① 流体版：inputs.fluid = [c:oxygen 流体, 燃料]
//     ② 化学品版：inputs.fluid = [燃料] + inputs.mek_chemical = [mekanism:oxygen]
//   两版 priority / duration / 耗电完全相同，按玩家接的口自动择优。
//
//   燃料优先级（priority 越小越先匹配）：
//     0 硝基苯 kubejs:nitrobenzene        —— 最好
//     1 高十六烷值生物柴油 immersiveengineering:high_power_biodiesel
//     2 煤油(火箭燃料) unbound:rocket_fuel
//     3 生物柴油 immersiveengineering:biodiesel —— 最次
//
//   配方在跑 = 供氧；缺任一资源 / 断电 → MBD2 停机 → HabitatLifeSupport 断气。
// ============================================================

ServerEvents.recipes(event => {
	var CORE = 'new_horizoncore:habitat_life'
	var CORRIDOR = 'new_horizoncore:corridor_life'

	// 主基地基准值 + 走廊缩放；改这里即可保证两台机器始终成比例。
	var CORE_OXYGEN = 500
	var CORE_FUEL = 1000
	var CORRIDOR_DIVISOR = 4
	var CORRIDOR_OXYGEN = CORE_OXYGEN / CORRIDOR_DIVISOR   // 125
	var CORRIDOR_FUEL = CORE_FUEL / CORRIDOR_DIVISOR       // 250

	// 燃料表：[id, priority, duration(tick), 核心舱耗电(FE/t)]
	// duration 按热值排序：硝基苯最久，生物柴油最短；耗电统一 1280 FE/t
	var fuels = [
		['kubejs:nitrobenzene',                           0, 3200, 1280],
		['immersiveengineering:high_power_biodiesel',    1, 2667, 1280],
		['unbound:rocket_fuel',                           2, 2000, 1280],
		['immersiveengineering:biodiesel',                3, 1333, 1280]
	]

	// 两种氧气输入形态：fluidTag = c:oxygen 流体；chemId = MEK 化学品氧
	var oxygenModes = [
		{ suffix: '', chem: false },      // 流体氧
		{ suffix: '_chem', chem: true }   // 化学品氧（气管）
	]

	fuels.forEach(function (row) {
		var fuel = row[0], priority = row[1], duration = row[2], coreFe = row[3]
		var corridorFe = coreFe / CORRIDOR_DIVISOR   // 320 FE/t

		oxygenModes.forEach(function (mode) {
			// 输入流体：流体氧版 = 氧气 + 燃料；化学品氧版 = 只有燃料（氧从化学品口进）
			var coreFluid = mode.chem
				? [{ content: { fluid: fuel, amount: CORE_FUEL } }]
				: [{ content: { tag: 'c:oxygen', amount: CORE_OXYGEN } },
				   { content: { fluid: fuel, amount: CORE_FUEL } }]
			var corridorFluid = mode.chem
				? [{ content: { fluid: fuel, amount: CORRIDOR_FUEL } }]
				: [{ content: { tag: 'c:oxygen', amount: CORRIDOR_OXYGEN } },
				   { content: { fluid: fuel, amount: CORRIDOR_FUEL } }]

			// 化学品输入：仅化学品氧版需要；MEK 化学品 id 与流体同名，capability key = mek_chemical
			var chemInputs = mode.chem
				? [{ content: { chemical: 'mekanism:oxygen', amount: CORE_OXYGEN } }]
				: []
			var chemInputsCorridor = mode.chem
				? [{ content: { chemical: 'mekanism:oxygen', amount: CORRIDOR_OXYGEN } }]
				: []

			// 核心舱（满额）
			var coreRecipe = {
				type: CORE,
				priority: priority,
				duration: duration,
				isXEIHidden: false,
				inputs: {
					fluid: coreFluid,
					forge_energy: [{ content: coreFe, perTick: true }]
				},
				outputs: {}
			}
			if (mode.chem) coreRecipe.inputs.mek_chemical = chemInputs
			event.custom(coreRecipe).id('kubejs:habitat/' + fuel.split(':')[1] + mode.suffix)

			// 走廊（1/4）
			var corridorRecipe = {
				type: CORRIDOR,
				priority: priority,
				duration: duration,
				isXEIHidden: false,
				inputs: {
					fluid: corridorFluid,
					forge_energy: [{ content: corridorFe, perTick: true }]
				},
				outputs: {}
			}
			if (mode.chem) corridorRecipe.inputs.mek_chemical = chemInputsCorridor
			event.custom(corridorRecipe).id('kubejs:corridor_habitat/' + fuel.split(':')[1] + mode.suffix)
		})
	})

	console.info('[维生舱] 16 条运行配方已注册：核心舱/走廊 × 4燃料 × 2供氧形态（流体 + MEK化学品氧）')
})
