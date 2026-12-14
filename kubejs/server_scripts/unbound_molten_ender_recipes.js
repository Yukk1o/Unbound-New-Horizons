// ============================================================
// 熔融末影珍珠 · 化学反应釜配方（server，/reload 生效）2026-12-13
//   机器：new_horizoncore:chemical_reactor（BD2，走 UB_CHEM_REACTOR 桥）
//   说明：原「液态末影 kubejs:liquid_end」整套配方按用户指令迁移到
//         TinkersConstruct(modernfoundry) 的熔融末影珍珠 modernfoundry:molten_ender，
//         液态末影流体本体已删除。
//   配方：液态氟 1000mB + 液态四氟乙烯 500mB + 氨 200mB
//         → 熔融末影珍珠 700mB（0.7B）
//   工时：200 tick（基础款 10 秒）；功率 210 FE/t（对齐同类反应釜链）
//
//   固化（末影珍珠 ×3）见：
//     · 基础流体固化机 jar 侧 FluidSolidifierBlockEntity.RECIPES（无模具）
//     · 高级流体固化机 server_scripts/unbound_advanced_solidifier.js（镜像）
// ============================================================
ServerEvents.recipes(event => {
	global.UB_CHEM_REACTOR(event, 200, [
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:liquid_fluorine' }, amount: 1000 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:tetrafluoroethylene' }, amount: 500 },
		{ type: 'minecraft:fluid', io: 'input', fluid: { fluid: 'kubejs:ammonia' }, amount: 200 },
		{ type: 'minecraft:fluid', io: 'output', stack: { id: 'modernfoundry:molten_ender', amount: 700 } },
		{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
	]).id('kubejs:chem_reactor/molten_ender')

	console.info('[熔融末影珍珠] 反应釜：液态氟1000 + TFE500 + 氨200 → 熔融末影珍珠700（200t/210FE）')
})
