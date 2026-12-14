// ============================================================
// 高密度焦煤 / 高密度焦煤粉（2026-12-10 20:21 用户委托）
//
//   来源：焦化机 焦煤×1 + 煤焦油 500mB（粘结剂）→ 高密度焦煤×1
//         —— 现实原型：密实化煤/型焦，用焦油沥青作粘结剂提高真密度
//   燃烧：与焦煤通用（同一个 furnace_fuels 数据映射），燃烧值 = 焦煤 × 1.5
//   粉碎：高密度焦煤 →(MEK 粉碎机)→ 高密度焦煤粉 ×2
//   用途：石墨电极的骨料（原先是普通焦炭粉）
//
//   ⚠ 2026-12-10 20:36 修：KubeJS 7 **已移除** ItemBuilder.group()，
//     用了会让整份 startup 报错（"Item builder .group() is no longer supported,
//     use StartupEvents.modifyCreativeTab!"），这是本次进不去游戏的直接原因。
//     正确写法 = 物品正常注册 + 下面单独一段 modifyCreativeTab 挂创造页。
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
// ============================================================
StartupEvents.registry('item', event => {
	// 高密度焦煤：致密、带金属光泽的黑色块体
	event.create('dense_coking_coal')
		.texture('kubejs:item/dense_coking_coal')
		.maxStackSize(64)

	// 高密度焦煤粉：石墨电极的骨料（替代原来的 immersiveengineering:dust_coke）
	event.create('dust_dense_coking_coal')
		.texture('kubejs:item/dust_dense_coking_coal')
		.maxStackSize(64)
})

// 挂到「UNBOUND-新视野：材料」页（new_horizoncore 注册的创造页，id 已核）
StartupEvents.modifyCreativeTab('new_horizoncore:materials', event => {
	event.add(Item.of('kubejs:dense_coking_coal'))
	event.add(Item.of('kubejs:dust_dense_coking_coal'))
})

console.info('[高密度焦煤] 已注册 dense_coking_coal / dust_dense_coking_coal（材料页）')

// 结构构建器的创造页由 Java 侧 BuildCreativeModeTabContentsEvent 处理
// （KubeJS startup 早于物品注册，拿不到 new_horizoncore 的物品）

// 结构构建器的创造页由 Java 侧 BuildCreativeModeTabContentsEvent 处理
// （KubeJS startup 早于物品注册，拿不到 new_horizoncore 的物品）
