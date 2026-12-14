// ============================================================
// 巨构·虚空采矿机（KubeJS startup，注册新方块需重启游戏）
//   · 结构特殊：底部 3×3 基座 + 中心立柱（软管、压力泵依次向上）
//     控制器嵌在基座正面中央（与墙面齐平、不凸出），钻头窗口朝外
//   · 朝向要点：MMCR 结构以「控制器正面朝南(+z)」为基准，pattern 切片 z 越大
//     = 越靠控制器窗口侧；机身必须放在控制器后方切片，否则窗口会朝内
//   · 运行时钻头窗口播放旋转动画（4 帧）
//   · 【维度门控】beforeStart 检查所在维度/生物群系：
//     只运行当前星球对应的配方，其他星球的矿物一律无法产出
//   · 星球对应矿物（与 unbound_planet_minerals.js 分配一致）：
//       地球（主世界，非深暗之域）= 铁/铜/金/煤/红石/青金石/钻石/绿宝石 + 粗方铅矿
//       火星（unbound:mars）      = 粗钛铁矿 + 硫磺
//       金星（unbound:venus）     = 粗钛 + 粗铌
//       冥王星（unbound:pluto）   = 粗钽 + 钽粒 + 钽锭
//       深暗之域（黑洞，主世界深层生物群系）= 四钛镍铁锭 + 锇铱锭 + 虚空碎片
//       其他维度 = 无配方，机器不会启动
//   · 定位：LT 时期（造价高昂，见 server_scripts/unbound_void_miner.js 控制器配方）
//
//   渲染机制沿用辊压机的结论（0.1.8 字节码实证）：
//     appearance 控制机身六面基色来源 → 用 kubejs:void_miner_casing
//     controllerBaseTexture 给 overrideTexture（避免 KubeJS 模型 NPE 回退浅色）
//     controllerFrontTexture 仅正面叠层；controllerActiveOverlayTexture 是工作动画
// ============================================================

// —— 虚空采矿机配方 ID → 允许运行的维度（+ 可选生物群系限制）——
// beforeStart 里不匹配就 cancel()，机器会把该配方当作无法启动处理
const VM_RULES = {
	'unboundmm:void_miner_earth':     { dim: 'minecraft:overworld', excludeBiome: 'minecraft:deep_dark' },
	'unboundmm:void_miner_blackhole': { dim: 'minecraft:overworld', biome: 'minecraft:deep_dark' },
	'unboundmm:void_miner_mars':      { dim: 'unbound:mars' },
	'unboundmm:void_miner_venus':     { dim: 'unbound:venus' },
	'unboundmm:void_miner_pluto':     { dim: 'unbound:pluto' }
}

StartupEvents.registry('block', event => {
	// 虚空机身外壳（基座 8 块 + 立柱底座）
	event.create('void_miner_casing')
		.texture(['up', 'down', 'north', 'south', 'east', 'west'], 'unboundmm:block/void_miner_casing')
		.hardness(5)
		.resistance(8)
	// 传输软管：侧面竖向波纹管 + 上下法兰
	event.create('transfer_hose')
		.texture(['north', 'south', 'east', 'west'], 'unboundmm:block/transfer_hose')
		.texture(['up', 'down'], 'unboundmm:block/transfer_hose_top')
		.hardness(4)
		.resistance(6)
	// 压力泵：侧面泵壳圆盘 + 顶底泵盖
	event.create('pressure_pump')
		.texture(['north', 'south', 'east', 'west'], 'unboundmm:block/pressure_pump')
		.texture(['up', 'down'], 'unboundmm:block/pressure_pump_top')
		.hardness(5)
		.resistance(8)
})

MMCREvents.startup(event => {
	event.createMachine('unboundmm:void_miner')
		.displayNameKey('machine.unboundmm.void_miner')
		.recipePool('unboundmm:void_miner')
		.appearance('kubejs:void_miner_casing')
		.controllerBaseTexture('unboundmm:block/void_miner_casing')
		.controllerFrontTexture('unboundmm:block/void_miner_front')
		.controllerActiveOverlayTexture('unboundmm:block/void_miner_active')
		.allowModifiers()
		// ===== 维度门控：配方启动前检查所在维度 / 生物群系 =====
		.recipeBehavior(b => b.beforeStart(ctx => {
			const rule = VM_RULES[String(ctx.recipeId())]
			if (!rule) { ctx.cancel(); return }
			const mc = ctx.machineContext()
			const dim = String(mc.level().dimension().location())
			if (dim !== rule.dim) { ctx.cancel(); return }
			const bk = mc.level().getBiome(mc.controllerPos()).unwrapKey()
			const biome = bk.isPresent() ? String(bk.get().location()) : ''
			if (rule.biome && biome !== rule.biome) { ctx.cancel(); return }
			if (rule.excludeBiome && biome === rule.excludeBiome) { ctx.cancel(); return }
		}))
		.controllerTooltip(
			'接口：物品输入×1 + 物品输出×1 + 能量输入×1~2（位置任意）',
			'按所在星球维度自动开采对应矿物（每种随机概率产出）：',
			'  地球·主世界 = 铁/铜/金/煤/红石/青金石/钻石/绿宝石 + 粗方铅矿',
			'  火星 = 粗钛铁矿 + 硫磺',
			'  金星 = 粗钛 + 粗铌',
			'  冥王星 = 粗钽 + 钽粒 + 钽锭',
			'  深暗之域(黑洞) = 四钛镍铁锭 + 锇铱锭 + 虚空碎片',
			'  其他维度 = 无对应矿物，机器不会启动',
			'产速约 50 个/分钟；2 个能量输入接口 = 逐口超频 → 约 100 个/分钟',
			'结构：底部 3×3 基座 + 中心立柱（软管、压力泵依次向上）',
			'控制器嵌在基座正面中央（与墙面齐平），钻头窗口朝外',
			'注意：物品输入接口是结构要求，采集本身不消耗材料')
		.register()
})
