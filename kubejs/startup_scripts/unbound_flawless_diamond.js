// ============================================================
// 纯洁无暇的钻石 flawless_diamond（KubeJS startup，2026-12-06 用户需求）
//
//   定位：钻石的高阶精加工材料（后续望远镜镜片 / 光学 / 精密件用）
//   获取：基础激光雕刻机（MMCR 多方块 unboundmm:basic_laser_engraver）
//         1 钻石 → 1 纯洁无暇的钻石，20 秒（见 unbound_flawless_diamond.js）
//   贴图：tmp_tex/flawless/gen_flawless_v6.py（16px 13 切面 + 深靛描边）
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================
StartupEvents.registry('item', event => {
	event.create('flawless_diamond')
		.texture('kubejs:item/flawless_diamond')
		.maxStackSize(64)
	console.info('[无暇钻石] 注册 kubejs:flawless_diamond')
})
