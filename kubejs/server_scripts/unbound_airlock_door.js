// ============================================================
// UNBOUND 气闸门 · 配方调整（2026-12-05 用户指定）
//
//   原配方位置：unbound jar 内嵌资源包 unbound_pack.jar →
//       data/unbound/recipe/airlock_door.json
//       （此前在主 jar 的 data/ 里找不到，就是因为数据在 jarjar 内嵌包里）
//
//   原配方：
//       P P        P = unbound:hull_plate      （航天板 / 船体板）
//       W W        W = unbound:station_window  （空间站舷窗）
//       P C        C = unbound:circuit_board   （电路板）
//
//   → 电路板 C 换成 kubejs:basic_electric_motor（基础电动马达）
//   其余 5 格（航天板 ×3 / 空间站舷窗 ×2）原样不动。
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ id: 'unbound:airlock_door' })

	event.shaped('unbound:airlock_door', [
		'PP',
		'WW',
		'PC'
	], {
		P: 'unbound:hull_plate',                 // 航天板 ×3
		W: 'unbound:station_window',             // 空间站舷窗 ×2
		C: 'kubejs:basic_electric_motor'         // 基础电动马达（原：电路板）
	}).id('kubejs:unbound/airlock_door')
})
