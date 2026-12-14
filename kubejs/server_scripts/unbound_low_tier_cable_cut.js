// ============================================================================
// Unbound | 低档线缆退役（2026-12-06 用户定稿）
//
// 【背景】电网分级后，剔除两根最低档线缆：
//   - EIO 能量导管 enderio:energy_conduit        8,000 FE/t
//   - MEK 基础通用线缆 mekanism:basic_universal_cable  3,200 FE/t
// ULV 阶段输电改用 EVO 劣质能量导管（10,000），低档两根删配方。
//
// 【依赖链处理（已反编译/读配方核实，非猜）】
//   1) MEK advanced 线缆原配方用 basic_universal_cable 当材料（PPP=基础线缆），
//      直接删基础会让 advanced/elite/ultimate 全断供。
//      → 本脚本删除原 advanced 配方，用「充能能量导管」替代基础线缆重制；
//        elite/ultimate 用的是 advanced/elite，不受影响。
//   2) EIO enhanced(48k) 有独立合成配方(能量合金)，不依赖基础 energy_conduit；
//      EVO 升级链(crude→gold_crude→construction→energetic_silver→crystalline)
//      完全自给，不碰 EIO 基础。
//      → 删 EIO 基础能量导管配方 + 依赖它的 enhanced_energy_conduit_upgrade
//        升级配方；enhanced 仍可走独立直接合成，LV 档不断供。
//
// 【生效】server 脚本，/reload 即可。
// ============================================================================
ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// 1) 删两根最低档线缆的配方
	// --------------------------------------------------------
	// EIO 基础能量导管（8,000）——EIO 导管产出 item 都是 enderio:conduit 带组件，
	//   必须按 recipe id 精确删，不能用 output。
	event.remove({ id: 'enderio:energy_conduit' })
	// 依赖基础导管的升级配方：enhanced upgrade 用 enderio:energy 组件当材料，
	//   基础删掉后此配方变死配方，一并删除（enhanced 仍可独立直接合成）。
	event.remove({ id: 'enderio:enhanced_energy_conduit_upgrade' })
	// MEK 基础通用线缆（3,200）——普通合成配方，按 output 删干净。
	event.remove({ output: 'mekanism:basic_universal_cable' })

	// --------------------------------------------------------
	// 2) 重制 MEK advanced 通用线缆（51,200）：
	//    2026-12-06 用户指令：改名「基础通用线缆」，工作台配方 = 2橡胶片 + 4高压线圈
	//    （IE 高压线圈 = immersiveengineering:wirecoil_steel，advanced_parts.js 实证）
	//    摆法对称：上下两行 线圈-橡胶-线圈，产 8 根
	//    液态橡胶另走装配机（见 unbound_rubber.js）
	// --------------------------------------------------------
	// 真实配方 id = mekanism:transmitter/universal_cable/advanced
	event.remove({ id: 'mekanism:transmitter/universal_cable/advanced' })
	// 再用同样产物的 output 兜底删一次，防止 id 变体漏网
	event.remove({ output: 'mekanism:advanced_universal_cable' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		pattern: ['CRC', 'CRC'],
		key: {
			C: { item: 'immersiveengineering:wirecoil_steel' },
			R: { item: 'kubejs:rubber_sheet' }
		},
		result: { count: 8, id: 'mekanism:advanced_universal_cable' }
	})

	console.info('[Unbound/低档线缆退役] 已删 EIO 能量导管(8k)+enhanced升级、MEK 基础通用线缆(3.2k)；' +
		'MEK advanced（现名「基础通用线缆」）改用 2橡胶片+4高压线圈 合成，elite/ultimate 链保持')
})

// 退役件隐藏出 JEI（删配方后物品本体仍会列出，避免玩家误以为还能做）
ServerEvents.tags('item', event => {
	event.add('c:hidden_from_recipe_viewers', 'mekanism:basic_universal_cable')
	// EIO 基础能量导管是 enderio:conduit 的组件变体，无法用 item id 单独隐藏组件，
	//   且不隐藏整个 conduit（会影响所有档），故此处只隐藏 MEK 基础线缆本体。
})
