// ============================================================
// 登月火箭舱室（unbound:lunar_rocket）配方（2026-11-25 定稿 / 2026-12-05 改装配机）
//
//   航天器泄压阀      航电校准器        对接口
//   SAS校准器         航天集成电脑      集成手柄控制器
//   小型火箭推进器×4  火箭模块：乘客座椅  航天器载人舱室标准外壳
//
// 原配方（unbound 本体）：PGP / AHA / PWP = 船体板+光学玻璃 / 航电+皮革 / 船体板+接线
// → 2026-11-25 改成一整块「航电 + 结构 + 舱体」的装配式配方，把第二章新增的航天部件全部吃进去
// → 2026-12-05 用户要求：从工作台移植到【基础装配机】，消耗液态焊锡 3B（3000mB）
// → 2026-12-05 追加（用户委托）：把「气闸门」换成 4 个小型火箭推进器
//   （飞船隔热罩下方四角各装一台反推发动机，正好一次装配机产出的一批 4 个用完；
//    种类数仍是 9 种，输入槽位上限不变）
//
//   基础装配机 9 个物品输入槽，本配方正好 9 种（各 1 个），占满；
//   流体罐 32000mB，3B 焊锡无压力。
//   ⚠ 9 种已是槽位上限，以后不要再往里加料（要么并成中间件，要么拆成两步）。
//
// ⚠ 只删/重写这一条 unbound 配方，不动 jar 本体与其他配方
// ============================================================
ServerEvents.recipes(event => {
	// 兜底清掉本体有序/无序配方（本体 id = unbound:lunar_rocket）
	event.remove({ output: 'unbound:lunar_rocket' })

	const FE_PER_TICK = 32

	// 9 件舱内件一次性总装：结构 + 航电 + 舱体
	const PARTS = [
		{ item: 'kubejs:pressure_relief_valve', count: 1 },   // 泄压阀
		{ item: 'unbound:avionics', count: 1 },               // 航电校准器
		{ item: 'kubejs:docking_port', count: 1 },            // 对接口
		{ item: 'kubejs:sas_calibrator', count: 1 },          // SAS 校准器
		{ item: 'kubejs:space_integrated_computer', count: 1 }, // 航天集成电脑
		{ item: 'kubejs:integrated_handheld_controller', count: 1 }, // 集成手柄控制器
		{ item: 'kubejs:small_rocket_thruster', count: 4 },  // 小型火箭推进器（隔热罩下方四角反推组，替代原气闸门）
		{ item: 'unbound:module_passenger_seat', count: 1 },  // 火箭模块：乘客座椅
		{ item: 'kubejs:crew_cabin_hull', count: 1 }          // 航天器载人舱室标准外壳
	]

	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 800,      // 40s
		priority: 0,
		inputs: {
			item: PARTS.map(function (p) {
				return { content: { item: p.item, count: p.count } }
			}),
			// 焊接：3B 液态焊锡（整舱 9 个部件一次性焊装）
			fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 3000 } }],
			forge_energy: [{ content: FE_PER_TICK, perTick: true }]
		},
		outputs: { item: [{ content: { item: 'unbound:lunar_rocket', count: 1 } }] }
	}, 'unbound:assembling/lunar_rocket_cabin')

	console.info('[登月火箭舱室] 配方已移植到基础装配机：9 件舱内件 + 3000mB 液态焊锡 → 驾驶舱（40s）')
})
