// ============================================================
// 剩余结构件所需的三个新零件（2026-12-10 用户要求）
//
//   kubejs:mirror_segment   定日镜反光镜片  —— 定日镜 / 太阳能光伏单元的镜面层
//   kubejs:port_terminal_strip 通用接口端子排 —— 8 种 MV 通用接口的共用接线件（钛壳 + 铜柱）
//   kubejs:dock_clamp       船坞锁扣总成    —— 船坞对接口的机械锁
//
//   贴图：preview/_gen_new_parts.py（逐像素：镜面冷银渐变 + 斜高光 / 钛壳端子排 + 铜柱螺帽 /
//         U 形卡钳 + 铜金销轴，全部带描边与分层明暗，不是单色块）
//   配方：server_scripts/unbound_structure_recipes.js
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================
StartupEvents.registry('item', event => {
	event.create('mirror_segment')
		.texture('kubejs:item/mirror_segment')
		.maxStackSize(64)

	event.create('port_terminal_strip')
		.texture('kubejs:item/port_terminal_strip')
		.maxStackSize(64)

	event.create('dock_clamp')
		.texture('kubejs:item/dock_clamp')
		.maxStackSize(64)

	console.info('[结构件零件] 注册 反光镜片 / 接口端子排 / 船坞锁扣')
})
