// ============================================================
// 钛系材料件（KubeJS startup，2026-12-06 用户拍板）
//
//   · kubejs:titanium_rod「钛棒」
//       - 来源：IE 冲压机 1 钛锭 + 杆模具 → 2 根（见 unbound_plate_roller.js）
//   · kubejs:titanium_ring「钛环」
//       - 来源：IE 冲压机 1 钛锭 + 环模具 kubejs:ring_mold → 2 个（同上）
//   · kubejs:uhv_coil「超高压线圈」（琥珀金材质）
//       - 来源：基础装配机 unbound:assembling
//         琥珀金锭×4 + 铝线×2 + 钛棒×1 → 1 个（见 unbound_uhv_coil_recipe.js）
//   · kubejs:titanium_ball「钛滚珠」
//       - 用户拍板：配方后补，本次只注册物品
//
//   ⚠ startup 脚本：新增物品必须【完整重启】游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，不要调
// ============================================================

StartupEvents.registry('item', event => {
	// 钛棒 / 钛环：与钛板同族的银灰冷调，贴图由 unify_titanium 统一过色板
	event.create('titanium_rod')
		.texture('kubejs:item/titanium_rod')
		.maxStackSize(64)

	event.create('titanium_ring')
		.texture('kubejs:item/titanium_ring')
		.maxStackSize(64)

	// 超高压线圈：琥珀金绕组 + 钛骨架
	event.create('uhv_coil')
		.texture('kubejs:item/uhv_coil')
		.maxStackSize(64)

	// 钛滚珠：配方待定
	event.create('titanium_ball')
		.texture('kubejs:item/titanium_ball')
		.maxStackSize(64)
})
