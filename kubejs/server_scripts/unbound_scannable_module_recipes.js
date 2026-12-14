// ============================================================
// Scannable 扫描模块配方重制（server，/reload 热更新）
//                       2026-12-14 用户定稿
//
//   ① 空白扫描模块 scannable:blank_module
//      原：工作台 3x3（粘土球+绿染料+金粒+萤石粉，开局可做）→ 全删
//      新：基础装配机 = T1电路芯片标签×1 + 航天控制线束×1 + IE高压线圈(线卷)×1
//          + 晶体管×1 + 电容器×1 + 现代复合材料板×1
//          （走 global.UB_ASSEMBLY 装配桥 → 基础机 100t/210FE + 高级机 90t/320FE）
//
//   ② 扫描模块：稀有矿石 scannable:rare_ores_module
//      原：空模块 + 钻石标签（c:gems/diamond）→ 钻石改为【精英电路芯片 ltxi:t3_circuit】
//
//   ③ 扫描模块：范围 scannable:range_module
//      原：空模块 + 末影珍珠标签（c:ender_pearls）
//      新：空模块 + 精英电路芯片×1 + SoC芯片×1
//
//   ⚠ ②③仍是原版工作台无序合成，只换输入材料，不改机器/产出数量。
//   ⚠ jar 内原配方 id：scannable:blank_module / rare_ores_module / range_module，
//     用 event.remove({id}) 精确删除，避免误伤 scannable 其它模块。
//   ⚠ Rhino：forEach 回调里不能用 const，统一 var。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['scannable'] == null) return

	var CIRCUIT_LV = '#c:circuits/lv'                           // T1电路芯片标签
	var HARNESS = 'kubejs:flight_control_harness'                // 航天控制线束（线束）
	var IE_COIL = 'immersiveengineering:wirecoil_steel'          // IE 高压线圈（钢线卷，lang译"高压线圈"）
	var TRANSISTOR = 'kubejs:transistor'                         // 晶体管
	var CAPACITOR = 'kubejs:capacitor'                           // 电容器
	var PLATE = 'kubejs:composite_alloy_plate'                   // 现代复合材料板
	var ELITE_CIRCUIT = 'ltxi:t3_circuit'                        // 精英电路芯片
	var SOC_CHIP = 'kubejs:soc_chip'                             // SoC 芯片
	var BLANK = 'scannable:blank_module'                         // 空白扫描模块

	// ---------- ① 空白扫描模块 → 基础装配机 ----------
	event.remove({ id: 'scannable:blank_module' })
	global.UB_ASSEMBLY(event, {
		type: 'unbound:assembling',
		duration: 100,
		priority: 0,
		inputs: {
			item: [
				{ content: { tag: 'c:circuits/lv', count: 1 } },
				{ content: { item: HARNESS, count: 1 } },
				{ content: { item: IE_COIL, count: 1 } },
				{ content: { item: TRANSISTOR, count: 1 } },
				{ content: { item: CAPACITOR, count: 1 } },
				{ content: { item: PLATE, count: 1 } }
			],
			forge_energy: [{ content: 210, perTick: true }]
		},
		outputs: { item: [{ content: { item: BLANK, count: 1 } }] }
	}, 'unbound:assembling/blank_scanner_module')

	// ---------- ② 稀有矿石模块：钻石 → 精英电路芯片 ----------
	event.remove({ id: 'scannable:rare_ores_module' })
	event.shapeless('scannable:rare_ores_module', [BLANK, ELITE_CIRCUIT])
		.id('scannable:rare_ores_module')

	// ---------- ③ 范围模块：末影珍珠 → 精英电路芯片 + SoC芯片 ----------
	event.remove({ id: 'scannable:range_module' })
	event.shapeless('scannable:range_module', [BLANK, ELITE_CIRCUIT, SOC_CHIP])
		.id('scannable:range_module')

	console.info('[扫描模块] 空白模块→基础装配(T1电路标签+航天控制线束+IE高压线圈+晶体管+电容器+现代复合材料板); 稀有矿石钻石→精英电路芯片; 范围末影珍珠→精英电路芯片+SoC芯片')
})
