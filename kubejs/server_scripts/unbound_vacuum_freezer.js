// ============================================================
// 真空冷冻机：控制器合成 + 相关基础配方（server，/reload 生效）
// 控制器 ID 由 MMCR 运行时注册：mmcr:vacuum_freezer_controller
// 定位 T3：与化学反应釜同级造价，略带冰元素点缀
// ============================================================

ServerEvents.recipes(event => {
	// —— 控制器（工作台）：T3 门槛 = T2电路 + 双层电容 + 冰 ——
	event.shaped('mmcr:vacuum_freezer_controller', ['SIS', 'DCT', 'SWS'], {
		S: 'ltxi:slatesteel_block',
		I: 'minecraft:packed_ice',
		D: 'enderio:double_layer_capacitor',
		C: '#c:circuits/mv',
		T: 'unbound:copper_tube',
		W: 'unbound:wiring'
	})

	// —— 冷却液长矛联动提示：本体配方保留不动（不删本体用途）——
})
