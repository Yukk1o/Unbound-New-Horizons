// ============================================================
// 电浆果种子 spark_fruit_seed（2026-12-12 用户定稿：电浆果杂交链）
//   原初培养样本 = 月露果种子 kubejs:moondew_seed
//   → 园艺机杂交 20% 得本物品
//   → 园艺机培育 本物品 → 电浆果 ltxi:spark_fruit
// 贴图：assets/kubejs/textures/item/spark_fruit_seed.png（黄绿电浆色系、带描边）
// ============================================================
StartupEvents.registry('item', event => {
	event.create('spark_fruit_seed')
		.texture('kubejs:item/spark_fruit_seed')
		.maxStackSize(64)
})
