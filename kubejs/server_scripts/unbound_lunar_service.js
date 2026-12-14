// ============================================================
// 登月火箭仪器舱（unbound:lunar_service）配方（2026-12-05 用户委托）
//
//   登月火箭结构 y10 —— 位于二级燃料箱与驾驶舱之间，就是真实的「服务舱 / 仪器舱」
//   功能定位：航电与姿控中枢 + 电源分配 + 舱段结构 + 外部绝热
//
//   ── 走【基础装配机】unbound:assembling，焊接用液态焊锡 ──
//
//   构成（16 件 / 7 种，占 7 个物品输入槽，留 2 槽备用）：
//     四角结构件  航天板 ×4          （舱段承力蒙皮，前后端框）
//     左右中线    复合合金板 ×2      （内衬加强框）
//     外部绝热    隔热瓦 ×2          （服务舱外壁隔热，非增压段）
//     功能件      航天陀螺仪 ×1      （三轴姿态基准；服务舱现在只带陀螺，
//                                     不带 SAS 校准器——见下方成本说明）
//     连接件      航天控制线束 ×2    （航电↔驾驶舱↔引擎的两条主干）
//     紧固件      银螺栓 ×4          （法兰锁固）
//     密封件      承压密封环 ×2      （与上下舱段的对接密封面）
//
//   ⚠ 2026-12-05 用户拍板，两次减料：
//     ① 删「航天集成电脑」—— 6 件硬件→机箱 + 屏幕(t2电路+集成电路×2+晶体管8
//        +电容6) + 键盘(t1电路×2+晶体管4+电容2) 三层装配，过重；
//     ② 删「SAS 校准器」—— 它自己就吃 t2 电路 + 集成电路×2 + 传感器×2
//        + 液晶面板 + 线束，还额外要 1 台航天陀螺仪，等于陀螺仪的加法叠加，
//        贵得离谱。
//     两次都是「删掉不补」，槽位空出来了也不往里塞别的东西。
//
//   ⚠ 剩 2 槽缓冲；以后要加推进剂/RCS 请单独做「服务舱推进模块」，不要塞这里
//
//   ⚠ 同步删除 unbound_lunar_parts.js 里仪器舱的 1:1 转换旁路
//     （lunar_service_from_rocket_hull，否则绕过装配机白拿）
//   能量 32 FE/t，与其余航天部件链一致
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 32

	// ---------- 删旧的 1:1 转换旁路 ----------
	event.remove({ id: 'unbound:lunar_service_from_rocket_hull' })

	// ---------- 仪器舱 ----------
	const PARTS = [
		{ item: 'unbound:hull_plate', count: 4 },              // 四角：舱段承力蒙皮
		{ item: 'kubejs:composite_alloy_plate', count: 2 },    // 左右中线：内衬加强框
		{ item: 'unbound:heat_tile', count: 2 },               // 外部绝热瓦
		{ item: 'kubejs:space_gyroscope', count: 1 },          // 功能：三轴姿态基准
		{ item: 'kubejs:flight_control_harness', count: 2 },   // 连接：航电主干线束
		{ item: 'kubejs:silver_bolt', count: 4 },              // 紧固：法兰锁固
		{ item: 'kubejs:pressure_seal_ring', count: 2 }        // 密封：与上下舱段对接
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
			fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: 400 } }],
			forge_energy: [{ content: FE_PER_TICK, perTick: true }]
		},
		outputs: { item: [{ content: { item: 'unbound:lunar_service', count: 1 } }] }
	}, 'unbound:assembling/lunar_part_lunar_service')

	console.info('[登月仪器舱] 基础装配机配方已注册：7 种 16 件 + 焊锡 400mB → 仪器舱（30s）；'
		+ '按用户要求已删航天集成电脑与 SAS 校准器，槽位留 2 格备用；已删除 rocket_hull 1:1 转换旁路')
})
