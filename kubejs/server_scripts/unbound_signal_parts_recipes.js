// ============================================================
// 信号 / 力场组件 · 传感器与发射器本体配方（2026-12-04 用户定稿）
//
//   此前 startup_scripts/unbound_signal_parts.js 只注册物品、配方暂缓，
//   本次先补齐传感器与发射器两条；2026-12-06 15:57 再补基础力场发生器装配机配方。
//   2026-12-06 15:57：传感器/发射器宝石由无瑕钻石改回普通钻石（minecraft:diamond）。
//
//   材料 id：
//     纯洁无暇的钻石       kubejs:flawless_diamond（2026-12-06 13:31：绿宝石→钻石→无瑕钻石）
//     现代化复合材料杆      kubejs:composite_alloy_rod
//     现代化复合材料板      kubejs:composite_alloy_plate
//     电路芯片（LTX）       ltxi:t1_circuit
//     线束                 unbound:wiring
// ============================================================
ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// ① 传感器 kubejs:signal_sensor —— 1 无瑕钻石 + 2 杆 + 3 板（锅形）
	//    P = 板（左上/右上锅壁 + 下中锅底），R = 杆（两侧支架），D = 无瑕钻石（锅心）
	//    P   P
	//    R D R
	//      P
	// --------------------------------------------------------
	event.remove({ output: 'kubejs:signal_sensor' })
	event.shaped('kubejs:signal_sensor', [
		'P P',
		'RDR',
		' P '
	], {
		P: 'kubejs:composite_alloy_plate',
		R: 'kubejs:composite_alloy_rod',
		D: 'minecraft:diamond'
	}).id('kubejs:signal_parts/signal_sensor')

	// --------------------------------------------------------
	// ② 发射器 kubejs:signal_emitter —— 按用户截图摆放（图中石英位 = 无瑕钻石）
	//    左上/右下 = 线束，右上/左下 = LTX 电路芯片，
	//    四边中格 = 复合材料杆，正中 = 无瑕钻石
	//    W R C
	//    R D R
	//    C R W
	// --------------------------------------------------------
	event.remove({ output: 'kubejs:signal_emitter' })
	event.shaped('kubejs:signal_emitter', [
		'WRC',
		'RDR',
		'CRW'
	], {
		W: 'unbound:wiring',
		R: 'kubejs:composite_alloy_rod',
		C: '#c:circuits/lv',
		D: 'minecraft:diamond'
	}).id('kubejs:signal_parts/signal_emitter')

	// --------------------------------------------------------
	// ③【本次新增】力场发生器 kubejs:force_field_generator（基础版，非高级）
	//    2026-12-06 15:57 用户指令：走装配机（unbound:assembling）。
	//    2026-12-12 用户定稿：高级电路芯片 → 电路芯片（T1）标签 c:circuits/lv；
	//      超高压线圈 kubejs:uhv_coil ×4 → 线束 unbound:wiring ×4。
	//    现配方：4 现代复合材料板 + 4 线束 + 1 T1 电路芯片 + 1 普通钻石。
	//    与高级版区别：高级版用钛板+无瑕钻石+焊锡；本基础版用复合材料板+普通钻石。
	//    用户只说「走装配机」未指定焊锡，按基础件常规不加流体、只给能量。
	// --------------------------------------------------------
	event.remove({ output: 'kubejs:force_field_generator' })
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 200,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: 'kubejs:composite_alloy_plate', count: 4 } },
				{ content: { item: 'unbound:wiring', count: 4 } },
				{ content: { tag: 'c:circuits/lv', count: 1 } },
				{ content: { item: 'minecraft:diamond', count: 1 } }
			],
			forge_energy: [{ content: 32, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:force_field_generator', count: 1 } }]
		}
	}, 'unbound:assembling/kubejs_force_field_generator')

	console.info('[信号组件] 传感器/发射器宝石改为普通钻石；基础力场发生器装配机配方已注册（复材板4+线束4+T1电路芯片1+钻石1）')
})
