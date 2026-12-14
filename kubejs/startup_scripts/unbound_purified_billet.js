// ============================================================
// 纯净矿坯体 + 立方体模具（2026-11-25 用户定稿）
//
//   9 个干净矿粉 + 立方体模具 → IE 金属冲压机 → 纯净矿坯体 ×1（4800 FE）
//   纯净矿坯体 + 电弧炉 → 10 锭（比 9 粉直接烧 9 锭多 1 锭，电弧炉专属）
//   ⚠ 工作台合成已删（用户定稿 2026-11-25 二次修订）：坯体只能冲压机压出来
//
// 15 种金属各一个：铁/金/铜/铅/铀（MEK 物品）+ 镍/银/铝/钴/钨/钒/钇/碲 + 钛/铌
// ⚠ 2026-12-11：锰退出坯体体系，改走 S3 锰线（起点=锰粉，终点=锰锭）
// 贴图：tmp_dust/gen_purified_billet.py（粗糙立方形 · 黑色描边 · 金属色重染）
//       tmp_dust/gen_cube_mold.py（模具：钢板 + 立方体浮雕 + 纯黑外框）
// ⚠ startup 物品，新增需完整重启客户端/服务端
// ⚠ 本版 KubeJS 的 ItemBuilder 没有 .tooltip()（只有 displayName / texture /
//   maxStackSize / showInTooltip），调用会让整段注册失败 —— 不要加。
// ============================================================
StartupEvents.registry('item', event => {
	const METALS = ['iron', 'gold', 'copper', 'lead', 'uranium',
		'nickel', 'silver', 'aluminum', 'cobalt',
		'tungsten', 'vanadium', 'yttrium', 'tellurium',
		'titanium',
		'osmium']

	METALS.forEach(m => {
		event.create(`purified_billet_${m}`)
			.texture(`kubejs:item/purified_billet_${m}`)
			.maxStackSize(64)
	})

	// 立方体模具：冲压机压坯体专用（IE 原生模具只有板/棒/齿轮/线缆/弹壳/压缩包）
	// 与螺栓模具同属「模具」家族，最大堆叠 1（工具类）
	event.create('cube_mold')
		.texture('kubejs:item/cube_mold')
		.maxStackSize(1)

	console.info('[纯净矿坯体] 注册 ' + METALS.length + ' 种坯体 + 立方体模具')
})
