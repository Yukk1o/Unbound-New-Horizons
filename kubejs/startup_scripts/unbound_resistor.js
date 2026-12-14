// ============================================================
// 电阻（kubejs:resistor）：T1 电路工作台配方的新组件
// 贴图：kubejs/assets/kubejs/textures/item/resistor.png（程序生成）
// 配方：红石×1 + 铁粒×1 → 电阻×2（在 recipes.js 定义）
// ============================================================
StartupEvents.registry('item', event => {
	event.create('resistor')
		.displayName('电阻')
		.tooltip('§7 T1 电路的基础元件')
		.maxStackSize(64)
})
