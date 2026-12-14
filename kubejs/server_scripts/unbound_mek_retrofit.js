// ============================================================
// MEK 现代化改造（2026-11-25 用户定稿）
//
//   ① 钢外壳退役：MEK 全部 27 条「用到 mekanism:steel_casing」的机器配方，
//      外壳位统一换成 kubejs:modern_machine_casing，其余材料/摆放一律不动。
//      （粉碎机/富集室/电解分离器/化学结晶器/数字采矿机/传送机/激光…）
//   ② 9 台「基础工厂」：中心那台初代机器 → 现代化机器外壳
//      原版模板（mekanism:mek_data）：
//          A C B       A/B/D/E = 该类型专属件（四角，IE 阶段材料优先）
//          I P I       C = #c:circuits/mv（高级电路芯片标签，本包统一）
//          D C E       I = #c:ingots/iron
//                      P = 现代化机器外壳
//      为什么四角要换：原版四角是红石，9 台工厂原本靠中心那台机器区分；
//      中心统一成外壳后 9 条配方会完全一样互相顶掉，所以四角按类型各给一种专属件：
//        粉碎=传送带×2+电动活塞×2 / 富集=电动泵×2+电动活塞+传送带 /
//        灌注=机械臂+电动泵+传送带+基础化学品储罐 / 压缩=活塞 / 注射=玻璃瓶 /
//        提纯=工业大麻纤维 / 锯木=木纤维板 / 组合=IE板条箱 /
//        熔炼=传送带×2+复合材料板×2
//      → 进阶/精英/终极工厂（中心 = 上一档工厂）原样保留。
//   ③ 9 台初代机器（无档位前缀）本体合成配方全删：
//      粉碎机 / 富集室 / 冶金灌注机 / 锇压缩机 / 化学注射室 /
//      提纯室 / 精准锯木机 / 组合机 / 能量熔炉
//      → 单方块机器整条退役，只能直接造工厂。
//      富集合金（alloy_infused）改由「基础灌注工厂」产，
//      灌注工厂只要 外壳+红石+电路+铁锭，不依赖任何合金，链条不断。
//   ④ 化学氧化机配方重排（2026-11-26）：中间动态储罐→现代化机器外壳，
//      四角灌注合金→ 电动泵/传送带/动态储罐/电动活塞（详见配方处注释）
//   ⑤ 热力发电机配方删除（2026-11-27 用户指定）
//   ⑥ 加压反应室配方重排（2026-12-04 用户定稿）：富集仓→现代化机器外壳、
//      动态储罐→基础电动泵、两个钢锭→两个基础电动活塞
//   ⑦ 电解分离器 / 回旋式气液转化机 / 基础提纯工厂重排（2026-12-04 用户定稿）：
//      电解分离器四个铁锭→上排传送带×2 + 下排线束×2，两个红石粉的上中那个→现代化机器外壳；
//      气液转化机四个玻璃→上排传送带×2 + 下排电动泵×2，基础流体储罐→现代化机器外壳；
//      提纯工厂四大麻纤维→传送带×2 + 电动活塞×2，两铁锭→现代化机器外壳 + 电动泵
//   ⑧ 传送核心配方重排（2026-12-12 用户定稿）：末影珍珠×4→高级力场发生器×4、
//      原子合金×2→高级发射器×2、金锭×2→高级传感器×2、钻石×1→纯洁无暇的钻石×1
//   ⑨ 传送机 mekanism:teleporter 配方删除（2026-12-12 用户指定）：从 MACHINES 列表
//      移除重注册条目，并按 id + 产出物双保险删除；传送机框架配方保留。
//   ⑩ 高级工厂 5 台改造（2026-12-12 用户定稿，见 ②-2）：提纯/粉碎/富集/熔炼/灌注，
//      按《MEK基础工厂摆法模板.md》T2 档 = 强化合金 + 本包高级部件 + 高级电路芯片标签(#c:circuits/mv)，
//      中心统一高级现代化外壳(kubejs:elite_machine_casing)；提纯左右中保留高级泵×2 以与粉碎工厂区分。
//
//   ⚠ 基础档 9 条 + 高级档 5 条已按摆法模板改造；elite / ultimate 两档原样保留
//   ⚠ 加载顺序：本文件排在 unbound_mek_integration.js 之后（m < r）
// ============================================================
ServerEvents.recipes(event => {
	var CASING = 'kubejs:modern_machine_casing'

	// 数字型采矿机（2026-12-12）：改由高级装配机注册，这里只删旧 MEK 配方
	event.remove({ id: 'mekanism:digital_miner' })

	// 传送机（2026-12-12 用户指定）：配方整条删除，不再重注册。
	//   先从 MACHINES 列表移除了它的重注册条目；这里再按原 id + 产出物双保险清掉
	//   jar 原配方和任何脚本加过的版本，传送机框架配方不动。
	event.remove({ id: 'mekanism:teleporter' })
	event.remove({ output: 'mekanism:teleporter' })

	// ---- 初代机器（无档位前缀）：本体配方一律删 ----
	var GEN1 = [
		'mekanism:crusher',
		'mekanism:enrichment_chamber',
		'mekanism:metallurgic_infuser',
		'mekanism:osmium_compressor',
		'mekanism:chemical_injection_chamber',
		'mekanism:purification_chamber',
		'mekanism:precision_sawmill',
		'mekanism:combiner',
		'mekanism:energized_smelter'
	]

	// --------------------------------------------------------
	// ① 27 条机器配方：钢外壳 → 现代化机器外壳
	//    直接按原版 JSON 逐条重发（只改 X 键），不依赖 replaceInput 的实现细节
	// --------------------------------------------------------
	var MACHINES = [
		{ id: 'mekanism:antiprotonic_nucleosynthesizer', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"mekanism:alloy_atomic"},"A":{"tag":"c:pellets/antimatter"},"C":{"tag":"c:circuits/ultimate"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["#C#","AXA","#C#"],"result":{"count":1,"id":"mekanism:antiprotonic_nucleosynthesizer"}} },
		{ id: 'mekanism:chemical_crystallizer', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"A":{"tag":"c:gems/fluorite"},"C":{"tag":"c:circuits/ultimate"},"I":{"tag":"c:ingots/refined_obsidian"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["IAI","CXC","IAI"],"result":{"count":1,"id":"mekanism:chemical_crystallizer"}} },
		{ id: 'mekanism:chemical_dissolution_chamber', json: {"type":"mekanism:mek_data","category":"misc","key":{"C":{"tag":"c:circuits/ultimate"},"I":{"tag":"c:ingots/refined_obsidian"},"T":{"item":"mekanism:basic_chemical_tank"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["ITI","CXC","ITI"],"result":{"count":1,"id":"mekanism:chemical_dissolution_chamber"}} },
		// 化学灌注器（2026-12-04 用户定稿）：四个灌注合金中上排 2 个 → 基础电动泵，
		//   下排 2 个保留灌注合金。MCM / TXT / ACA（M=电动泵，A=灌注合金）
		{ id: 'mekanism:chemical_infuser', json: {"type":"mekanism:mek_data","category":"misc","key":{"A":{"tag":"mekanism:alloys/infused"},"C":{"tag":"c:circuits/basic"},"M":{"item":"kubejs:basic_electric_pump"},"T":{"item":"mekanism:basic_chemical_tank"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["MCM","TXT","ACA"],"result":{"count":1,"id":"mekanism:chemical_infuser"}} },
		// 化学氧化机（2026-11-26 用户定稿）：中间动态储罐→现代化机器外壳；
		//   上面两个灌注合金 → 电动泵 / 传送带；下面两个灌注合金 → 动态储罐 / 电动活塞
		//   M C B        M=电动泵 B=传送带   P=#mekanism:personal_storage（原样保留）
		//   P X T        X=现代化机器外壳（原中心动态储罐位）T=基础化学品储罐（原样保留）
		//   D C V        D=动态储罐 V=电动活塞
		//   → 氧化机不再吃任何灌注合金，红石化学品链不再有「氧化机←灌注合金←灌注机←红石化学品←氧化机」的绕环
		{ id: 'mekanism:chemical_oxidizer', json: {"type":"mekanism:mek_data","category":"misc","key":{"B":{"item":"kubejs:basic_conveyor_belt"},"C":{"tag":"c:circuits/basic"},"D":{"item":"mekanism:dynamic_tank"},"M":{"item":"kubejs:basic_electric_pump"},"P":{"tag":"mekanism:personal_storage"},"T":{"item":"mekanism:basic_chemical_tank"},"V":{"item":"kubejs:basic_electric_piston"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["MCB","PXT","DCV"],"result":{"count":1,"id":"mekanism:chemical_oxidizer"}} },
		{ id: 'mekanism:chemical_washer', json: {"type":"mekanism:mek_data","category":"misc","key":{"B":{"item":"mekanism:basic_fluid_tank"},"C":{"tag":"c:circuits/ultimate"},"I":{"tag":"c:ingots/refined_obsidian"},"T":{"item":"mekanism:basic_chemical_tank"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["IBI","CXC","ITI"],"result":{"count":1,"id":"mekanism:chemical_washer"}} },
		{ id: 'mekanism:electric_pump', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"A":{"tag":"mekanism:alloys/infused"},"B":{"item":"minecraft:bucket"},"O":{"tag":"c:ingots/osmium"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":[" B ","AXA","OOO"],"result":{"count":1,"id":"mekanism:electric_pump"}} },
		{ id: 'mekanism:formulaic_assemblicator', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"tag":"c:chests/wooden"},"C":{"tag":"c:circuits/basic"},"P":{"item":"minecraft:crafter"},"S":{"tag":"c:ingots/steel"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["SPS","CXC","S#S"],"result":{"count":1,"id":"mekanism:formulaic_assemblicator"}} },
		{ id: 'mekanism:fuelwood_heater', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"minecraft:furnace"},"C":{"tag":"c:circuits/basic"},"S":{"tag":"c:ingots/steel"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["SCS","#X#","SSS"],"result":{"count":1,"id":"mekanism:fuelwood_heater"}} },
		{ id: 'mekanism:laser', json: {"type":"mekanism:mek_data","category":"misc","key":{"#":{"tag":"c:gems/diamond"},"A":{"tag":"mekanism:alloys/reinforced"},"E":{"item":"mekanism:energy_tablet"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["AE ","AX#","AE "],"result":{"count":1,"id":"mekanism:laser"}} },
		{ id: 'mekanism:modification_station', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"A":{"tag":"c:pellets/polonium"},"C":{"tag":"c:circuits/ultimate"},"P":{"item":"mekanism:hdpe_sheet"},"W":{"tag":"c:chests/wooden"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["PWP","CXC","PAP"],"result":{"count":1,"id":"mekanism:modification_station"}} },
		{ id: 'mekanism:nutritional_liquifier', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"minecraft:bowl"},"C":{"tag":"c:circuits/basic"},"R":{"tag":"c:dusts/redstone"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["RCR","#X#","RCR"],"result":{"count":1,"id":"mekanism:nutritional_liquifier"}} },
		{ id: 'mekanism:painting_machine', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"mekanism:dye_base"},"A":{"tag":"mekanism:alloys/infused"},"C":{"tag":"c:circuits/advanced"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["ACA","#X#","ACA"],"result":{"count":1,"id":"mekanism:painting_machine"}} },
		{ id: 'mekanism:pigment_extractor', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"minecraft:flint"},"C":{"tag":"c:circuits/basic"},"R":{"tag":"c:dusts/redstone"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["RCR","#X#","RCR"],"result":{"count":1,"id":"mekanism:pigment_extractor"}} },
		{ id: 'mekanism:pigment_mixer', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"mekanism:hdpe_rod"},"A":{"tag":"mekanism:alloys/reinforced"},"C":{"tag":"c:circuits/elite"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["ACA","#X#","ACA"],"result":{"count":1,"id":"mekanism:pigment_mixer"}} },
		{ id: 'mekanism:resistive_heater', json: {"type":"mekanism:mek_data","category":"misc","key":{"E":{"item":"mekanism:energy_tablet"},"I":{"tag":"c:ingots/tin"},"R":{"tag":"c:dusts/redstone"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["IRI","RXR","IEI"],"result":{"count":1,"id":"mekanism:resistive_heater"}} },
		{ id: 'mekanism:security_desk', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"mekanism:network_reader"},"C":{"tag":"c:circuits/elite"},"G":{"tag":"c:glass_blocks/cheap"},"S":{"tag":"c:ingots/steel"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["SGS","CXC","S#S"],"result":{"count":1,"id":"mekanism:security_desk"}} },
		{ id: 'mekanism:seismic_vibrator', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"tag":"c:gems/lapis"},"C":{"tag":"c:circuits/basic"},"I":{"tag":"c:ingots/tin"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["I#I","CXC","III"],"result":{"count":1,"id":"mekanism:seismic_vibrator"}} },
		{ id: 'mekanism:solar_neutron_activator', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"mekanism:hdpe_sheet"},"A":{"tag":"mekanism:alloys/reinforced"},"C":{"tag":"c:circuits/elite"},"I":{"tag":"c:ingots/bronze"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["A#A","CXC","III"],"result":{"count":1,"id":"mekanism:solar_neutron_activator"}} },
		{ id: 'mekanism:superheating_element', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"A":{"tag":"mekanism:alloys/basic"},"I":{"tag":"c:ingots/copper"},"X":{"item":"kubejs:modern_machine_casing"}},"pattern":["AIA","IXI","AIA"],"result":{"count":1,"id":"mekanism:superheating_element"}} },
		// 传送核心（2026-12-12 用户定稿）：沿用原版 #A# / IDI / #A# 摆放
		//   # 末影珍珠×4 → 高级力场发生器×4；A 原子合金×2 → 高级发射器×2
		//   I 金锭×2 → 高级传感器×2；D 钻石×1 → 纯洁无暇的钻石×1
		{ id: 'mekanism:teleportation_core', json: {"type":"minecraft:crafting_shaped","category":"misc","key":{"#":{"item":"kubejs:advanced_force_field_generator"},"A":{"item":"kubejs:advanced_emitter"},"D":{"item":"kubejs:flawless_diamond"},"I":{"item":"kubejs:advanced_sensor"}},"pattern":["#A#","IDI","#A#"],"result":{"count":1,"id":"mekanism:teleportation_core"}} }
	]
	var nCasing = 0
	MACHINES.forEach(function (m) {
		// 初代机器整条退役，不必重发（③ 里统一删）
		if (GEN1.indexOf(m.json.result.id) >= 0) return
		event.remove({ id: m.id })
		event.custom(m.json)
		nCasing++
	})

	// --------------------------------------------------------
	// ② 基础工厂：中心初代机器 → 现代化机器外壳
	// --------------------------------------------------------
	//    ⚠ 中心统一成外壳后，9 条配方会一模一样互相顶掉（原来靠中心那台机器区分），
	//      所以四角那 4 个红石改成「该类型专属件」，IE 阶段材料优先，9 条立刻各不一样
	//    [工厂产物, 工厂类型(=原配方 id 尾段), 四角件]
	//      四角件写单个值 = 四角同款；写 4 元数组 = 左上/右上/左下/右下 分别指定
	//      A C B
	//      I P I       A=左上 B=右上 D=左下 E=右下  C=高级电路芯片(#c:circuits/mv)  I=铁锭  P=现代化外壳
	//      D C E
	var FACTORIES = [
		['basic_crushing_factory', 'crushing', [                               // 传送带×2 + 电动活塞×2
			'kubejs:basic_conveyor_belt', 'kubejs:basic_conveyor_belt',
			'kubejs:basic_electric_piston', 'kubejs:basic_electric_piston'
		]],
		['basic_enriching_factory', 'enriching', [                             // 电动泵×2 + 电动活塞 + 传送带
			'kubejs:basic_electric_pump', 'kubejs:basic_electric_pump',
			'kubejs:basic_electric_piston', 'kubejs:basic_conveyor_belt'
		]],
		['basic_infusing_factory', 'infusing', [                               // 机械臂 + 电动泵 + 传送带 + 基础化学品储罐
			'kubejs:basic_mechanical_arm', 'kubejs:basic_electric_pump',
			'kubejs:basic_conveyor_belt', 'mekanism:basic_chemical_tank'
		]],
		['basic_compressing_factory', 'compressing', 'minecraft:piston'],      // 活塞（压力）
		['basic_injecting_factory', 'injecting', 'minecraft:glass_bottle'],    // 玻璃瓶
		// 基础提纯工厂（2026-12-12 用户修正）：四角大麻纤维×4 → 传送带×2 + 电动活塞×2；
		//   左中/右中 → 基础电动泵×2（中心机器外壳不动；第 4 项即左中/右中定制）
		['basic_purifying_factory', 'purifying', [
			'kubejs:basic_conveyor_belt', 'kubejs:basic_conveyor_belt',
			'kubejs:basic_electric_piston', 'kubejs:basic_electric_piston'
		], ['kubejs:basic_electric_pump', 'kubejs:basic_electric_pump']],
		['basic_sawing_factory', 'sawing', 'immersiveengineering:fiberboard'],          // 木纤维板
		['basic_combining_factory', 'combining', 'immersiveengineering:crate'],         // IE 板条箱
		['basic_smelting_factory', 'smelting', [                               // 传送带×2 + 复合材料板×2
			'kubejs:basic_conveyor_belt', 'kubejs:basic_conveyor_belt',
			'kubejs:composite_alloy_plate', 'kubejs:composite_alloy_plate'
		]]
	]
	FACTORIES.forEach(function (f) {
		var output = 'mekanism:' + f[0]
		var corner = (typeof f[2] === 'string') ? [f[2], f[2], f[2], f[2]] : f[2]
		// 第 4 项可选：左中/右中两格的材料。默认仍是铁锭×2，只有提纯工厂定制。
		var sides = f[3] || ['#c:ingots/iron', '#c:ingots/iron']
		event.remove({ id: 'mekanism:factory/basic/' + f[1] })
		event.remove({ output: output })
		event.shaped(output, [
			'ACB',
			'IPJ',
			'DCE'
		], {
			A: corner[0],
			B: corner[1],
			D: corner[2],
			E: corner[3],
			C: '#c:circuits/mv',
			I: sides[0],
			J: sides[1],
			P: CASING
		})
	})

	// --------------------------------------------------------
	// ②-2 高级工厂 5 台改造（2026-12-12 用户定稿，按《MEK基础工厂摆法模板.md》T2 档）
	//    原版 advanced 工厂统一 ACA/IPI/ACA：
	//        A = #mekanism:alloys/infused 灌注合金×4
	//        C = #c:circuits/advanced×2
	//        I = #c:ingots/osmium 锇锭×2
	//        P = 对应基础工厂（升级链）
	//    改造后沿用本包摆法骨架 ACB/IPJ/DCE，材料档位取 T2：
	//        A/B/D/E 四角 → 本包高级部件（按工厂类型差异化，避免互相顶掉）
	//        C 上下中     → #c:circuits/mv 高级电路芯片（本包统一标签，含 LTX t2）
	//        I/J 左右中   → mekanism:alloy_reinforced 强化合金（原版锭位）
	//        P 中心       → kubejs:elite_machine_casing 高级现代化机器外壳
	//    ⚠ 提纯与粉碎四角完全相同，提纯左右中必须保留 高级电动泵×2，
	//      否则两条配方材料全同会互相顶掉（与基础档提纯左右中用泵的道理一致）。
	//    ⚠ 化学氧化/压缩/注射/锯木/组合 五台高级工厂未动，仍是原版配方。
	// --------------------------------------------------------
	var ADV_CASING = 'kubejs:elite_machine_casing'   // 高级现代化机器外壳
	var ADV_ALLOY = 'mekanism:alloy_reinforced'      // 强化合金
	// 芯片走本包统一标签 #c:circuits/mv（含 LTX t2 高级电路芯片），见下方 C 键
	var ADVANCED_FACTORIES = [
		// [产物尾段, 图案类型(=原配方 id 尾段), 四角件, (可选)左右中]
		['advanced_crushing_factory', 'crushing', [
			'kubejs:advanced_conveyor_belt', 'kubejs:advanced_conveyor_belt',
			'kubejs:advanced_electric_piston', 'kubejs:advanced_electric_piston'
		]],
		['advanced_enriching_factory', 'enriching', [
			'kubejs:advanced_electric_pump', 'kubejs:advanced_electric_pump',
			'kubejs:advanced_electric_piston', 'kubejs:advanced_conveyor_belt'
		]],
		['advanced_smelting_factory', 'smelting', [
			'kubejs:advanced_conveyor_belt', 'kubejs:advanced_conveyor_belt',
			'kubejs:titanium_plate', 'kubejs:titanium_plate'
		]],
		['advanced_infusing_factory', 'infusing', [
			'kubejs:advanced_mechanical_arm', 'kubejs:advanced_electric_pump',
			'kubejs:advanced_conveyor_belt', 'mekanism:advanced_chemical_tank'
		]],
		['advanced_purifying_factory', 'purifying', [
			'kubejs:advanced_conveyor_belt', 'kubejs:advanced_conveyor_belt',
			'kubejs:advanced_electric_piston', 'kubejs:advanced_electric_piston'
		], ['kubejs:advanced_electric_pump', 'kubejs:advanced_electric_pump']]
	]
	var nAdvFactory = 0
	ADVANCED_FACTORIES.forEach(function (f) {
		var output = 'mekanism:' + f[0]
		var corner = f[2]
		// 左右中默认强化合金×2；提纯工厂定制为高级电动泵×2（与粉碎区分）
		var sides = f[3] || [ADV_ALLOY, ADV_ALLOY]
		event.remove({ id: 'mekanism:factory/advanced/' + f[1] })
		event.remove({ output: output })
		// 原版高级工厂是 mekanism:mek_data 类型，按原样重发，不改成 crafting_shaped
		event.custom({
			type: 'mekanism:mek_data',
			category: 'misc',
			key: {
				A: { item: corner[0] },
				B: { item: corner[1] },
				D: { item: corner[2] },
				E: { item: corner[3] },
				C: { tag: 'c:circuits/mv' },
				I: { item: sides[0] },
				J: { item: sides[1] },
				P: { item: ADV_CASING }
			},
			pattern: ['ACB', 'IPJ', 'DCE'],
			result: { count: 1, id: output }
		})
		nAdvFactory++
	})

	// --------------------------------------------------------
	// ③ 初代机器本体配方：id + 产物双保险删除
	// --------------------------------------------------------
	GEN1.forEach(function (id) {
		event.remove({ id: id })
		event.remove({ output: id })
	})

	// --------------------------------------------------------
	// ⑤ 热力发电机退役（2026-11-27 用户指定）：id + 产物双保险删除
	//    本包发电走 IE 柴油机 / MEK 燃气机等其他路线，热力发电机（焦炭+水）定位重复
	// --------------------------------------------------------
	event.remove({ id: 'mekanism:heat_generator' })
	event.remove({ output: 'mekanism:heat_generator' })

	// --------------------------------------------------------
	// ⑥ 加压反应室配方重排（2026-12-04 用户定稿）
	//    原版（data/mekanism/recipe/pressurized_reaction_chamber.json）：
	//        S A S     A = #mekanism:alloys/infused（灌注合金，保留）
	//        C P C     C = #c:circuits/basic（基础电路，保留）
	//        T # T     T = mekanism:basic_chemical_tank（基础化学品储罐，保留）
	//    用户改定三处：
	//        P 富集仓 mekanism:enrichment_chamber  → kubejs:modern_machine_casing
	//        # 动态储罐 mekanism:dynamic_tank      → kubejs:basic_electric_pump
	//        S 钢锭×2 #c:ingots/steel              → kubejs:basic_electric_piston ×2
	//    ⚠ 原配方是 mekanism:mek_data 类型，按原样重发，不改成 crafting_shaped
	// --------------------------------------------------------
	event.remove({ id: 'mekanism:pressurized_reaction_chamber' })
	event.remove({ output: 'mekanism:pressurized_reaction_chamber' })
	event.custom({
		type: 'mekanism:mek_data',
		category: 'misc',
		key: {
			'#': { item: 'kubejs:basic_electric_pump' },
			A: { tag: 'mekanism:alloys/infused' },
			C: { tag: 'c:circuits/basic' },
			P: { item: 'kubejs:modern_machine_casing' },
			S: { item: 'kubejs:basic_electric_piston' },
			T: { item: 'mekanism:basic_chemical_tank' }
		},
		pattern: ['SAS', 'CPC', 'T#T'],
		result: { count: 1, id: 'mekanism:pressurized_reaction_chamber' }
	})

	// --------------------------------------------------------
	// ⑦ 电解分离器 + 回旋式气液转化机（2026-12-04 用户定稿）
	// --------------------------------------------------------
	// 基础电解分离器原版： IRI / A#A / IRI
	//   I=铁锭×4 → 上排 B=传送带×2、下排 W=线束×2
	//   两个红石粉中的上中那个 → X=现代化机器外壳；下中 R=红石粉保留
	//   A=灌注合金×2、#=电解核心 原样保留
	event.remove({ id: 'mekanism:electrolytic_separator' })
	event.remove({ output: 'mekanism:electrolytic_separator' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			'#': { item: 'mekanism:electrolytic_core' },
			A: { tag: 'mekanism:alloys/infused' },
			B: { item: 'kubejs:basic_conveyor_belt' },
			R: { tag: 'c:dusts/redstone' },
			W: { item: 'unbound:wiring' },
			X: { item: 'kubejs:modern_machine_casing' }
		},
		pattern: ['BXB', 'A#A', 'WRW'],
		result: { count: 1, id: 'mekanism:electrolytic_separator' }
	})

	// 回旋式气液转化机原版： GCG / TE# / GCG
	//   G=廉价玻璃×4 → 上排 B=传送带×2、下排 P=电动泵×2
	//   #=基础流体储罐 → 现代化机器外壳（X 位移，仍占原 # 格）
	//   C=基础电路×2、E=能量核心、T=基础化学品储罐 全部原样保留
	event.remove({ id: 'mekanism:rotary_condensentrator' })
	event.remove({ output: 'mekanism:rotary_condensentrator' })
	event.custom({
		type: 'mekanism:mek_data',
		category: 'misc',
		key: {
			'#': { item: 'kubejs:modern_machine_casing' },
			C: { tag: 'c:circuits/basic' },
			E: { item: 'mekanism:energy_tablet' },
			P: { item: 'kubejs:basic_electric_pump' },
			T: { item: 'mekanism:basic_chemical_tank' },
			W: { item: 'kubejs:basic_conveyor_belt' }
		},
		pattern: ['WCW', 'TE#', 'PCP'],
		result: { count: 1, id: 'mekanism:rotary_condensentrator' }
	})

	console.info('[MEK改造] 钢外壳→现代化机器外壳 ' + nCasing + ' 条｜基础工厂换中心 9 条（提纯另定稿）｜高级工厂T2改造 ' + nAdvFactory + ' 条｜初代机器退役 9 台｜热力发电机配方已删｜加压反应室/电解分离器/气液转化机已重排')
})
