// ============================================================
// 电路基板材料链（2026-11-22 用户定案）
//   树脂 resin        —— 各粉碎机研磨任意原木（SAG 60%；unbound/IE/ltxi/Mek 100%）
//   树脂基板 resin_board —— 木台阶切割 → 覆膜切片 → 任意合金炉烤制（2026-11-26 定稿，唯一来源）
//   电路基板 circuit_substrate —— 树脂基板 + 红石 + 金粒
//   → ltxi 基础电路(t1_circuit) 配方新增电路基板×1
// 贴图：assets/unboundmm/textures/item/（与气缸等一致）
// ============================================================
StartupEvents.registry('item', event => {
	event.create('resin')
		.texture('unboundmm:item/resin')
		.maxStackSize(64)
	event.create('resin_board')
		.texture('unboundmm:item/resin_board')
		.maxStackSize(64)
	event.create('circuit_substrate')
		.texture('unboundmm:item/circuit_substrate')
		.maxStackSize(64)
})
