// ============================================================
// 精确电路（T3）工序链 · 新中间物品（startup，重启生效）  2026-12-11
//
//   GT 画风贴图（逐像素模仿 GT 电路板素材，见 tmp_tex/circuit_board/）：
//     prepreg                      半固化片 —— 玻纤布浸环氧后的半固化薄片
//     multilayer_clad_board        多层敷铜板 —— 芯板+半固化片+铜箔层压品
//     photoresist_multilayer_board 涂胶多层板 —— 旋涂光刻胶待曝光
//     precision_circuit_board      精确电路板 —— 曝光蚀刻完成的多层 PCB
//     niobium_sputtering_target    铌溅射靶材 —— 电子束熔炼的高纯铌靶
// ============================================================

StartupEvents.registry('item', event => {
	event.create('prepreg')
		.texture('kubejs:item/prepreg')
		.maxStackSize(64)
	event.create('multilayer_clad_board')
		.texture('kubejs:item/multilayer_clad_board')
		.maxStackSize(64)
	event.create('photoresist_multilayer_board')
		.texture('kubejs:item/photoresist_multilayer_board')
		.maxStackSize(64)
	event.create('precision_circuit_board')
		.texture('kubejs:item/precision_circuit_board')
		.maxStackSize(64)
	event.create('niobium_sputtering_target')
		.texture('kubejs:item/niobium_sputtering_target')
		.maxStackSize(16)
	// 电感器（GT 贴图换色相：靛蓝绕组）
	event.create('inductor')
		.texture('kubejs:item/inductor')
		.maxStackSize(64)
	// ── 2026-12-11 设计稿定稿：SoC 硅晶圆升级线（A）+ 聚酰亚胺基板线（B）+ 电感新链 ──
	//    贴图：GT 模板换色相（dust/ring/wire_fine/plate + GT 晶圆/芯片原图）
	event.create('ferrite_powder').texture('kubejs:item/ferrite_powder')            // 铁氧体粉
	event.create('ferrite_core').texture('kubejs:item/ferrite_core')                // 铁氧体磁芯
	event.create('enameled_copper_wire').texture('kubejs:item/enameled_copper_wire')// 漆包铜线
	event.create('epitaxial_wafer').texture('kubejs:item/epitaxial_wafer')          // 外延硅晶圆
	event.create('soi_wafer').texture('kubejs:item/soi_wafer')                      // SOI 晶圆
	event.create('soc_die').texture('kubejs:item/soc_die')                          // SoC 裸片
	event.create('soc_chip').texture('kubejs:item/soc_chip')                        // SoC 芯片
	event.create('pi_resin').texture('kubejs:item/pi_resin')                        // PI 树脂
	event.create('pi_copper_clad').texture('kubejs:item/pi_copper_clad')            // PI 覆铜基板
	event.create('soc_substrate').texture('kubejs:item/soc_substrate')              // SoC 电路基板
	console.info('[精确电路链] 16 个中间物品已注册（板链5 + 电感1 + SoC线7 + 基板3）')
})
