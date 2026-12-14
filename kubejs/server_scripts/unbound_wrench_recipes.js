// ─────────────────────────────────────────────────────────────────────
//  UNBOUND-新视野：工具页 —— 四质感机械扳手合成配方（2026-12-12）
//
//  摆位（用户截图定稿，5 块对应材料的板，阶梯形）：
//      [空][板][板]
//      [空][板][板]
//      [板][空][空]
//  即原截图里「染料」与「红石粉」两格也一并改成同种板。
//
//  材料对应：
//    铜机械扳手          → 铜板   #c:plates/copper（含 IE 铜板）     [工作台]
//    钢机械扳手          → 钢板   #c:plates/steel （含 IE 钢板）     [工作台]
//    现代化复合材料合金扳手 → 复合合金板 kubejs:composite_alloy_plate  [装配机]
//    钛扳手              → 钛板   kubejs:titanium_plate              [装配机]
//
//  2026-12-13 用户定稿：复合/钛扳手改走装配机（基础+高级双注册，5 板），
//    铜/钢扳手保留工作台 5 板阶梯摆位。
//
//  物品本体由 COREMOD（new_horizoncore）注册，创造页 new_horizoncore:tools。
// ─────────────────────────────────────────────────────────────────────
ServerEvents.recipes(event => {
	const PATTERN = [
		' PP',
		' PP',
		'P  '
	]

	// 铜机械扳手
	event.shaped('new_horizoncore:copper_wrench', PATTERN, {
		P: '#c:plates/copper'
	}).id('new_horizoncore:wrench/copper')

	// 钢机械扳手
	event.shaped('new_horizoncore:steel_wrench', PATTERN, {
		P: '#c:plates/steel'
	}).id('new_horizoncore:wrench/steel')

	// ── 复合/钛扳手：装配机（基础 + 高级双注册，走 UB_ASSEMBLY 桥）──
	//    输入 = 对应板 ×5（原工作台 5 板阶梯摆的等价数量）；无焊锡。
	//    高级机由桥自动：时长 ×0.9、功率 320 FE/t（复材/钛命中高精度标记 ×1.1）。
	const ASSEMBLY_WRENCH = [
		{ plate: 'kubejs:composite_alloy_plate', out: 'new_horizoncore:composite_alloy_wrench' },
		{ plate: 'kubejs:titanium_plate',        out: 'new_horizoncore:titanium_wrench' }
	]
	ASSEMBLY_WRENCH.forEach(w => {
		// 先移除原工作台配方（同一次 reload：用 output 精确删，不误伤同输出其它路线）
		event.remove({ output: w.out, type: 'minecraft:crafting_shaped' })
		global.UB_ASSEMBLY(event, {
			type: 'unbound:assembling',
			duration: 160,
			priority: 0,
			inputs: {
				item: [
					{ content: { item: w.plate, count: 5 } }
				],
				forge_energy: [{ content: 32, perTick: true }]
			},
			outputs: {
				item: [{ content: { item: w.out, count: 1 } }]
			}
		}, 'unbound:assembling/' + String(w.out).replace(/[^a-z0-9_]/gi, '_'))
	})

	console.info('[工具页] 铜/钢扳手=工作台5板阶梯；复合/钛扳手=装配机（基础+高级，各5板）')
})
