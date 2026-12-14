// ============================================================
// 剪切粘贴 / 破坏小帮手 · 高级装配机配方（2026-12-13 用户定稿）
//
//   「走高级装配机」——只注册 unbound:advanced_assembling，
//   不注册基础机（同离子推进器口径），配方里也不含任何机器本身。
//
//   材料（用户指定，全部高级科技线）：
//     · 高级电路芯片 —— 标签 #c:circuits/mv
//     · 钛板 —— kubejs:titanium_plate
//     · 高级传感器 / 高级发射器 / 高级力场发生器
//     · 液态焊锡 —— kubejs:liquid_solder（用户"也要焊锡"）
//
//   两把工具各以一件高级部件×2 体现差异，先 remove jar 内原版合成，绝不重复。
//   ⚠ 纯 server 脚本，/kubejs reload 生效；工具物品来自 buildinggadgets2.jar。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var SOLDER = 20
	var PLATE = 'kubejs:titanium_plate'                          // 钛板
	var SENSOR = 'kubejs:advanced_sensor'                        // 高级传感器
	var EMIT = 'kubejs:advanced_emitter'                         // 高级发射器
	var FIELD = 'kubejs:advanced_force_field_generator'          // 高级力场发生器

	// [产物, 核心部件(×2), 次级部件A(×1), 次级部件B(×1), 时长t]
	var TABLE = [
		// 剪切粘贴小帮手 = 高级发射器主导（投射剪切体），传感器 + 力场各一
		['buildinggadgets2:gadget_cut_paste', EMIT, SENSOR, FIELD, 240],
		// 破坏小帮手 = 高级力场发生器主导（破坏力场），传感器 + 发射器各一
		['buildinggadgets2:gadget_destruction', FIELD, SENSOR, EMIT, 240]
	]

	var done = 0
	TABLE.forEach(function (row) {
		var out = row[0], core = row[1], subA = row[2], subB = row[3], time = row[4]
		var baseId = 'unbound:advanced_assembling/' + String(out).replace('buildinggadgets2:', 'gadget_')
		try {
			event.remove({ output: out })   // 移除 jar 内原版铁锭/宝石/剪刀合成
			event.custom({
				type: 'unbound:advanced_assembling',   // 只走高级装配机
				duration: time,
				priority: 0,
				inputs: {
					item: [
						{ content: { tag: 'c:circuits/mv', count: 2 } },         // 高级电路芯片（标签）
						{ content: { item: PLATE, count: 6 } },                  // 钛板 ×6
						{ content: { item: core, count: 2 } },                   // 核心部件 ×2
						{ content: { item: subA, count: 1 } },                   // 次级部件 ×1
						{ content: { item: subB, count: 1 } }                    // 次级部件 ×1
					],
					fluid: [{ content: { fluid: 'kubejs:liquid_solder', amount: SOLDER } }], // 液态焊锡
					forge_energy: [{ content: 352, perTick: true }]              // 高精度 320×1.1
				},
				outputs: {
					item: [{ content: { item: out, count: 1 } }]
				}
			}).id(baseId)
			done++
		} catch (e) {
			console.warn('[建筑小帮手高级配方] 失败 ' + out + ': ' + e)
		}
	})
	console.info('[建筑小帮手高级配方] 高级装配机配方 ' + done + ' 条（剪切粘贴/破坏，仅高级机）')
})
