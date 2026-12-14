// ============================================================
// 电路基板材料链配方（KubeJS server，/reload 热更新）
//
// 链路：任意原木 --粉碎机--> 树脂
//       任意木台阶 --锯木机--> 绝缘电路切片 --装配台(3 树脂)--> 覆膜绝缘电路切片
//       --任意合金炉烤制--> 树脂基板（唯一来源，见 unbound_coated_slice.js）
//       树脂基板 + 红石×2 + 金粒×2 --> 电路基板 ×2
//       ltxi 基础电路(t1_circuit) 配方新增 电路基板×1（改写原配方）
//
// ⚠ 文件名以 unbound_c_ 开头：排序在 unbound_ship_assembly.js 之前，
//   保证装配厂镜像脚本读到的是"加了电路基板"的新版 t1_circuit 配方
// ⚠ Rhino 注意：循环体内一律用 var（const/let 第二次迭代即报 redeclaration）
// ============================================================
ServerEvents.recipes(event => {
	var hasEIO = Platform.mods['enderio_evolution'] != null || Platform.mods['enderio'] != null
	var hasLTXI = Platform.mods['ltxi'] != null
	if (!hasEIO && !hasLTXI) return

	// ---------- 1) 末影研磨机：任意原木 → 树脂（60%）+ 木炭（40%）----------
	if (hasEIO) {
		event.custom({
			type: 'enderio:sag_milling',
			energy: 2400,
			input: { tag: 'minecraft:logs' },
			outputs: [
				{ chance: 0.6, item: { count: 1, id: 'kubejs:resin' } },
				{ chance: 0.4, item: { count: 1, id: 'minecraft:charcoal' } }
			]
		})
	}

	// ---------- 2) 树脂基板：旧配方全删（2026-11-26 用户定稿）----------
	//    旧机器路线（IE 冲压机 4 树脂 / 板材辊压机 2 树脂 + 板模具）已在
	//    unbound_plate_roller.js 中移除；现在唯一来源是
	//      木台阶 →(锯木机) 绝缘电路切片 →(装配台 3 树脂) 覆膜切片 →(任意合金炉) 树脂基板
	//    → 见 unbound_coated_slice.js（本脚本排序在前，删除动作不影响后注册的新配方）
	event.remove({ output: 'kubejs:resin_board' })

	// ---------- 3) 电路基板：树脂基板 + 红石×2 + 金粒×2（工程师装配台·元件蓝图，产出 ×2）----------
	//    原来是无序/有序工作台配方；现统一走 IE 工程师装配台（需「工程师蓝图（元件）」）
	var hasIE = Platform.mods['immersiveengineering'] != null
	event.remove({ output: 'kubejs:circuit_substrate' })
	if (hasIE) {
		event.custom({
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ item: 'kubejs:resin_board' },
				{ basePredicate: { item: 'minecraft:redstone' }, count: 2 },
				{ basePredicate: { item: 'minecraft:gold_nugget' }, count: 2 }
			],
			result: { id: 'kubejs:circuit_substrate', count: 2 }
		})
	} else {
		// 兜底：没装 IE 时保留原工作台配方，避免整条链断掉
		event.custom({
			type: 'minecraft:crafting_shaped',
			pattern: [' R ', 'RBR', ' G '],
			key: {
				R: { item: 'minecraft:redstone' },
				B: { item: 'kubejs:resin_board' },
				G: { item: 'minecraft:gold_nugget' }
			},
			result: { id: 'kubejs:circuit_substrate', count: 2 }
		})
	}

	// ---------- 4) ltxi 基础电路(t1_circuit)：工作台有序配方（v2.6 布局） ----------
	//   钢螺栓      铝线        钢螺栓
	//   基础逻辑电路 现代化电路基板 基础逻辑电路
	//   电阻     二极管       电阻
	//   → T1 电路 ×1
	//   · 2026-11-28 v2.6 用户定稿：酚醛树脂电路板 → 现代化电路基板
	//     （kubejs:modern_circuit_substrate，装配链：酚醛树脂电路板+铜线×2+电阻×2）
	//   · 2026-11-25 v2.5：真空管×2 → 基础逻辑电路×2（immersiveengineering:component_electronic_adv），
	//     电路基板 → 酚醛树脂电路板，铜线 → IE 铝线，铁板 → 二极管
	//     保留：电阻×2（kubejs:resistor）、钢螺栓×2
	if (hasLTXI) {
		event.remove({ output: 'ltxi:t1_circuit' })
		event.shaped('ltxi:t1_circuit', ['SBS', 'CDC', 'AEA'], {
			S: 'kubejs:steel_bolt',
			B: '#c:wires/aluminum',
			C: 'immersiveengineering:component_electronic_adv',
			D: 'kubejs:modern_circuit_substrate',
			A: 'kubejs:resistor',
			E: 'kubejs:diode'
		})
		console.info('[阶段芯片] T1 电路 v2.6：钢螺栓×2+铝线+基础逻辑电路×2+现代化电路基板+电阻×2+二极管')
	}
	console.info('[电路基板] 树脂链注册完成：研磨 60% 树脂 → 树脂基板 → 电路基板')
})
