// ============================================================
// 火箭模块：着陆支架（unbound:module_landing_gear）配方（2026-12-05 用户委托）
//
//   改前（jar 原版工作台配方 + recipes.js 里的重放版，pattern [' A ','GNG','P P']）：
//       航电 avionics ×1 + 钛锭 titanium_ingot ×2 + 喷管 nozzle ×1 + 船体板 hull_plate ×2
//
//   用户要求：删掉 2 个钛锭、删掉喷管，加入 2 个航天级复合合金材料锭，
//            并把配方从工作台改到【基础装配机】。
//
//   改后（4 件 / 3 种）：
//       航电 avionics ×1                      （着陆控制：腿的展开/锁定指令）
//       航天级复合合金材料锭 ×2                （腿节与缓冲筒，承落地冲击）
//       船体板 hull_plate ×2                  （接箭体的安装座 / 撑杆耳片）
//       液态焊锡 350mB，30s，32 FE/t
//
//   定位：着陆腿是唯一「没装就摔」的保命件（legs 缺失 → 箭体高速撞地），
//         所以保留航电与船体板安装座，把钛锭/喷管换成一档更高的航天复材锭。
//   焊锡 350mB：比逃逸塔支撑架(250)重、比燃烧室(400)轻，4 条腿 + 液压缓冲的量。
//
//   ⚠ 工作台旧配方由 recipes.js 里的
//     `event.remove({ id: 'unbound:module_landing_gear' })` 清掉；
//     本条装配机配方 id 是 unbound:assembling/module_landing_gear，不会被误删。
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 32

	// 兜底再清一次原版工作台配方（幂等，重复 remove 无副作用）
	event.remove({ id: 'unbound:module_landing_gear' })

	const PARTS = [
		{ item: 'unbound:avionics', count: 1 },                     // 着陆控制
		{ item: 'kubejs:aerospace_composite_ingot', count: 2 },     // 腿节 / 缓冲筒
		{ item: 'unbound:hull_plate', count: 2 }                    // 安装座 / 撑杆耳片
	]

	var ings = []
	PARTS.forEach(function (p) {
		ings.push({ content: { item: p.item, count: p.count } })
	})

	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 600,        // 30s
		priority: 0,
		inputs: {
			item: ings,
			fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 350 } }],
			forge_energy: [{ content: FE_PER_TICK, perTick: true }]
		},
		outputs: { item: [{ content: { item: 'unbound:module_landing_gear', count: 1 } }] }
	}, 'unbound:assembling/module_landing_gear')

	console.info('[着陆支架] 配方已改基础装配机：航电×1 + 航天复材锭×2 + 船体板×2 + 焊锡 350mB（30s）；'
		+ '已删钛锭×2 与喷管×1，工作台旧配方已清')
})
