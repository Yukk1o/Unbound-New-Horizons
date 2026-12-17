// ============================================================================
// Unbound | 剪线钳 —— 4 把自制剪线钳全面替代 IE 剪线钳（2026-12-13 用户定稿）
//
// 【最终需求】
//   1) 删除 IE 剪线钳本体配方：不再能合成 immersiveengineering:wirecutter。
//   2) 把 IE 剪线钳从 immersiveengineering:tools/wirecutters 标签移出。
//   3) 所有原本「用剪线钳合成其它物品」的配方（铜线/钢线/剥线/维护包/模具蓝图/
//      金线/螺栓模具/环模具/条模具/旗帜图案等），其 ingredient 由精确的
//      immersiveengineering:wirecutter 全局替换为 tools/wirecutters 标签；
//      标签里现在只剩 4 把自制剪线钳 → 这些配方全部由自制剪线钳承担。
//   4) 合成时扣 1 点耐久但不消耗工具本体（扣耐久由 Java 侧 WireCutterItem 实现）。
//
// 【效果】IE 剪线钳：不能造、不在标签里、不参与任何配方 → 彻底出局；
//         4 把自制剪线钳接管它原来在配方里的全部位置。
//
// 【生效】server 脚本，/kubejs reload 即可（本次仅改脚本，无需重启）。
// ============================================================================

ServerEvents.tags('item', event => {
	// 4 把成钳加入 IE 的「剪线钳工具」标签
	event.add('immersiveengineering:tools/wirecutters', [
		'new_horizoncore:copper_wire_cutter',
		'new_horizoncore:steel_wire_cutter',
		'new_horizoncore:composite_alloy_wire_cutter',
		'new_horizoncore:titanium_wire_cutter'
	])
	// 把 IE 原剪线钳移出标签：标签现在只代表 4 把自制剪线钳
	event.remove('immersiveengineering:tools/wirecutters', 'immersiveengineering:wirecutter')
	console.info('[Unbound/剪线钳] tools/wirecutters 标签：加入 4 把自制剪线钳，移出 IE 剪线钳')
})

ServerEvents.recipes(event => {
	// 删除 IE 剪线钳本体配方（output = immersiveengineering:wirecutter）
	event.remove({ output: 'immersiveengineering:wirecutter' })
	console.info('[Unbound/剪线钳] 已删除 IE 剪线钳本体配方')

	// 全局把所有配方输入里的精确 IE 剪线钳替换为工具 tag。
	// 只动 input，不动 output；标签已无 IE 剪线钳 → 只有 4 把自制剪线钳匹配。
	event.replaceInput(
		{},
		'immersiveengineering:wirecutter',
		{ tag: 'immersiveengineering:tools/wirecutters' }
	)
	console.info('[Unbound/剪线钳] 所有用剪线钳的合成配方已改由 4 把自制剪线钳承担（IE 剪线钳已移出标签）')

	// ── 2026-12-16 修复：IE 原版 8 个模具蓝图做不了（自制剪线钳放不进）──
	// 根因：IE 原版模具蓝图用的是 IE 专属结构 {"inputs":[{...},{"item":"immersiveengineering:wirecutter"}]}，
	//       上面的 replaceInput 只处理标准 ingredient 字段，覆盖不到 blueprint 的 inputs[].item，
	//       于是这 8 条仍写死 IE 原剪线钳（已被移出标签/删配方）→ 永远匹配不到。
	// 修法：显式删掉这 8 条原版蓝图，按原样用 tools/wirecutters 标签重建。
	//       工序不变：钢板×3 + 剪线钳 → 模具（category=molds，同一个工程师装配台）。
	var ieMolds = [
		'mold_bullet_casing', 'mold_gear', 'mold_packing_4', 'mold_packing_9',
		'mold_plate', 'mold_rod', 'mold_unpacking', 'mold_wire'
	]
	ieMolds.forEach(function (m) {
		var id = 'immersiveengineering:' + m
		event.remove({ type: 'immersiveengineering:blueprint', output: id })
		event.custom({
			type: 'immersiveengineering:blueprint',
			category: 'molds',
			inputs: [
				{ basePredicate: { tag: 'c:plates/steel' }, count: 3 },
				{ tag: 'immersiveengineering:tools/wirecutters' }
			],
			result: { id: id }
		}).id('kubejs:ie_mold_fix/' + m)
	})
	console.info('[Unbound/剪线钳] IE 原版 8 个模具蓝图已用 tools/wirecutters 标签重建（自制剪线钳可做原版模具）')
})

// ============================================================================
// 剪线目标方块标签（2026-12-13 修复「啥线都剪不了」）
// ────────────────────────────────────────────────────────────────────────────
// Java 侧 CutterTier 的 Tool 规则只认下面三个标签，命中才给速度 24；
// 其它方块 defaultMiningSpeed=0（基岩式挖不动）。此前这三个标签从未打给
// 任何方块，导致剪线钳对所有方块都是 0 速度 → 啥都剪不了。此处补上。
//
// 档位（用户定稿）：t1=ULV / t2=LV / t3=MV及以上；累进兼容（钛 rank3 通吃）。
//   · 基础热导线  = LV  = t2  → 钢/复合/钛能剪，铜(ULV)剪不了
//   · 高级/精英/终极热导线 = MV及以上 = t3 → 仅钛能剪（「钛能剪更高级」）
//   · AE2 全系线缆（ae2:cable_bus，19.x 所有线缆/总线共用方块）= LV = t2
//       → 必须 LV 及以上剪线钳才能破坏，铜(ULV)剪不了
//   · t1(ULV) 暂缺独立线方块，留空（铜钳目前无专属可剪目标）。
// ============================================================================
ServerEvents.tags('block', event => {
	// t2 = LV：MEK 基础热导线 + AE2 全系线缆/总线
	event.add('new_horizoncore:cutter_mineable_t2', [
		'mekanism:basic_thermodynamic_conductor',
		'ae2:cable_bus'
	])
	// t3 = MV 及以上：MEK 高级/精英/终极热导线（钛 rank3 通吃）
	event.add('new_horizoncore:cutter_mineable_t3', [
		'mekanism:advanced_thermodynamic_conductor',
		'mekanism:elite_thermodynamic_conductor',
		'mekanism:ultimate_thermodynamic_conductor'
	])
	console.info('[Unbound/剪线钳] 已给 MEK 热导线 + AE2 线缆打 cutter_mineable_t2/t3 标签（LV 及以上可剪）')
})
