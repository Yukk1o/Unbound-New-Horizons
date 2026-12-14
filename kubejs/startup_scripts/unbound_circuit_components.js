// ============================================================
// 强化电路（T2）元件注册（2026-11-23 用户定稿）
//   金线          gold_wire      金板 + 剪线钳 → ×1
//   银螺栓        silver_bolt    辊压机 + 螺栓模具：银锭×1 → ×4（模具不消耗）
//   钢螺栓        steel_bolt     辊压机 + 螺栓模具：钢锭×1 → ×4（模具不消耗，2026-11-24）
//   螺栓模具      bolt_mold      钢板×2 + 剪线钳（装配台·模具蓝图，2026-11-25）
//   砷化镓粉      gallium_arsenide_dust  洗净后的成品（污浊粉→灌装机/富集室/炼药锅）
//   污浊砷化镓粉  dirty_gallium_arsenide_dust  IE 碎石机碾粗铝土矿 15% 副产（2026-11-25）
//   二极管        diode          工程师装配台·元件蓝图（2026-11-25 改；原工作台配方已删）
//   阴电芯        cathode_cell   冲压机 + 线缆模具：镍锭×1 → ×2（2026-11-24）
//   阳电芯        anode_cell     冲压机 + 线缆模具：铜锭×1 → ×2（2026-11-24）
//   酚醛树脂电路板 phenolic_circuit_board
//                                · 工作台：树脂基板+铜板+铜线×2+琥珀金线×2 → ×1
//                                · 化学反应器：同料 → ×3（化学实验室，T2.5 后的量产线）
// 贴图：kubejs/assets/kubejs/textures/item/*.png（16×16，程序生成）
// 名称：kubejs/assets/kubejs/lang/{zh_cn,en_us}.json（item.kubejs.*）
// 配方：server_scripts/unbound_circuit_components.js
//
// ⚠ 本文件属 startup_scripts：新增/修改物品必须重启游戏才生效，/reload 无效。
// ⚠ 不写 .tooltip()：本版 KubeJS 的 ItemBuilder 无此方法（只有 displayName /
//   texture / maxStackSize / showInTooltip），调它会整段注册失败。
// ============================================================
StartupEvents.registry('item', event => {
	event.create('gold_wire')
		.texture('kubejs:item/gold_wire')
		.maxStackSize(64)

	event.create('silver_bolt')
		.texture('kubejs:item/silver_bolt')
		.maxStackSize(64)

	// 钢螺栓（2026-11-24）：与银螺栓同模具同工序，只把原料换成钢锭
	event.create('steel_bolt')
		.texture('kubejs:item/steel_bolt')
		.maxStackSize(64)

	event.create('bolt_mold')
		.texture('kubejs:item/bolt_mold')
		.maxStackSize(1)

	event.create('gallium_arsenide_dust')
		.texture('kubejs:item/gallium_arsenide_dust')
		.maxStackSize(64)

	// 污浊的砷化镓粉（2026-11-25）：粉碎机副产物，必须洗净才能用
	//   IE 碎石机（T2）碾粗铝土矿 15% 产出 → 灌装机/富集室/炼药锅 洗成干净粉
	event.create('dirty_gallium_arsenide_dust')
		.texture('kubejs:item/dirty_gallium_arsenide_dust')
		.maxStackSize(64)

	event.create('diode')
		.texture('kubejs:item/diode')
		.maxStackSize(64)

	// 阴电芯 / 阳电芯（2026-11-24）：真空管的阴极与阳极
	//   唯一来源 = IE 金属冲压机 + 线缆模具（mold_wire），1 锭 → 2 根，2400 FE
	//   阴：镍锭（真实真空管阴极材料）  阳：铜锭
	event.create('cathode_cell')
		.texture('kubejs:item/cathode_cell')
		.maxStackSize(64)

	event.create('anode_cell')
		.texture('kubejs:item/anode_cell')
		.maxStackSize(64)

	// 真空管逻辑板（kubejs:tube_logic_board）—— 2026-11-24 22:20 已删除
	//   用户发现 IE 原版就有同类物品 `immersiveengineering:component_electronic_adv`
	//   （高级电子元件 = 塑料板 + 真空管×2 + 铝线），本包没必要重复造物品。
	//   → 改为直接把原版那件改名「基础逻辑电路」并重写配方（见 server 端 4c 段）
	//   ⚠ 这行是历史说明，不再注册物品

	event.create('phenolic_circuit_board')
		.texture('kubejs:item/phenolic_circuit_board')
		.maxStackSize(64)

	// 现代化电路基板（2026-11-28）：酚醛树脂电路板 + 铜线×2 + 电阻×2
	//   配方：工程师装配台（元件蓝图）×1 + LT 装配机 ×2 + 大装配厂 ×4
	//   见 server_scripts/unbound_circuit_components.js
	event.create('modern_circuit_substrate')
		.texture('kubejs:item/modern_circuit_substrate')
		.maxStackSize(64)

	// ===== 方案A · FR-4 环氧玻璃纤维链（2026-11-28 用户定稿，配方待复杂化设计）=====
	// 玻璃纤维布（fiberglass_cloth）：E-玻璃纤维织物，FR-4 增强相
	//   ⚠ 配方未定稿——等用户确认多机器复杂流程后再写
	event.create('fiberglass_cloth')
		.texture('kubejs:item/fiberglass_cloth')
		.maxStackSize(64)

	// 环氧玻璃纤维电路基板（epoxy_fiberglass_substrate）：FR-4 环氧玻纤覆板
	//   定位：T3(elite) 起电路的新基底（替代 ltxi:circuit_board 基底）
	//   ⚠ 配方未定稿——等用户确认多机器复杂流程后再写
	event.create('epoxy_fiberglass_substrate')
		.texture('kubejs:item/epoxy_fiberglass_substrate')
		.maxStackSize(64)

	// 环氧树脂电路板（epoxy_resin_circuit_board）：FR-4 基板 + 铜质电路走线
	//   2026-11-28 用户定稿命名体系：
	//   · 电路基板 = 光板（无电路、配方里无电路部件）
	//   · 电路板   = 基板 + 电路走线（有电路的板）
	//   ⚠ 配方未定稿——等用户确认多机器复杂流程后再写
	event.create('epoxy_resin_circuit_board')
		.texture('kubejs:item/epoxy_resin_circuit_board')
		.maxStackSize(64)

	// 绝缘电路切片（2026-11-26）：任意木台阶在锯木机里切出来的绝缘薄木片
	//   （电路板绝缘层 / 层压原料；配方见 server_scripts/unbound_insulated_slice.js）
	event.create('insulated_circuit_slice')
		.texture('kubejs:item/insulated_circuit_slice')
		.maxStackSize(64)

	// 覆膜绝缘电路切片（2026-11-26）：绝缘切片浸树脂后的半固化态
	//   工程师装配台：树脂×3 + 绝缘电路切片×1 → ×1（唯一来源）
	//   再进任意合金炉烤制定型 → 树脂基板（树脂基板唯一来源）
	//   配方见 server_scripts/unbound_coated_slice.js
	event.create('coated_insulated_circuit_slice')
		.texture('kubejs:item/coated_insulated_circuit_slice')
		.maxStackSize(64)
})
