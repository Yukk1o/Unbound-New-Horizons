// ============================================================
// 现代化机器外壳（KubeJS startup，方块注册需重启游戏）
//   · 材质来源：MEK 电力熔炉（energized_smelter）的整体灰黑配色与板面结构
//   · 前脸已去除原机器的「窗口」，改为同侧板拉丝面 + 底部进风格栅
//   · 六面区分：正面 拉丝板+进风格栅 / 侧面 上下双板+分模槽 /
//               顶面 散热格栅 / 背面 检修板+顶缘格栅 / 底面 支脚+排流槽
//   · 定位：中后期通用机器外壳（多方块墙体、机器基座、机箱）
//   · 配方：暂未定，留空
// ============================================================
StartupEvents.registry('block', event => {
	const CAS = 'kubejs:block/modern_casing'
	event.create('modern_machine_casing')
		// 先六面统一给侧板，再逐面覆写 —— 避免任何一面漏贴图
		.texture(['up', 'down', 'north', 'south', 'east', 'west'], CAS + '_side')
		.texture(['north'], CAS + '_front')
		.texture(['south'], CAS + '_back')
		.texture(['up'], CAS + '_top')
		.texture(['down'], CAS + '_bottom')
		// 破坏碎块粒子取样用的贴图：六面模型不带 particle 会回退成缺失贴图（黑紫棋盘格）
		.texture(['particle'], CAS + '_side')
		.hardness(5.0)
		.resistance(9.0)
		.tagBlock('minecraft:mineable/pickaxe')
		.tagBlock('minecraft:needs_iron_tool')
})
