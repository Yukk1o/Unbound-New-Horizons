// ============================================================
// MMCR 多方块结构定义（server 脚本，/reload 热重载生效）
//
//   作用：为自建机器注册「精确结构 pattern」→
//     ① JEI 里直接显示多方块摆放结构与材料清单（无需先成型一次）
//     ② 成型校验按 pattern 执行：接口数量由 portRequirements 强制
//
//   方向语义（BlockArray.Builder 反编译实证）：
//     · 每个 pattern() 调用 = 一个竖直切片墙（4宽×4高等）
//     · 切片内第一行 = 底层（y 从低到高）
//     · 切片沿 z 排列，最后一片 = 控制器所在面（机身在控制器背后延伸）
//     · 控制器右键朝向后，结构整体随朝向旋转匹配
//   字符语义：
//     · 空格 = 空气；'C' = 控制器位（默认符号）
// ============================================================

MMCREvents.server(event => {
	const api = event.getAPI()
	const _built = []

	// ========================================================
	// 真空冷冻机：3×3×3 封闭盒，内部中央 1 格空腔
	// 接口：物品入×1 + 物品出×1 + 流体入×1 + 能量入×1~4（四周墙任意格）
	// ========================================================
	event.createStructure('unboundmm:vacuum_freezer')
		.pattern(['XXX', 'XXX', 'XXX'])
		.pattern(['XXX', 'X X', 'XXX'])
		.pattern(['XXX', 'XCX', 'XXX'])
		.set('X', api.anyOf(
			api.block('kubejs:freezer_casing'),
			api.anyOfItemInput(),
			api.anyOfItemOutput(),
			api.anyOfFluidInput(),
			api.anyOfEnergyInput()
		))
		.controller('C')
		.portRequirements(api.portRequirements({
			item_input_bus: 1,
			item_output_bus: 1,
			fluid_input_hatch: 1,
			energy_input_hatch: [1, 4]
		}))
		.build()

	// ========================================================
	// 高温加工反应炉 —— 已迁移 MBD2（new_horizoncore:HtrMachine，
	// 结构 pattern 在 Java 侧；2026-12-11 旧 MMCR HTR 退役删除）
	// ========================================================
		;['unboundmm:vacuum_freezer'].forEach(id => _built.push(id))
	console.info('[MMCR结构] 本文件注册完成: ' + _built.join(', '))
})
