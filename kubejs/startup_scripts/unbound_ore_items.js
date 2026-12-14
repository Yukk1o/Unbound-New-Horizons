// ============================================================
// 统一矿物物品（2026-11-25 用户定稿）
//
// 矿处全链统一成 MEK 物品体系：
//   粗矿 → 碎块(clump) → 污浊粉(dirty_dust) → 洗净 → 干净粉(dust) → 锭
//
// 铁/金/铜/铅/铀 直接用 MEK 原版物品（mekanism:clump_* / dirty_dust_* / dust_*）。
// MEK 没有的 9 种金属，这里补齐同名规格的自造物品：
//   镍 nickel / 银 silver / 铝 aluminum / 钴 cobalt / 锰 manganese
//   钨 tungsten / 钒 vanadium / 钇 yttrium / 碲 tellurium
// 贴图由 tmp_dust/gen_unified_ore_tex.py 从 MEK 原版 clump_iron/dirty_dust_iron
// 提取灰度结构 + 金属色重染，风格与 MEK 一致。
// ============================================================
StartupEvents.registry('item', event => {
	const EXTRA = ['nickel', 'silver', 'aluminum', 'cobalt', 'manganese', 'tungsten', 'vanadium', 'yttrium', 'tellurium',
		// 2026-11-25 追加：钛（干净粉用 unbound:titanium_dust）、铌（干净粉自造 dust_niobium）
		'titanium', 'niobium']

	EXTRA.forEach(m => {
		event.create(`clump_${m}`)
			.texture(`kubejs:item/clump_${m}`)
			.maxStackSize(64)

		event.create(`dirty_dust_${m}`)
			.texture(`kubejs:item/dirty_dust_${m}`)
			.maxStackSize(64)
	})

	// 铌没有原版干净粉（ltxi 只有锭/粒/粉碎矿石），自造一个挂 c:dusts/niobium
	event.create('dust_niobium')
		.texture('kubejs:item/dust_niobium')
		.maxStackSize(64)

	console.info('[统一矿物] 自造碎块/污浊粉 ' + (EXTRA.length * 2) + ' 件 + 铌粉（MEK 同款规格）')
})
