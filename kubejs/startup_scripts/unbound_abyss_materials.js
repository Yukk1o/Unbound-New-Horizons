// ============================================================
// 阶段材料（格雷式「一锭开阶段」架构）
//   T4 开阶锭：托林合金锭 tholin_alloy_ingot（土星托林琥珀 + 钛 熔炼）
//   T6 开阶锭：深渊之锭   abyss_ingot     （虚空碎片 + 四钛镍铁 + 锇铱 装配）
//   入门芯片：深渊处理核心 abyss_circuit  → 已更名「湿件精神模拟处理单元」（T5 电路 + 深渊之锭）
// 贴图：assets/kubejs/textures/item/（静态锭 / 8 帧白光扫描芯片）
//       assets/unboundmm/textures/item/abyss_ingot.png（12 帧白光下滑扫描）
// ============================================================
StartupEvents.registry('item', event => {
	// —— T4 阶段锭：琥珀金 ——
	event.create('tholin_alloy_ingot')
		.texture('kubejs:item/tholin_alloy_ingot')
		.maxStackSize(64)

	// —— T6 毕业材料 ——
	event.create('abyss_ingot')
		.texture('unboundmm:item/abyss_ingot')
		.maxStackSize(64)

	// —— T6 毕业芯片 ——
	event.create('abyss_circuit')
		.texture('kubejs:item/abyss_circuit')
		.maxStackSize(16)
})
