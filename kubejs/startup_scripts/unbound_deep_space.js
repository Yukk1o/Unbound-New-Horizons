// ============================================================
// 深空材料两件套（2026-11-24 用户定稿）
//
// 1) 深空蜂窝体合金锭 deep_space_honeycomb_ingot
//    - 定位：星舰级进阶材料。原料只能从"星舰才能抵达"的星球采集
//    - 用途：船坞结构件（原蒙皮板 hull_plate 的位置）
//    - 贴图：assets/kubejs/textures/item/deep_space_honeycomb_ingot.png
//            32×32（蜂窝六边形需要足够像素才读得出来，本包唯一 32px 物品）
//
// 2) 高科技深空协作芯片 deep_space_collab_circuit
//    - 定位：船坞控制核心（原电路板 circuit_board 的位置）
//    - 用途：船坞控制台
//
// 设计闭环（用户 2026-11-24 口述）：
//   巨构装配厂造第一台星舰 → 开星舰去专属星球采料 → 深空蜂窝体合金锭
//   → 船坞（吃锭 + 芯片）→ 船坞升级星舰（c→b→a→s）
//   即：有星舰和装配厂也做不出船坞，必须真的飞出去采过料。
//
// ⚠ 物品注册属 startup 阶段：改本文件必须重启游戏，/reload 无效
// ⚠ 两者当前【没有获取配方】（用户：配方后面再定）
// ============================================================
StartupEvents.registry('item', event => {
	// —— 星舰级结构材料 ——
	event.create('deep_space_honeycomb_ingot')
		.texture('kubejs:item/deep_space_honeycomb_ingot')
		.maxStackSize(64)
		.tooltip('§5蜂窝夹层 · 星际级轻质高强合金')
		.tooltip('§8原料仅在星舰方可抵达的星球上产出')

	// —— 船坞控制芯片 ——
	event.create('deep_space_collab_circuit')
		.texture('kubejs:item/deep_space_collab_circuit')
		.maxStackSize(16)
		.tooltip('§b多舰协作调度核心')
		.tooltip('§8船坞控制台的中枢芯片')
})
