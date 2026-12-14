// ============================================================
// 删除 IE 全部「蓄电池」的合成配方（2026-11-24 用户要求）
//   immersiveengineering:capacitor_lv   低压蓄电池
//   immersiveengineering:capacitor_mv   中压蓄电池
//   immersiveengineering:capacitor_hv   高压蓄电池
//   （创造蓄电池 capacitor_creative 本来就没有合成配方，无需处理）
//   只删配方：方块本体、已放置的蓄电池、容量与充放电逻辑全部保留
//   ⚠ 连带影响：以下配方仍把蓄电池当材料，删完会暂时没有材料来源
//       - 磁轨炮 railgun          ← 高压蓄电池 ×1
//       - 特斯拉线圈 tesla_coil   ← 高压蓄电池 ×1
//     如需一并处理，另开一处改动
// ============================================================
ServerEvents.recipes(event => {

	;[
		'immersiveengineering:crafting/capacitor_lv',
		'immersiveengineering:crafting/capacitor_mv',
		'immersiveengineering:crafting/capacitor_hv'
	].forEach(function (id) {
		event.remove({ id: id })
	})

	console.info('[Unbound/IE蓄电池] 已删除 低/中/高压蓄电池 三条合成配方')
})
