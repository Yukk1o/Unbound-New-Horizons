// ============================================================
// MMCR 多方块结构定义（KubeJS server，/reload 热更新）
// 对应 startup_scripts/mmcr_multiblock_machines.js 的 4 台机器
//
// ⚠ MMCR pattern 坐标语义（BlockArray.Builder 源码实证 2026-11-22）：
//   每次 pattern(...) 调用 = 一个 z 轴切片（深度方向的竖直面）
//   切片内的每一行 = 一层 y（第一行 = 最底层，最后一行 = 最顶层）
//   行内的每个字符 = x 方向一格
//   空格 = 空气（不放入结构）
//   所有切片宽高必须一致；控制器归一化为结构原点
//
// 接口自由摆放（格雷式，用户定案）：
//   边框位 H = 机身方块 或 任意接口，想放哪放哪
//   portRequirements 限制最低数量，不限制位置
//
// 超频 = 逐口叠加（格雷式）：
//   加工机器：每个能量口触发 1 次 Modifier（duration×0.5 + 耗电×2）
//   1 口 = 基础速度（配方数值已 ×2 预补偿），2 口 = 2 倍速
// ============================================================

MMCREvents.server(event => {
	const api = event.getAPI()

	// ========================================================
	// 2026-12-11：多方块·电弧合金炉已删除（功能由 MBD2 基础/高级电弧炉取代），
	//   结构定义移除；配方池注册保留（MBD2 镜像数据源）。
	// ========================================================

	// ========================================================
	// 3. 巨构·装配厂（3宽×10高×3深 = 90 格，竖立白钛塔）
	//    底 层(y0)：实心底座，控制器嵌在"后墙底排中央"（外露，最底层）
	//    塔 身(y1-y8)：外壳通配接口，内部 1×1×8 实心填"装配机械"
	//    顶 盖(y9)：整面钛面板封顶
	//    性能：并行 8 + 多线程；能量口最多 4 个 = 最高 8 倍速
	// ========================================================
	event.createStructure('unboundmm:assembly_foundry')
		// z=-1 切片（前面）
		.pattern(['TTT', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'TTT'])
		// z=0 切片（内部竖井 = 装配机械）
		.pattern(['TTT', 'HKH', 'HKH', 'HKH', 'HKH', 'HKH', 'HKH', 'HKH', 'HKH', 'TTT'])
		// z=+1 切片（后面，底座中央 = 控制器）
		.pattern(['TCT', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'HHH', 'TTT'])
		.set('T', api.block('ltxi:titanium_panel'))
		.set('K', api.anyOf(
			api.block('kubejs:assembly_machinery'),
			api.anyOfItemInput(),
			api.anyOfItemOutput(),
			api.anyOfEnergyInput(),
			api.anyOfFluidInput()
		))
		.set('H', api.anyOf(
			api.block('ltxi:titanium_panel'),
			api.anyOfItemInput(),
			api.anyOfItemOutput(),
			api.anyOfEnergyInput(),
			api.anyOfFluidInput()
		))
		.modifier('H', api.modifierUse('unboundmm:overclock', api.anyOfEnergyInput()))
		.modifier('K', api.modifierUse('unboundmm:overclock', api.anyOfEnergyInput()))
		.controller('C')
		.portRequirements(api.portRequirements({
			item_input_bus: 1,
			item_output_bus: 1,
			energy_input_hatch: [1, 4]
		}))
		.build()

	// ========================================================
	// 4. 高功能·流体反应发电机（5宽×4高×3深，含顶置烟囱）
	//    底层/顶盖层：H = 钛面板 或 任意接口（格雷式自由摆放）
	//    内缸层：K = 流体反应内缸 或 任意接口（默认摆内缸，整层 15 格）
	//    顶盖层中央 = 控制器；烟囱 = 废气排放道×1 凸起在控制器正上方（固定，向上排气）
	//    接口需求：物品输入总线×1 + 流体输入仓×1 + 能量输出仓×1
	//    一次只跑一种配方（无并行，见 startup 脚本）
	// ========================================================
	event.createStructure('unboundmm:thermal_generator')
		.pattern(['HHHHH', 'KKKKK', 'HHHHH', '     ']) // z=-1 切片：底/内缸层/顶盖
		.pattern(['HHHHH', 'KKKKK', 'HHHHH', '  V  ']) // z=0 切片：顶上中央凸起烟囱
		.pattern(['HHHHH', 'KKKKK', 'HHCHH', '     ']) // z=+1 切片：控制器在顶面外缘中央（外露）
		.set('K', api.anyOf(
			api.block('kubejs:fluid_reaction_core'),
			api.anyOfItemInput(),
			api.anyOfFluidInput(),
			api.anyOfEnergyOutput()
		))
		.set('V', api.block('kubejs:exhaust_vent'))
		.set('H', api.anyOf(
			api.block('ltxi:titanium_panel'),
			api.anyOfItemInput(),
			api.anyOfFluidInput(),
			api.anyOfEnergyOutput()
		))
		.modifier('H', api.modifierUse('unboundmm:overclock_gen', api.anyOfEnergyOutput()))
		.modifier('K', api.modifierUse('unboundmm:overclock_gen', api.anyOfEnergyOutput()))
		.controller('C')
		.portRequirements(api.portRequirements({
			item_input_bus: 1,
			fluid_input_hatch: 1,
			energy_output_hatch: 1
		}))
		.build()

	// 2026-12-13 用户指令：基础激光雕刻机整体删除，原多方块结构段（3×3×3）已移除。

	// 2026-12-11：聚爆压缩机已迁移 MBD2（new_horizoncore:implosion_compressor），
	// 结构定义见 new_horizoncore ImplosionMachine.java，旧结构段删除。
})
