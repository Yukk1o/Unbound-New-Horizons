// ============================================================
// 控制器物品备注（tooltip）：接口需求写在物品悬浮提示里
// ⚠ KubeJS 2101 事件名实证（ItemEvents.class 常量池）：modifyTooltips
//    （不是旧教程的 ItemEvents.tooltip，那个在此版本不存在）
// KubeJS client 脚本，F3+T 或重启生效
// ============================================================

ItemEvents.modifyTooltips(event => {
	// 基础机身外壳（其他机器的机身件；辊压机 2026-11-26 起改用钢金属板/石板钢面板）
	event.add('kubejs:plate_roller_casing', [
		Text.gray('其他基础机器的机身件（破碎机/锅炉等）'),
		Text.darkGray('工作台合成：钢板×4 → 基础机身外壳×4'),
		Text.darkGray('外观与末影管道基础机器同款')
	])

	// 流体反应内缸
	event.add('kubejs:fluid_reaction_core', [
		Text.gray('流体反应发电机的芯体，内缸层整层 15 个'),
		Text.darkGray('装配机合成：一次产 4 个（密封燃烧内缸×3 + 火花塞×1 + 钛面板×4 + 铌×2 + 导线×8）')
	])

	// 密封燃烧内缸（原"气缸"）：2026-11-28 用户要求去掉 tooltip，不再添加

	// 火花塞（原"点火发生器"，内缸点火件）
	event.add('kubejs:ignition_generator', [
		Text.gray('流体反应内缸的点火组件——火花塞（每 4 个内缸需 1 个）')
	])

	// 废气排放道
	event.add('kubejs:exhaust_vent', [
		Text.gray('发电机的顶置烟囱（固定位置），工作时向上喷废气')
	])

	// 装配机械（装配厂内部填充方块）
	event.add('kubejs:assembly_machinery', [
		Text.gray('巨构·装配厂的内部芯体，塔内 1×1×8 竖井填满 8 个'),
		Text.darkGray('装配机合成：机械臂×4 + 钛面板×4 + 铌锭×4 + 导线×16')
	])

	// 机械臂（装配机械核心件）
	event.add('kubejs:mechanical_arm', [
		Text.gray('装配机械的核心件（每台装配机械需 4 个）'),
		Text.darkGray('装配机合成：纳米核心处理器×1 + 钛齿轮×2 + 石板钢齿轮×2 + 铜管×4 + 导线×8')
	])
})
