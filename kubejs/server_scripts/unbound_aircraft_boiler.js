// ============================================================
// 沉浸飞机（Immersive Aircraft）锅炉改料 · server（/reload 热更新）
//   用户定稿 2026-11-23：
//     ① 锅炉配方：铜锭×7 → 康铜板×7；熔炉 → 高炉（原版高炉方块）
//     ② EIO 斯特林发电机的两个黑曜石位 → 锅炉（见 recipes.js 2.7 段）
//
//   定位：锅炉是「蒸汽压力容器」，铜在 T1 太廉价、且与电路链抢铜；
//     康铜板要 铜+镍 合金 → 辊压机/金属压机压板，把锅炉推到
//     「EIO 合金炉 + 辊压机」之后，成为斯特林发电机（T1 电源）的正当门槛。
//     高炉方块 = 需先烧出钢板/铁锭走一遍高炉，顺带把 IE 钢铁链前置化。
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['immersive_aircraft'] == null) return

	// 锅炉：CCC / C C / CFC   C=康铜板 F=高炉
	event.remove({ id: 'immersive_aircraft:boiler' })
	event.remove({ type: 'minecraft:crafting_shaped', output: 'immersive_aircraft:boiler' })
	event.shaped('immersive_aircraft:boiler', ['CCC', 'C C', 'CFC'], {
		C: '#c:plates/constantan',
		F: 'minecraft:blast_furnace'
	})

	// 钢制锅炉（steel_boiler）原配方本来就是「铁锭×7 + 锅炉 + 高炉方块」，
	// 已在目标形态，不动（避免与模组自带配方重复登记）

	console.info('[飞机锅炉] 锅炉 = 康铜板×7 + 高炉（原 铜锭×7 + 熔炉）')
})
