// ============================================================
// 覆盖 UNBOUND 三条原生配方（jar 数据包 unbound:recipe/*），仅替换指定材料。
// 2026-12-06 用户指令：
//   ① 加注塔 MK1   unbound:launch_gantry_mk1  : 电路板 → LTX电路芯片(ltxi:t1_circuit)
//   ② UNBOUND压缩机 unbound:compressor         : 铜板   → 现代复合材料板(kubejs:composite_alloy_plate)
//   ③ 充电塔 MK1   unbound:charging_gantry_mk1 : 电路板 → LTX电路芯片(ltxi:t1_circuit)
//                                                空电池 → MEK能量板(mekanism:energy_tablet)
// 原配方从 jar 内 META-INF/jarjar/unbound_pack.jar 逐字提取，pattern/key 完全照抄，
// 只换上述材料；每条先 remove 旧 ID 再同 ID 重注册。/reload 生效，不改 jar。
// ============================================================

ServerEvents.recipes(event => {
	// ① 加注塔 MK1：原 pattern TVT / PKP / PCP
	//    原 key: T=铜管 V=阀 P=船体板 K=压缩机 C=电路板(unbound:circuit_board)
	event.remove({ id: 'unbound:launch_gantry_mk1' })
	event.shaped('unbound:launch_gantry_mk1', [
		'TVT',
		'PKP',
		'PCP'
	], {
		T: 'unbound:copper_tube',
		V: 'unbound:valve',
		P: 'unbound:hull_plate',
		K: 'unbound:compressor',
		C: '#c:circuits/lv'
	})
	console.info('[覆盖] 加注塔MK1：电路板 → LTX电路芯片')

	// ② UNBOUND 压缩机：原 pattern  T / GVG / S
	//    原 key: T=铜管 G=铜齿轮 V=阀 S=铜板(unbound:copper_sheet)
	event.remove({ id: 'unbound:compressor' })
	event.shaped('unbound:compressor', [
		' T ',
		'GVG',
		' S '
	], {
		T: 'unbound:copper_tube',
		G: 'unbound:copper_gear',
		V: 'unbound:valve',
		S: 'kubejs:composite_alloy_plate'
	})
	console.info('[覆盖] UNBOUND压缩机：铜板 → 现代复合材料板')

	// ③ 充电塔 MK1：原 pattern WBW / PWP / PCP
	//    原 key: W=线路 B=电池(unbound:battery) P=船体板 C=电路板(unbound:circuit_board)
	event.remove({ id: 'unbound:charging_gantry_mk1' })
	event.shaped('unbound:charging_gantry_mk1', [
		'WBW',
		'PWP',
		'PCP'
	], {
		W: 'unbound:wiring',
		B: 'mekanism:energy_tablet',
		P: 'unbound:hull_plate',
		C: '#c:circuits/lv'
	})
	console.info('[覆盖] 充电塔MK1：电路板 → LTX电路芯片，空电池 → MEK能量板')
})
