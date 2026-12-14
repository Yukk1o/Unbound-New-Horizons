// ============================================================
// 反射望远镜部件系列（2026-11-29 精简版：7 → 4 个）
//   现实反射望远镜（牛顿式）考究，2026-11-29 用户拍板"LT装配机组装+简化"
//   镜坯 mirror_blank            圆形玻璃镜盘（研磨前）
//   副镜 secondary_mirror        牛顿式 45° 平面椭圆副镜
//   副镜十字架 spider_vane        固定副镜的四叶十字支架
//   平衡配重 counterweight       赤道仪配重圆饼（并入赤道仪配方）
//   已删减：focuser / finder_scope / mirror_cell（本体 4 部件终装不需要）
// 贴图：tmp_dust/gen_telescope_parts_v1.py（超采样管线）
// ⚠ startup 物品，新增需完整重启客户端/服务端
// ============================================================
StartupEvents.registry('item', event => {
	event.create('mirror_blank')
		.texture('kubejs:item/mirror_blank')
		.maxStackSize(16)

	event.create('secondary_mirror')
		.texture('kubejs:item/secondary_mirror')
		.maxStackSize(16)

	event.create('spider_vane')
		.texture('kubejs:item/spider_vane')
		.maxStackSize(16)

	event.create('counterweight')
		.texture('kubejs:item/counterweight')
		.maxStackSize(16)
})
