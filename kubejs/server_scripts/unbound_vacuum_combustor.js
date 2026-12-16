// ============================================================
// S2-6 真空燃烧器配方（server，/reload 生效）  2026-12-10
//
//   机器  vacuum_combustor（MBD 多方块 6×3×5），recipe type = new_horizoncore:combustion
//   端口  FLUID_IN（燃料+纯氧）· FLUID_OUT（烟气+冷凝水）；结构强制这两个流体口（2026-12-15）
//         ENERGY_IN 可放但不强制：配方本身不耗电（产热由机器 trait 直接给）
//   产热  配方运行即产热 480 热/t（Java trait 自动，对齐 CSP 汽轮机满负荷）
//
//   燃料 = 流体燃料 + 纯氧（液态氧，走 c:oxygen 通用流体标签），四档同内燃机：
//     杂酚油 / 生物柴油 / 高十六烷值 / 火箭燃料
//   时长对齐内燃机 ticksPer1000mb（燃烧值一致），纯氧按含氢量给、冷凝水按产物给。
//
//   2026-12-10 用户拍板：真空燃烧器烧「流体燃料 + 纯氧」（非物品燃料）。
// ============================================================

ServerEvents.recipes(event => {
	// 四档燃料 → 产热 480/t 的持续时间（1000mB 为一单位）
	//   杂酚油     320t     纯氧 1000mB → 冷凝水 500mB
	//   生物柴油   1333t    纯氧 2000mB → 冷凝水 1000mB
	//   高十六烷值 1111t    纯氧 2000mB → 冷凝水 1000mB
	//   火箭燃料   2667t    纯氧 3000mB → 冷凝水 1500mB

	// 烟气量按含碳量给：杂酚油（芳香族富碳）最多，生物柴油居中，火箭燃料最干净
	const FUELS = [
		{ tag: 'c:creosote',              dur: 320,  oxygen: 1000, flue: 2000, water: 500  },
		{ tag: 'c:biodiesel',             dur: 1333, oxygen: 2000, flue: 1800, water: 1000 },
		{ tag: 'c:high_power_biodiesel',  dur: 1111, oxygen: 2000, flue: 1600, water: 1000 },
		{ fluid: 'unbound:rocket_fuel',   dur: 2667, oxygen: 3000, flue: 1200, water: 1500 }
	]

	FUELS.forEach(f => {
		event.custom({
			type: 'new_horizoncore:combustion',
			priority: 0,
			duration: f.dur,
			inputs: {
				fluid: [
					{ content: f.fluid ? { fluid: f.fluid, amount: 1000 } : { tag: f.tag, amount: 1000 } },
					{ content: { tag: 'c:oxygen', amount: f.oxygen } }
				]
			},
			outputs: {
				fluid: [
					// 烟气（按设计：燃烧主产物是热 + 烟气，烟气可再回收 CO₂ / 水）
					{ content: { fluid: 'kubejs:flue_gas', amount: f.flue } },
					// 冷凝水：烟气经积灰室冷却后凝出的水
					{ content: { fluid: 'minecraft:water', amount: f.water } }
				]
			}
		}).id('kubejs:vacuum_combustor/' + (f.fluid || f.tag).replace(':', '_').replace('/', '_'))
	})

	console.info('[真空燃烧器] 4 档流体燃料配方已注册（产热 480/t）')
})
