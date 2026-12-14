// ============================================================
// 精英现代化机器外壳 + 钛板（KubeJS startup，2026-12-06 用户拍板）
//
//   · 方块 kubejs:elite_machine_casing「精英现代化机器外壳」
//       - 结构完全沿用 kubejs:modern_machine_casing 六面（板缝/格栅/检修板/支脚槽一致）
//       - 材质分两层：上段 9 行 = 钛（银灰冷调、拉丝金属）
//                     中间 1 行 = 分模槽
//                     下段 6 行 = 聚乙烯（乳白偏青、哑光砂面）
//       - 顶面全钛（抛光拉丝板），底面全聚乙烯（绝缘底座）
//
//   · 物品 kubejs:titanium_plate「钛板」
//       - 唯一来源 = 板材辊压机：1 钛锭 + 板模具 → 2 钛板（见 unbound_plate_roller.js）
//       - 矿物词典 c:plates/titanium（server_scripts/tags.js）
//
//   ⚠ startup 脚本：新增物品/方块必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================

StartupEvents.registry('block', event => {
	const CAS = 'kubejs:block/elite_casing'
	event.create('elite_machine_casing')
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

StartupEvents.registry('item', event => {
	// 钛板：精英外壳的主结构板材
	event.create('titanium_plate')
		.texture('kubejs:item/titanium_plate')
		.maxStackSize(64)
})
