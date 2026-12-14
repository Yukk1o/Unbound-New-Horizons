// ============================================================
// 半导体级电路元件链（2026-11-28 用户立项：新一级电路芯片的电路元件）
//   ⚠ 2026-11-28 用户定稿：电路芯片统一以 ltxi 为标准，不加新芯片物品
//     → 本链只做【元件】，最终由元件拼装 ltxi 高一级芯片（配方定稿时定挂靠层级）
//   对照真实半导体平面工艺（Planar Process，1960s 起）设计：
//     硅提纯(西门子法) → 晶圆 → 光刻 → 蚀刻 → 切割 → 裸片
//     → 键合封装 → 晶体管/集成电路
//   全部物品走 MEK 化工机器链（配方待用户确认复杂流程后定稿，本文件只注册）
//
// 物品清单（配方全空，⚠ 需重启游戏生效）：
//   polysilicon_dust   多晶硅粉    —— 硅粉经氯化氢-氢气提纯（西门子法）
//   silicon_wafer      硅晶圆      —— 多晶硅熔铸单晶后切片
//   photoresist        光刻胶      —— 环氧树脂 + 感光剂（接 FR-4 环氧树脂流体）
//   coated_wafer       涂胶晶圆    —— 晶圆旋涂光刻胶
//   etched_wafer       蚀刻晶圆    —— 氢氟酸蚀刻出管路网格
//   chip_die           芯片裸片    —— 晶圆切割出的单个管芯
//   transistor         晶体管      —— 裸片键合 + 树脂封装（TO-92）
//   integrated_circuit 集成电路    —— 多裸片多晶体管集成（DIP 封装）
//
// 命名体系（用户定稿）：电路基板=光板无电路 / 电路板=有电路 / 芯片=核心元件
// 贴图：kubejs/assets/kubejs/textures/item/（gen_semiconductor.py 程序生成）
// ============================================================
StartupEvents.registry('item', event => {
	// ===== ① 硅提纯 =====
	event.create('polysilicon_dust')
		.texture('kubejs:item/polysilicon_dust')
		.maxStackSize(64)

	event.create('silicon_wafer')
		.texture('kubejs:item/silicon_wafer')
		.maxStackSize(64)

	// ===== ② 光刻 =====
	// 光刻胶：接 FR-4 链的环氧树脂流体（kubejs:epoxy_resin）+ 感光剂
	event.create('photoresist')
		.texture('kubejs:item/photoresist')
		.maxStackSize(64)

	event.create('coated_wafer')
		.texture('kubejs:item/coated_wafer')
		.maxStackSize(64)

	event.create('etched_wafer')
		.texture('kubejs:item/etched_wafer')
		.maxStackSize(64)

	// ===== ③ 元件 =====
	// 涂胶树脂（2026-11-28 用户定稿）：树脂经压缩工厂氧气固化成管装封装材料，
	//   3 树脂 + 氧气 → 10 管，替代晶体管/集成电路配方里的原树脂（用量减半）
	event.create('coated_resin')
		.texture('kubejs:item/coated_resin')
		.maxStackSize(64)

	// ===== ④ 电容器（MLCC 多层陶瓷电容，2026-11-28 用户定稿） =====
	//   真实工艺：陶瓷浆料流延成膜 → 印银电极叠层 → 切割 → 高温烧结（HTR）
	event.create('ceramic_green_sheet')
		.texture('kubejs:item/ceramic_green_sheet')
		.maxStackSize(64)

	event.create('mlcc_stack')
		.texture('kubejs:item/mlcc_stack')
		.maxStackSize(64)

	event.create('capacitor')
		.texture('kubejs:item/capacitor')
		.maxStackSize(64)

	event.create('chip_die')
		.texture('kubejs:item/chip_die')
		.maxStackSize(64)

	event.create('transistor')
		.texture('kubejs:item/transistor')
		.maxStackSize(64)

	event.create('integrated_circuit')
		.texture('kubejs:item/integrated_circuit')
		.maxStackSize(64)
})
