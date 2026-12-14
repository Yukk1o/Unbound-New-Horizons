// ============================================================
// 橡胶链 · 配方（server，/reload 热更新）
// 2026-12-06 用户指令：树脂不能直接出液态橡胶，先硫化走合金炉。
//
//   树脂×4 + 硫磺×1 --电弧合金炉 180FE--> 硫化橡胶×4（硫磺硫化交联，单次 10000 FE）
//   硫化橡胶×4 --MMCR化学反应釜 200t/210FE--> 液态橡胶 500mB（总链树脂:液胶比例不变）
//   液态橡胶 250mB + IE板模具 --流体固化机 120t/120FE--> 橡胶片×1
//     （固化配方在 jar 侧 FluidSolidifierBlockEntity.RECIPES，与电木/聚乙烯片同规格）
//
// 考据：真实橡胶 = 生胶（聚异戊二烯）+ 硫磺加热硫化，交联后才可熔融加工；
//   电弧炉配方写法对齐 unbound_arc_alloy_full.js 的 add()（总能耗 → tick_time=energy/180）。
//
// ⚠ 硫化橡胶物品注册在 startup_scripts/unbound_rubber.js，需完整重启
// ============================================================
ServerEvents.recipes(event => {
	var RESIN = 'kubejs:resin'
	var SULFUR = 'unbound:sulfur'
	var VULCANIZED = 'kubejs:vulcanized_rubber'
	var LIQUID_RUBBER = 'kubejs:liquid_rubber'

	// ① 硫化：树脂 + 硫磺 → 硫化橡胶（电弧合金炉，与 EVO 合金同机）
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:arc_alloy_furnace',
		tick_time: 56,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: RESIN }, count: 4 },
			{ type: 'minecraft:item', io: 'input', item: { item: SULFUR }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: VULCANIZED, count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	}).id('kubejs:mmcr_arc/vulcanized_rubber')

	// ② 熔融：硫化橡胶 → 液态橡胶（数值对齐同类反应釜链，电木 200t/210FE）
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:item', io: 'input', item: { item: VULCANIZED }, count: 4 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: LIQUID_RUBBER, amount: 500 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		]).id('kubejs:mmcr_chem/liquid_rubber')

	// ③ 下界岩粉碎出硫磺（2026-12-06 用户指令）：主世界/前期可达的硫磺来源
	//    SAG(T1)：70%×1 + 35%×1 → 70% 至少 1 个，期望 1.05
	//    IE 粉碎机(T2)：1 个必出 + 35% 额外 1 个（IE 主输出不支持概率，期望 1.35 略优于 SAG）
	//    MEK 粉碎厂：MEK crushing 输出无概率机制（全 jar 实证），固定 1 个（后期高吞吐已可观）
	//    LTX 研磨机不加（用户：后面要退役）
	global.poolApi.regPoolRecipe(event, {
		type: 'enderio:sag_milling', energy: 2000,
		input: { item: 'minecraft:netherrack' },
		outputs: [
			{ item: { count: 1, id: SULFUR }, chance: 0.7 },
			{ item: { count: 1, id: SULFUR }, chance: 0.35 }
		]
	}).id('kubejs:sag/netherrack_sulfur')

	global.poolApi.regPoolRecipe(event, {
		type: 'immersiveengineering:crusher', energy: 2000,
		input: { item: 'minecraft:netherrack' },
		result: { basePredicate: { item: SULFUR }, count: 1 },
		secondaries: [{ output: { item: SULFUR, count: 1 }, chance: 0.35 }]
	}).id('kubejs:crusher/netherrack_sulfur')

	global.poolApi.regPoolRecipe(event, {
		type: 'mekanism:crushing',
		input: { count: 1, item: 'minecraft:netherrack' },
		output: { count: 1, id: SULFUR }
	}).id('kubejs:crushing/netherrack_sulfur')

	// ④ 装配机：液态橡胶 200mB + 高压线圈×4 → 基础通用线缆×8（2026-12-06 用户指令）
	//    走 UB_ASSEMBLY 桥：基础装配机 210FE/t + 高级装配机 320FE/t（×0.9 时长）自动双注册
	//    产物数量对齐工作台版（8 根）；duration 对齐电木链 200t
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 200,
		priority: 0,
		inputs: {
			item: [{ content: { item: 'immersiveengineering:wirecoil_steel', count: 4 } }],
			fluid: [{ content: { fluid: LIQUID_RUBBER, amount: 200 } }],
			forge_energy: [{ content: 210, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'mekanism:advanced_universal_cable', count: 8 } }]
		}
	}, 'unbound:assembling/' + String('mekanism:advanced_universal_cable').replace(/[^a-z0-9_]/gi, '_'))

	// ⑤ 装配机：液态橡胶 200mB + 超高压线圈×4 → 超高压能量导管×8（2026-12-06 21:03 用户指令）
	//    替代已删的两条工作台配方（EVO 原版 + 涂胶树脂替代版，见 unbound_crude_steel_cut.js）
	//    产物 = enderio:conduit 带 construction_alloy_energy_conduit 组件；
	//    输入/输出内容均走 SizedIngredient.FLAT_CODEC（MBD2 SerializerSizedIngredient，
	//    javap 实证），组件产物必须用 neoforge:components 格式（反汇编+JEI 显示规则）
	//    uhv_coil 命中装配桥高精度名单 → 能量自动 ×1.1
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 200,
		priority: 0,
		inputs: {
			item: [{ content: { item: 'kubejs:uhv_coil', count: 4 } }],
			fluid: [{ content: { fluid: LIQUID_RUBBER, amount: 200 } }],
			forge_energy: [{ content: 210, perTick: true }]
		},
		outputs: {
			item: [{
				content: {
					type: 'neoforge:components',
					items: 'enderio:conduit',
					components: { 'enderio:conduit': 'enderio_evolution:construction_alloy_energy_conduit' },
					strict: true,
					count: 8
				}
			}]
		}
	}, 'unbound:assembling/enderio_evolution_construction_alloy_energy_conduit')

	console.info('[橡胶] 电弧炉：树脂×4+硫磺×1 → 硫化橡胶×4（10080FE）；反应釜：硫化橡胶×4 → 液态橡胶500mB（200t/210FE）；固化机：250mB+IE板模具 → 橡胶片×1（jar 侧）；下界岩→硫磺：SAG 70%/35% · IE 1+35% · MEK 固定1；装配机：液态橡胶200mB+4高压线圈→基础通用线缆×8、液态橡胶200mB+4超高压线圈→超高压能量导管×8')
})
