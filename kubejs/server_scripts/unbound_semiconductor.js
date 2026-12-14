// ============================================================
// 半导体级电路元件链配方（server，/reload 热更新）  2026-11-28 用户定稿
//
// 主线八段（量已过用户确认）：
//   ① MEK 化学灌注室：硅粉 + 氯化氢×2 → 多晶硅粉（西门子法提纯）
//   ② MMCR 化学反应釜：多晶硅粉×4 → 硅晶圆×1（直拉单晶+切片）
//   ③ MEK 加压反应室：红石(感光剂) + 环氧树脂125mB + 氮气100(惰性气氛) → 光刻胶×2
//      （环氧树脂流体接 FR-4 链；氮气 MEK 电解空气现成）
//   ④ MMCR 化学反应釜：硅晶圆 + 光刻胶 → 涂胶晶圆（旋涂）
//   ⑤ 基础激光雕刻机：涂胶晶圆 + 氢氟酸×2 → 蚀刻晶圆（激光直写曝光+蚀刻一步）
//   ⑥ 基础激光雕刻机：蚀刻晶圆 → 芯片裸片×4（激光隐形切割，免模具）
//   ⑦ 晶体管：装配台蓝图×2 / LT装配机×4 / 大装配厂×8
//      裸片 + 金线×2 + 树脂×2（键合+塑封）
//   ⑧ 集成电路：装配台蓝图×1 / LT装配机×2 / 大装配厂×4
//      晶体管×2 + 裸片 + 铜线×2 + 树脂×3（多芯片集成封装）
//
// 酸线（MEK 原版现成，本脚本不重复注册）：
//   氯化氢 = 盐→盐水→电解→氯气+氢气→化学结合室
//   氢氟酸 = 萤石+硫酸（裂变燃料链）
//
// 终点：集成电路 + FR-4 环氧树脂电路板 → ltxi 高一级芯片（挂靠层级另行定稿）
//
// ⚠ 格式实证：
//   · mekanism:injecting 字段 = chemical_input / item_input / output / per_tick_usage
//     （jar 内 brick_to_clay_ball.json 原文核对，无 duration 字段）
//   · mekanism:reaction 的 item_input / chemical_input 必填（见 unbound_silicon.js 实证注释）
//   · MMCR 化学品需求 = { type:'mekanism:chemical', id:'mekanism:xxx', amount }
//     （⚠ 运行时实证 key=id 不是 ingredient；且 Mek 10.7 无氮气/苯化学品，化合物名先查 lang 全表）
//   · 激光雕刻机配方池 = unboundmm:basic_laser_engraver（流体仓为可选加装，
//     化学品走 mekanism:chemical 通道不经流体仓）
// ============================================================
// ============================================================
// 树脂类标签（2026-11-28 用户定稿）：涂胶树脂与普通树脂在所有配方里通用，
//   消耗端一律吃 c:resins 标签（树脂/涂胶树脂任选）；压缩配方本身例外，
//   只吃普通树脂（否则涂胶树脂压涂胶树脂无限循环）
// ============================================================
ServerEvents.tags('item', event => {
	event.add('c:resins', ['kubejs:resin', 'kubejs:coated_resin'])
})

ServerEvents.recipes(event => {
	// ---------- ① 化学灌注室：西门子法提纯 ----------
	global.poolApi.regPoolRecipe(event, {
		type: 'mekanism:injecting',
		chemical_input: { amount: 2, chemical: 'mekanism:hydrogen_chloride' },
		item_input: { count: 1, item: 'kubejs:silicon_dust' },
		output: { count: 1, id: 'kubejs:polysilicon_dust' },
		per_tick_usage: false
	}).id('kubejs:mek/injecting/polysilicon')

	// ---------- ② 高温加工反应炉：直拉单晶 + 晶圆切片 —— 已迁移 MBD2 版 HTR
	//   （unbound_htr_mbd2.js，多晶硅粉×4 → 晶圆，1200t / 256 FE/t 原值保留） ----------

	// ---------- ②b MMCR 化学反应釜：环氧树脂（合成树脂流体，唯一来源） ----------
	//   2026-11-28 用户定稿「不要太变态」一步版：树脂×2 + 乙烯 50mB + 氧气 50mB
	//   → 环氧树脂 250mB。化学锚点：天然树脂基料 + 乙烯系单体 + 氧环氧化
	//   （真实=双酚A+环氧氯丙烷缩聚，包内简化）。⚠ PRC 出不了流体（字节码：
	//   inputFluidTank+outputGasTank），旋转冷凝器无对应化学品，反应釜是唯一
	//   「原料进→流体出」容器（同熔融石英先例）
	global.UB_CHEM_REACTOR(event, 200, [
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:resins' }, count: 2 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:ethene', amount: 50 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:oxygen', amount: 50 },
			{ type: 'minecraft:fluid', io: 'output', stack: { id: 'kubejs:epoxy_resin', amount: 250 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])

	// ---------- ③ 加压反应室：光刻胶（环氧树脂 + 乙烯单体交联 + 红石感光剂） ----------
	//   ⚠ Mekanism 10.7 没有氮气/苯化学品（lang 全表核对），改用乙烯（真实光刻胶=乙烯基单体聚合）
	global.poolApi.regPoolRecipe(event, {
		type: 'mekanism:reaction',
		item_input: { count: 1, tag: 'c:dusts/redstone' },
		fluid_input: { amount: 125, fluid: 'kubejs:epoxy_resin' },
		chemical_input: { amount: 100, chemical: 'mekanism:ethene' },
		item_output: { count: 2, id: 'kubejs:photoresist' },
		duration: 200,
		energy_required: 20000
	}).id('kubejs:mek/reaction/photoresist')

	// ---------- ③b MEK 压缩工厂：涂胶树脂（封装材料） ----------
	//   2026-11-28 用户定稿：树脂×3 + 氧气 5mB → 涂胶树脂×10（压缩配方只装得下
	//   1 种物品+1 种气体，铝片方案被压缩配方格式否决，用户改选氧气固化）
	//   一次 10 个，后续封装配方用量按 1/2 替代原树脂 2/3 → 树脂实际耗量降 ~85%
	global.poolApi.regPoolRecipe(event, {
		type: 'mekanism:compressing',
		item_input: { count: 3, item: 'kubejs:resin' },
		chemical_input: { amount: 5, chemical: 'mekanism:oxygen' },
		output: { count: 10, id: 'kubejs:coated_resin' },
		per_tick_usage: false
	}).id('kubejs:mek/compressing/coated_resin')

	// ---------- ④ 化学反应釜：旋涂 ----------
	global.UB_CHEM_REACTOR(event, 160, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:silicon_wafer' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:photoresist' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:coated_wafer', count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])

	// ---------- ⑤ 激光雕刻机：直写曝光 + HF 蚀刻（一步） ----------
	//   氢氟酸走 mekanism:chemical 通道（不经可选加装的流体仓）
	//   2026-12-13：基础激光雕刻机 MMCR 整机删除；本段配方数据保留作为
	//   COREMOD 基础/高级激光切割机的镜像源（zz_unbound_series_mirror.js），
	//   注册到死池的记录会被 MMCR 自动丢弃，不影响游戏。
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:basic_laser_engraver',
		tick_time: 200,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:coated_wafer' }, count: 1 },
			{ type: 'mekanism:chemical', io: 'input', id: 'mekanism:hydrofluoric_acid', amount: 2 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:etched_wafer', count: 1 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})

	// ---------- ⑥ 激光雕刻机：隐形切割 → 裸片×4 ----------
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:basic_laser_engraver',
		tick_time: 240,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:etched_wafer' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:chip_die', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})

	// ---------- ⑥b 激光雕刻机：石英充能（2026-12-04 用户定案）----------
	//   赛特斯石英水晶 ×1 → 充能赛特斯石英水晶 ×1，3 秒（60t）
	if (Platform.mods['ae2'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'mmcr:machine_recipe',
			recipe_pool: 'unboundmm:basic_laser_engraver',
			tick_time: 60,
			parallelized: true,
			requirements: [
				{ type: 'minecraft:item', io: 'input', item: { item: 'ae2:certus_quartz_crystal' }, count: 1 },
				{ type: 'minecraft:item', io: 'output', stack: { id: 'ae2:charged_certus_quartz_crystal', count: 1 } },
				{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
			]
		})
	}



	// ---------- ⑦ 晶体管：裸片 + 金线×2 + 涂胶树脂×1 ----------
	//   2026-11-28 用户定稿：树脂材料统一替换为涂胶树脂（3 树脂压 10 管，用量减半再减）
	//   a) 工程师装配台·元件蓝图 → ×2
	if (Platform.mods['immersiveengineering'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ item: 'kubejs:chip_die' },
				{ basePredicate: { item: 'kubejs:gold_wire' }, count: 2 },
				{ basePredicate: { tag: 'c:resins' }, count: 1 }
			],
			result: { id: 'kubejs:transistor', count: 2 }
		})
	}
	//   b) LT 装配机 → ×4
	
	//   c) 大装配厂 → ×8（192 FE/t，与现有装配厂档一致）
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:assembly_foundry',
		tick_time: 200,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:chip_die' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:gold_wire' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:resins' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:transistor', count: 8 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})

	// ---------- ⑧ 集成电路：晶体管×2 + 裸片 + 铜线×2 + 涂胶树脂×2 ----------
	//   a) 工程师装配台·元件蓝图 → ×1
	if (Platform.mods['immersiveengineering'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ basePredicate: { item: 'kubejs:transistor' }, count: 2 },
				{ item: 'kubejs:chip_die' },
				{ basePredicate: { tag: 'c:wires/copper' }, count: 2 },
				{ basePredicate: { tag: 'c:resins' }, count: 2 }
			],
			result: { id: 'kubejs:integrated_circuit', count: 1 }
		})
	}
	//   b) LT 装配机 → ×2
	
	//   c) 大装配厂 → ×4
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:assembly_foundry',
		tick_time: 240,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:transistor' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:chip_die' }, count: 1 },
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:wires/copper' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:resins' }, count: 2 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:integrated_circuit', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})

	// ---------- ⑨ 电容器（MLCC 多层陶瓷电容，2026-11-28 用户定稿） ----------
	//   真实工艺：陶瓷浆料流延成膜 → 印银电极+叠层 → 烧结致密化
	//   产率沿用二极管档：蓝图×1 / 装配机×2 / 装配厂×4

	//   a) MMCR 化学反应釜：流延成型（粘土浆 + 石英粉 → 陶瓷生片）
	global.UB_CHEM_REACTOR(event, 160, [
			{ type: 'minecraft:item', io: 'input', item: { item: 'minecraft:clay_ball' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/quartz' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:ceramic_green_sheet', count: 2 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 210 }
		])

	//   b) 印电极 + 叠层：装配台蓝图 ×1
	if (Platform.mods['immersiveengineering'] != null) {
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ basePredicate: { item: 'kubejs:ceramic_green_sheet' }, count: 2 },
				{ basePredicate: { tag: 'c:dusts/silver' }, count: 2 },
				{ basePredicate: { tag: 'c:resins' }, count: 1 }
			],
			result: { id: 'kubejs:mlcc_stack', count: 1 }
		})
	}
	//   b2) LT 装配机 → ×2
	
	//   b3) 大装配厂 → ×4
	global.poolApi.regPoolRecipe(event, {
		type: 'mmcr:machine_recipe',
		recipe_pool: 'unboundmm:assembly_foundry',
		tick_time: 200,
		parallelized: true,
		requirements: [
			{ type: 'minecraft:item', io: 'input', item: { item: 'kubejs:ceramic_green_sheet' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:dusts/silver' }, count: 2 },
			{ type: 'minecraft:item', io: 'input', item: { tag: 'c:resins' }, count: 1 },
			{ type: 'minecraft:item', io: 'output', stack: { id: 'kubejs:mlcc_stack', count: 4 } },
			{ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 }
		]
	})

	//   c) 高温加工反应炉：烧结致密化 —— 已迁移 MBD2 版 HTR
	//     （unbound_htr_mbd2.js，MLCC → 电容器，400t / 256 FE/t 原值保留）

	console.info('[半导体链] ①灌注室提纯 ②反应釜晶圆 ②b环氧树脂 ③PRC光刻胶 ④旋涂 ⑤⑥激光雕刻机曝光/切割 ⑦晶体管 ⑧集成电路 ⑨电容器(流延→叠层→HTR烧结) 已注册')
})
