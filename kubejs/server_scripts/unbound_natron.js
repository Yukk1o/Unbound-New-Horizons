// ============================================================
// 泡碱 · 矿处链与替代配方（2026-12-05 用户委托）
//
//   链（严格按 Mekanism 五段矿处，命名/配方形状与包内 unbound_ore_chain.js 一致）：
//
//     泡碱矿石 unbound:natron_ore
//        ├─ 挖掘掉落 → 粗泡碱 kubejs:raw_natron ×1~2（时运加成，丝触掉方块）
//        └─ 提纯仓（+氧气 100mB）→ 泡碱碎块 ×3          ← MEK 主产线
//     粗泡碱 ──MEK 破碎机──→ 污浊泡碱粉 ×2               ← MEK 原矿快线
//     泡碱碎块 ──MEK 破碎机──→ 污浊泡碱粉 ×1
//     污浊泡碱粉 ──MEK 富集室──→ 泡碱粉末 ×1             ← 洗净
//
//   产出比与原版 MEK 完全一致：1 粗矿 = 2 粉，1 矿石(提纯) = 3 粉。
//
//   替代：所有吃 unbound:natron 的地方改用 kubejs:natron_dust
//     · 光学玻璃的熔融泡碱（unbound_optical_glass.js）
//     · 锇铱 / 四镍纹石 的熔剂配方（本文件重写，原配方删除）
//     · c:dusts/natron 标签改为只指向泡碱粉末
//
//   删除：所有产出 unbound:natron 的原配方（奥卡托盐 / 黎明号岩芯 的破碎）
//     另加一条兼容：手里的旧泡碱可进破碎机换 2 份粉末，旧存档不至于变垃圾
//
//   ⚠ 矿石掉落表在 kubejs/data/unbound/loot_table/blocks/natron_ore.json 覆盖
//     （原表掉 unbound:natron，覆盖后掉 kubejs:raw_natron）
// ============================================================
ServerEvents.recipes(event => {
	// ---------- 1. 删除：原版泡碱的所有产出 ----------
	// 覆盖 unbound:crushing / create:crushing / create:milling 全部路径
	event.remove({ output: 'unbound:natron' })

	// ---------- 2. 矿处链（MEK 五段） ----------
	// 2a 提纯：矿石 + 氧气 → 泡碱碎块 ×3（MEK 主产线）
	event.custom({
		type: 'mekanism:purifying',
		item_input: { count: 1, item: 'unbound:natron_ore' },
		chemical_input: { amount: 100, chemical: 'mekanism:oxygen' },
		output: { count: 3, id: 'kubejs:clump_natron' },
		per_tick_usage: false
	}).id('kubejs:natron/purify_ore')

	// 2b 破碎：泡碱碎块 → 污浊泡碱粉 ×1
	event.custom({
		type: 'mekanism:crushing',
		input: { count: 1, item: 'kubejs:clump_natron' },
		output: { count: 1, id: 'kubejs:dirty_dust_natron' }
	}).id('kubejs:natron/crush_clump')

	// 2c 破碎：粗泡碱 → 污浊泡碱粉 ×2（MEK 原矿快线，省掉氧气）
	event.custom({
		type: 'mekanism:crushing',
		input: { count: 1, item: 'kubejs:raw_natron' },
		output: { count: 2, id: 'kubejs:dirty_dust_natron' }
	}).id('kubejs:natron/crush_raw')

	// 2d 富集（洗净）：污浊粉 → 泡碱粉末 ×1
	event.custom({
		type: 'mekanism:enriching',
		input: { count: 1, item: 'kubejs:dirty_dust_natron' },
		output: { count: 1, id: 'kubejs:natron_dust' }
	}).id('kubejs:natron/enrich_dirty')

	// 2e 兼容：旧存档里的 unbound:natron 扔进破碎机换 2 份粉末
	event.custom({
		type: 'mekanism:crushing',
		input: { count: 1, item: 'unbound:natron' },
		output: { count: 2, id: 'kubejs:natron_dust' }
	}).id('kubejs:natron/crush_legacy')

	// ---------- 3. 熔剂类配方改用粉末 ----------
	// 锇铱锭：2 粗锇铱 + 1 泡碱粉末 → 3 锭（原配方用 unbound:natron）
	event.remove({ id: 'unbound:osmiridium_ingot_from_flux' })
	event.shapeless(Item.of('unbound:osmiridium_ingot', 3), [
		'unbound:raw_osmiridium', 'unbound:raw_osmiridium', 'kubejs:natron_dust'
	]).id('kubejs:natron/osmiridium_flux')

	// 四镍纹石锭：2 粗四镍纹石 + 1 泡碱粉末 → 3 锭
	event.remove({ id: 'unbound:tetrataenite_ingot_from_flux' })
	event.shapeless(Item.of('unbound:tetrataenite_ingot', 3), [
		'unbound:raw_tetrataenite', 'unbound:raw_tetrataenite', 'kubejs:natron_dust'
	]).id('kubejs:natron/tetrataenite_flux')

	console.info('[泡碱] 地球矿脉 + MEK 五段矿处：矿石→(提纯+氧气)碎块×3 / 粗矿→污浊粉×2 →(破碎)→污浊粉 →(富集)→粉末；原版泡碱产出已删')
})

// ---------- 4. 标签：c:dusts/natron 只认泡碱粉末 ----------
ServerEvents.tags('item', event => {
	event.remove('c:dusts/natron', 'unbound:natron')
	event.add('c:dusts/natron', 'kubejs:natron_dust')
})
