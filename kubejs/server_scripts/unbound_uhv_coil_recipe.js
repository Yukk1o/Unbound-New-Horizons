// ============================================================
// 超高压线圈 · 配方 + 删除 IE 中压线圈配方（server，/reload 热更新）
//   2026-12-06 用户拍板：
//     ① 删除 IE「中压线圈」immersiveengineering:wirecoil_electrum 的制作配方
//        （原为工作台 4 线 + 1 木棍 → 4 个，见 jar 内
//          data/immersiveengineering/recipe/crafting/wirecoil_electrum.json）
//     ② 超高压线圈 kubejs:uhv_coil 走【基础装配机 unbound:assembling】：
//        琥珀金线×4 + 铝线×2 + 钛棒×1 → 1 个（120t / 32FE·t）
//        2026-12-13 用户定稿：琥珀金锭 → 琥珀金线（wire_electrum）
//
//   ⚠ 超高压线圈是 startup 注册的新物品（kubejs:uhv_coil），
//     必须【完整重启】后才存在；在此之前本条 event.custom 会报 unknown item，
//     重启后 /reload 一次即生效。
//   ⚠ IE 配方 ID 按 jar 内路径反推：data/<ns>/recipe/crafting/x.json → <ns>:crafting/x
//     所以中压线圈是 immersiveengineering:crafting/wirecoil_electrum，不是 wirecoil_electrum。
//   ⚠ 副作用提醒：wirecoil_electrum 被删除后，依赖它的两条 IE 配方会断链
//     （immersiveengineering:crafting/coil_mv 琥珀金线圈方块、
//       immersiveengineering:crafting/toolupgrade_powerpack_tesla）。
//     如需保留请另行指定替代来源。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null || Platform.mods['immersiveengineering'] == null) return

	// ---------------- ① 删 IE 中压线圈配方 ----------------
	event.remove({ id: 'immersiveengineering:crafting/wirecoil_electrum' })
	event.remove({ output: 'immersiveengineering:wirecoil_electrum' })
	console.info('[超高压线圈] 已删除 IE 中压线圈（wirecoil_electrum）制作配方')

	// ---------------- ② 超高压线圈 · 基础装配机 ----------------
	event.remove({ output: 'kubejs:uhv_coil' })
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 120,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: 'immersiveengineering:wire_electrum', count: 4 } },
				{ content: { item: 'immersiveengineering:wire_aluminum', count: 2 } },
				{ content: { item: 'kubejs:titanium_rod', count: 1 } }
			],
			forge_energy: [{ content: 32, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'kubejs:uhv_coil', count: 1 } }]
		}
	}, 'unbound:assembling/uhv_coil')
	console.info('[超高压线圈] 基础装配机：琥珀金线×4 + 铝线×2 + 钛棒×1 → 1 个（120t / 32FE·t）')
})
