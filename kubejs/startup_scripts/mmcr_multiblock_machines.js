// ============================================================
// MMCR 多方块机器注册（KubeJS startup，注册新方块需重启游戏）
// 前置：mods/mmcr-neoforge-mc1.21.1-0.1.8.jar
// 文档：https://github.com/Nibelungorum/ModularMachinery-Community-Refoxed
//       example/ 目录有官方 KubeJS 示例
//
// 机器序列 v1（4 台验证机）：
//   前期 3×3×3 方盒子：电弧合金炉（无流体） / 化学反应釜（带流体）
//   后期大机器：装配厂（3宽×5高×3深 竖塔） / 流体反应发电机（5宽×4高×3深 含顶置烟囱）
//
// 超频机制（格雷式逐口叠加）：
//   加工机器：每个能量口 duration×0.5 + 耗电×2 叠加
//   发电机：每个能量输出口 duration×0.5 = 同燃料功率×2/口
// ============================================================

// ============================================================
// 自定义方块（kubejs 命名空间，重启生效）
//   流体反应内缸：发电机芯体，填在机器内部，造价对标控制器
//   废气排放道：烟囱口，无功能；发电机工作时由 tick 行为向上喷废气粒子
//   贴图：内缸/排放道/装配机械/机械臂 均为程序化绘制（assets/unboundmm/textures）
// ============================================================
StartupEvents.registry('block', event => {
	// 流体反应内缸：侧面=白框+双气缸纹理；顶/底面=白框+封闭金属壳板（程序化绘制）
	event.create('fluid_reaction_core')
		.texture(['up', 'down', 'north', 'south', 'east', 'west'], 'unboundmm:block/fluid_reaction_core')
		.texture(['up', 'down'], 'unboundmm:block/fluid_reaction_core_top')
		.texture(['particle'], 'unboundmm:block/fluid_reaction_core')
		.hardness(5)
		.resistance(8)
	// 废气排放道：六面与机身同款钛面板，仅顶面换成开孔贴图（unboundmm:exhaust_vent_top）
	event.create('exhaust_vent')
		.texture(['up', 'down', 'north', 'south', 'east', 'west'], 'ltxi:block/titanium_panel')
		.texture(['up'], 'unboundmm:block/exhaust_vent_top')
		.texture(['particle'], 'ltxi:block/titanium_panel')
		.hardness(3)
		.resistance(4)
	// 装配机械：正面+背面=机械臂贴图，其余四面=灰色外框+封闭机械壁（machinery_wall）
	event.create('assembly_machinery')
		.texture(['north', 'south'], 'unboundmm:block/mech_arm')
		.texture(['up', 'down', 'east', 'west'], 'unboundmm:block/machinery_wall')
		.texture(['particle'], 'unboundmm:block/mech_arm')
		.hardness(5)
		.resistance(8)
})

// ============================================================
// 自定义物品（kubejs 命名空间，重启生效）
//   气缸（cylinder）：流体反应内缸的组装件，配方中 ×3
//   火花塞（ignition_generator）：精确电路的替代点火件，配方中 ×1
//   机械臂（mechanical_arm）：装配机械的核心件（高阶芯片+多个小零部件）
// ============================================================
StartupEvents.registry('item', event => {
	event.create('cylinder')
		.texture('unboundmm:item/cylinder')
		.maxStackSize(64)
	event.create('ignition_generator')
		.texture('unboundmm:item/ignition_generator')
		.maxStackSize(64)
	event.create('mechanical_arm')
		.texture('unboundmm:item/mechanical_arm')
		.maxStackSize(64)
})

MMCREvents.startup(event => {
	const api = event.getAPI()

	// ---- 超频 Modifier：加工机器（速度×2，每tick耗电×2，总能耗不变）----
	event.registerModifier('unboundmm:overclock', api.modifierDefinition([
		api.modifier('duration', 'input', 0.5, 'multiply', false),
		api.modifier('energy', 'input', 2.0, 'multiply', false)
	]))
	// ---- 超频 Modifier：发电机（速度×2 = 功率×2，同量燃料）----
	// 说明：energy target 只挂 input 侧，发电机配方能量是 output，
	//       所以发电机超频只用 duration×0.5 → 同燃料双倍功率
	event.registerModifier('unboundmm:overclock_gen', api.modifierDefinition([
		api.modifier('duration', 'input', 0.5, 'multiply', false)
	]))

	// ========================================================
	// 2026-12-11：多方块·电弧合金炉已删除（功能由 MBD2 基础/高级电弧炉取代），
	//   机器注册与结构定义移除；配方池注册保留作为 MBD2 镜像数据源。
	// ========================================================

	// ========================================================
	// 后期 3：巨构·装配厂（3×3×5，LT 白色钛面板，纯机身无霓虹）
	// 性能远超小机器：并行 8 + 多线程 + 配方时长为 ltxi 装配机 60%
	// 造价（见 mmcr_multiblock_recipes.js 控制器配方）：T3电路×2+机器核心+铌
	// ========================================================
	event.createMachine('unboundmm:assembly_foundry')
		.displayNameKey('machine.unboundmm.assembly_foundry')
		.recipePool('unboundmm:assembly_foundry')
		.appearance('ltxi:titanium_panel')
		.allowModifiers()
		.allowParallelism()
		.maxParallelAmount(8)
		.allowMultithreading()
				.controllerTooltip('接口：物品输入接口×1 + 物品输出接口×1 + 能量输入接口×1~4',
			'接口可放在塔身任意位置（JEI 搜「接口」）；含流体配方可另加流体输入接口',
			'并行 8 + 多线程；每个能量输入接口 = 速度×2',
			'结构：3×10×3 竖塔，控制器嵌在底部后墙中央；内部 1×1×8 竖井填「装配机械」×8',
			'可装配全部星舰组件/模块/套件/控制台')
		.register()

	// ========================================================
	// 后期 4：高功能·流体反应发电机（5宽×4高×3深，含顶置烟囱）
	// 定位：替代小发电机群的后期主力电站（更巨型版本规划中，故克制功率）
	//   · 固体燃料：煤块/烈焰棒/硫磺（物品输入总线）
	//   · 液体燃料：岩浆/甲烷/火水/液态阳光/液态珍珠/火箭燃料（流体输入仓）
	//   · 冷却液、氦-3 留给后续更大号机组（用户定案 2026-11-22）
	// 接口：能量输出×1 + 流体输入×1 + 物品输入×1，位置任意（格雷式）
	// 一次只跑一种配方：不开启并行/多线程（用户定案 2026-11-22）
	// 排气行为：recipeTick 每 4t 扫描机身废气排放道（控制器正上方），向上喷烟
	// ========================================================
	event.createMachine('unboundmm:thermal_generator')
		.displayNameKey('machine.unboundmm.thermal_generator')
		.recipePool('unboundmm:thermal_generator')
		.appearance('ltxi:titanium_panel')
		.allowModifiers()
		.recipeBehavior(b => {
			b.recipeTick(ctx => {
				const mcx = ctx.machineContext()
				if (mcx == null || !mcx.isDue(4)) return
				const level = mcx.level()
				const pos = mcx.controllerPos()
				if (level == null || pos == null) return
				const cx = pos.getX()
				const cy = pos.getY()
				const cz = pos.getZ()
				// 排放道凸起在控制器正上方（dy=+1），扫描范围覆盖整个机身
				for (let dx = -4; dx <= 4; dx++) {
					for (let dy = -1; dy <= 1; dy++) {
						for (let dz = -4; dz <= 4; dz++) {
							const lb = level.getBlock(cx + dx, cy + dy, cz + dz)
							if (lb.toBlockStateString().startsWith('kubejs:exhaust_vent')) {
								// 单孔烟囱向上排气：烟柱 + 轻微横向扰动
								level.runCommandSilent(
									'particle minecraft:campfire_cosy_smoke ' +
									(cx + dx + 0.5) + ' ' + (cy + dy + 1.05) + ' ' + (cz + dz + 0.5) +
									' 0.08 0.45 0.08 0.004 2 force'
								)
							}
						}
					}
				}
			})
		})
				.controllerTooltip('接口：物品输入×1 + 流体输入×1 + 能量输出×1（位置任意）',
			'接口可放在机器任意位置（JEI 搜「接口」）',
			'一次只跑一种配方；每个能量输出接口 = 功率×2',
			'腰部整层 = 流体反应内缸×15；顶置烟囱固定不可移动')
		.register()
})
