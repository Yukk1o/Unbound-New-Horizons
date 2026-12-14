// ============================================================
// 泡碱（碳酸钠）· 地球矿脉 + MEK 矿处链（2026-12-05 用户委托）
//
//   起因：查过原版，unbound:natron 在地球上拿不到 ——
//     · unbound:natron_ore 的 ore 配置 target 是 block_match unbound:ceres_clay
//       → 只在谷神星（Ceres）生成，主世界一处都没有；
//     · 卤水螨（brine_mite，谷神星生物）掉泡碱砂，再搓成原版玻璃；
//     · 奥卡托盐 / 黎明号岩芯 破碎出泡碱，同样是谷神星产物。
//   所以在地球补一条蒸发岩型矿脉，并按 Mekanism 五段矿处逻辑接上处理链。
//
//   —— 物品（4 件，命名与贴图完全沿用包内统一矿处套，见 unbound_ore_items.js）——
//     kubejs:raw_natron         粗泡碱     MEK raw_osmium 结构 · 矿石直接掉落
//     kubejs:clump_natron       泡碱碎块   MEK clump_iron 结构
//     kubejs:dirty_dust_natron  污浊泡碱粉 MEK dirty_dust_iron 结构（脏褐 60% + 泡碱 40%）
//     kubejs:natron_dust        泡碱粉末   MEK dust_iron 结构 · 终产物，替代 unbound:natron
//
//   贴图由 tmp_dust/gen_natron_tex.py 生成，与 tmp_dust/gen_unified_ore_tex.py
//   同一条重染流程（MEK 原版结构底图 × 泡碱白），不是手绘。
//
//   ⚠ startup 注册：新增物品必须完全重启客户端，/reload 不生效
// ============================================================
StartupEvents.registry('item', event => {
	// 粗泡碱：带泥质基体的天然碱块
	event.create('raw_natron')
		.texture('kubejs:item/raw_natron')
		.maxStackSize(64)

	// 泡碱碎块：破碎后的碎块（MEK clump 同款）
	event.create('clump_natron')
		.texture('kubejs:item/clump_natron')
		.maxStackSize(64)

	// 污浊泡碱粉：未洗净的中间料（MEK dirty dust 同款）
	event.create('dirty_dust_natron')
		.texture('kubejs:item/dirty_dust_natron')
		.maxStackSize(64)

	// 泡碱粉末：洗净后的成品料（MEK dust 同款）
	event.create('natron_dust')
		.texture('kubejs:item/natron_dust')
		.maxStackSize(64)
})
