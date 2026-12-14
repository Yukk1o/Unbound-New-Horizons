// ============================================================
// 航天集成电脑系列（2026-11-25）
//
//   电脑屏幕 computer_screen            ┐
//   航天电脑机箱 computer_chassis        ├→ 航天集成电脑 space_integrated_computer
//   电脑键盘 computer_keyboard          ┘
//   集成手柄控制器 integrated_handheld_controller（独立设备）
//
// 本轮只做贴图 + 物品注册，配方后续再定（用户明确：先画贴图，别给配方）
// 贴图：tmp_dust/gen_space_computer.py
//       配色对齐 unbound 本体 avionics（深灰基板 + 绿电路 + 金端点），全部 100% 纯黑描边
// ⚠ startup 物品，新增需完整重启客户端/服务端
// ⚠ 本版 KubeJS 的 ItemBuilder 没有 .tooltip()，不要加
// ============================================================
StartupEvents.registry('item', event => {
	// 三大部件
	event.create('computer_screen')
		.texture('kubejs:item/computer_screen')
		.maxStackSize(64)

	event.create('computer_chassis')
		.texture('kubejs:item/computer_chassis')
		.maxStackSize(64)

	event.create('computer_keyboard')
		.texture('kubejs:item/computer_keyboard')
		.maxStackSize(64)

	// 整机（部件组装产物）
	event.create('space_integrated_computer')
		.texture('kubejs:item/space_integrated_computer')
		.maxStackSize(16)

	// 集成交互设备
	event.create('integrated_handheld_controller')
		.texture('kubejs:item/integrated_handheld_controller')
		.maxStackSize(1)

	// 姿态/导航部件（2026-11-25 追加，同样只做物品不配方）
	//   航天陀螺仪：万向轮缘 + 金色平衡环 + 青色转子毂
	event.create('space_gyroscope')
		.texture('kubejs:item/space_gyroscope')
		.maxStackSize(16)

	//   SAS校准器：仪表盒 + 人工地平仪（上青下暗 + 金色地平线）
	event.create('sas_calibrator')
		.texture('kubejs:item/sas_calibrator')
		.maxStackSize(16)

	// 舱体结构件（2026-11-25 追加，只做物品）
	//   航天器泄压阀：横管 + 阀体 + 手轮
	event.create('pressure_relief_valve')
		.texture('kubejs:item/pressure_relief_valve')
		.maxStackSize(16)

	//   航天器载人舱室标准外壳：竖放舱段 + 舷窗
	event.create('crew_cabin_hull')
		.texture('kubejs:item/crew_cabin_hull')
		.maxStackSize(16)

	//   对接口：环形端面 + 引导环
	event.create('docking_port')
		.texture('kubejs:item/docking_port')
		.maxStackSize(16)

	// —— 电脑硬件 6 件套（2026-11-28）——
	//   装配链：6 件 → LTX 装配机 → 航天电脑机箱 computer_chassis
	//   贴图：tmp_dust/gen_computer_parts.py（avionics 配色 + GT 电路语言）
	//   ⚠ 电源机箱 = 带电源的完整机箱（PSU 一体）
	event.create('computer_hard_drive')
		.texture('kubejs:item/computer_hard_drive')
		.maxStackSize(64)

	event.create('computer_ram')
		.texture('kubejs:item/computer_ram')
		.maxStackSize(64)

	event.create('computer_cpu')
		.texture('kubejs:item/computer_cpu')
		.maxStackSize(64)

	event.create('computer_gpu')
		.texture('kubejs:item/computer_gpu')
		.maxStackSize(64)

	event.create('computer_psu_case')
		.texture('kubejs:item/computer_psu_case')
		.maxStackSize(64)

	event.create('computer_motherboard')
		.texture('kubejs:item/computer_motherboard')
		.maxStackSize(64)

	// —— 外设中间件（2026-12-05）——
	//   液晶显示面板：屏幕的内屏模组（两块玻璃基板 + 光刻胶 + 金线，环氧封边）
	//   键盘薄膜电路：琥珀聚酰亚胺薄膜 + 银浆触点矩阵（尼龙布 + 金线 + 光刻胶，环氧贴膜）
	//   贴图：tmp_tex/gen_io_parts.py（钢板/聚酰亚胺四级渐变，黑描边，光源左上）
	event.create('lcd_panel')
		.texture('kubejs:item/lcd_panel')
		.maxStackSize(64)

	event.create('keyboard_membrane')
		.texture('kubejs:item/keyboard_membrane')
		.maxStackSize(64)

	// —— 航天部件中间件（2026-12-05）——
	//   航天控制线束：排针连接器 + 三芯线 + 扎带（手柄/SAS/陀螺仪/航电共用）
	//   承压密封环：不锈钢环 + 橡胶密封面（泄压阀/舱壳共用）
	//   贴图：tmp_tex/gen_flight_parts.py
	event.create('flight_control_harness')
		.texture('kubejs:item/flight_control_harness')
		.maxStackSize(64)

	event.create('pressure_seal_ring')
		.texture('kubejs:item/pressure_seal_ring')
		.maxStackSize(64)
})
