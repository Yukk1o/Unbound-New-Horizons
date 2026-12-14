// ============================================================
// 建筑小帮手三件工具 · 装配机配方重写（2026-12-13 用户定稿）
//
//   把 buildinggadgets2 的 建筑 / 更替 / 复制粘贴 三把小帮手，
//   从原版「铁锭 + 宝石」合成，改为【基础 / 高级装配机】装配配方。
//
//   材料统一走本整合包科技线（用户指定）：
//     · 电路芯片 T1 —— 标签 #c:circuits/lv（用标签，不写死物品）
//     · 现代复合板 —— kubejs:composite_alloy_plate（现代化多层复合合金材料板）
//     · 基础款信号三件套 —— signal_sensor / force_field_generator / signal_emitter
//     · 焊锡 —— kubejs:liquid_solder（流体）
//
//   三把工具各以一种核心部件×2 体现功能差异，另两件各×1；
//   先 event.remove 掉 jar 内原版合成，再注册装配机配方，绝不重复。
//
//   经 global.UB_ASSEMBLY 桥双注册：基础机 210 FE/t、高级机 320 FE/t（时长×0.9）。
//   ⚠ 纯 server 脚本，/kubejs reload 生效；工具物品来自 buildinggadgets2.jar（已存在）。
//   ⚠ Rhino：回调里只用 var。物品输入 5 种 ≤ 9 槽，安全。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var SOLDER = 20
	var PLATE = 'kubejs:composite_alloy_plate'           // 现代化多层复合合金材料板
	var SENSOR = 'kubejs:signal_sensor'                  // 基础传感器
	var EMIT = 'kubejs:signal_emitter'                   // 基础发射器
	var FIELD = 'kubejs:force_field_generator'           // 基础力场发生器

	// [产物, 核心部件(×2), 次级部件A(×1), 次级部件B(×1), 时长t]
	var TABLE = [
		// 建筑小帮手 = 传感器主导（感知建造落点），发射器 + 力场各一
		['buildinggadgets2:gadget_building', SENSOR, EMIT, FIELD, 160],
		// 更替小帮手 = 力场发生器主导（替换方块的力场），传感器 + 发射器各一
		['buildinggadgets2:gadget_exchanging', FIELD, SENSOR, EMIT, 160],
		// 复制粘贴小帮手 = 发射器主导（投射复制体），力场 + 传感器各一
		['buildinggadgets2:gadget_copy_paste', EMIT, FIELD, SENSOR, 160]
	]

	var done = 0
	TABLE.forEach(function (row) {
		var out = row[0], core = row[1], subA = row[2], subB = row[3], time = row[4]
		var baseId = 'unbound:assembling/' + String(out).replace('buildinggadgets2:', '')
		try {
			// 移除 jar 内原版铁锭/宝石合成（按产物精确匹配）
			event.remove({ output: out })
			global.UB_ASSEMBLY(event, {
				type: 'unbound:assembling',
				duration: time,
				priority: 0,
				inputs: {
					item: [
						{ content: { tag: 'c:circuits/lv', count: 3 } },
						{ content: { item: PLATE, count: 4 } },
						{ content: { item: core, count: 2 } },
						{ content: { item: subA, count: 1 } },
						{ content: { item: subB, count: 1 } }
					],
					fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: SOLDER } }],
					forge_energy: [{ content: 32, perTick: true }]
				},
				outputs: {
					item: [{ content: { item: out, count: 1 } }]
				}
			}, baseId)
			done++
		} catch (e) {
			console.warn('[建筑小帮手配方] 失败 ' + out + ': ' + e)
		}
	})
	console.info('[建筑小帮手配方] 装配机配方 ' + done + ' 条（建筑/更替/复制粘贴，基础+高级双注册）')
})
