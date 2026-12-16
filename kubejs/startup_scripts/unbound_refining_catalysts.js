// ============================================================
// 精馏催化剂 ×2（startup，2026-12-16 用户定稿）
//
//   背景：苯 / 甲苯共用「加氢焦油 600mB → 产物 500mB」同一反应釜输入，
//         同设备同输入 → 选方冲突（CL #4）。按用户方案给两条精馏加不同催化剂：
//       · kubejs:benzene_catalyst  轻馏分精馏催化剂（苯，80℃ 馏分）—— 淡蓝分子筛
//       · kubejs:toluene_catalyst  重馏分精馏催化剂（甲苯，110℃ 馏分）—— 琥珀分子筛
//   催化剂在反应釜里 chance:0.0（放入但不消耗），符合真实精馏工艺。
//   获取配方（单独一条）在 server_scripts/unbound_refining_catalysts.js。
//
//   ⚠ startup 物品：新增必须【完整重启】游戏，/reload 无效。
// ============================================================
StartupEvents.registry('item', event => {
	event.create('benzene_catalyst')
		.displayName('轻馏分精馏催化剂')
		.texture('kubejs:item/benzene_catalyst')
		.maxStackSize(64)

	event.create('toluene_catalyst')
		.displayName('重馏分精馏催化剂')
		.texture('kubejs:item/toluene_catalyst')
		.maxStackSize(64)
})

StartupEvents.modifyCreativeTab('new_horizoncore:materials', event => {
	event.add(Item.of('kubejs:benzene_catalyst'))
	event.add(Item.of('kubejs:toluene_catalyst'))
})

console.info('[精馏催化剂] 已注册 benzene_catalyst / toluene_catalyst（材料页）')
