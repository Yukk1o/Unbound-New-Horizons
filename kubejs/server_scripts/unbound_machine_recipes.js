// ============================================================
// 机器方块配方总表（2026-12-10 用户定稿口径）
//
//   规则（用户明确）：
//     · 全部走【高级装配机】unbound:advanced_assembling + 液态焊锡
//     · 单方块机器：配方里必须出现【高级零件套】零件 + 【高级现代化机器外壳】+ ≥1 高级电路板
//     · 多方块结构主控：用高级零件套组装 + 通用钛机壳 / 钛机壳框架
//     · 线缆只用两种：超高压线圈（琥珀金 kubejs:uhv_coil）/ MEK 高级热导线
//     · 电路芯片统一 LTX 高级电路芯片 ltxi:t2_circuit
//     · 材料全部钛系 —— **不出现任何铌**（铌是本阶段毕业材料）
//
//   覆盖对象（此前全部无配方）：
//     建材  钛机壳框架 / 通用钛机壳
//     结构件 外隔热内置加热器（焦化机炉壁，陶瓷隔热垫 + 高强度导热合金锭）
//     新物品 涡轮风扇总成（蒸汽轮机转子核心件）
//     单方块 高级旋转冷凝器 / 基础内燃机 / 电极成型机 / 水冰熔水器
//     主控   化学反应釜（**LV 档**：四氟乙烯块 + 现代化复合材料板 + 基础零件套 + 基础电路芯片，
//            96 FE/t、不用高级外壳）/ 球形蒸汽储罐 / 聚光蒸汽塔 / 蒸汽轮机 / 焦化机 /
//            真空燃烧器 / 铝热还原炉 / 电子束熔炼炉 / 再生燃料电池 /
//            大型太阳能阵列 / 树木栽培场 / 船坞主控
//
//   ⚠ 高级装配机只有 9 个物品输入槽 → 每条配方最多 9 种物品，本表已逐条核对
//   ⚠ Rhino：forEach 回调里不能用 const，统一 var
//   ⚠ 只注册高级机版本（不复制到基础机）：这批都是高级/大型机器
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var FE = 352                     // 高级装配机 320 FE/t × 1.1（高精度）
	var S = 'kubejs:liquid_solder'   // 液态焊锡

	// ---- 钛系主材 ----
	var PLATE = 'kubejs:titanium_plate'
	var ROD = 'kubejs:titanium_rod'
	var RING = 'kubejs:titanium_ring'
	var BALL = 'kubejs:titanium_ball'
	var UHV = 'kubejs:uhv_coil'                                  // 超高压线圈（琥珀金）
	var HCAB = 'mekanism:advanced_thermodynamic_conductor'       // MEK 高级热导线
	var ECAB = 'mekanism:elite_thermodynamic_conductor'          // MEK 精英热导线
	var NI718 = 'kubejs:alloy_718_plate'                         // 沉淀硬化型镍基高温合金板
	var PTFE = 'kubejs:tetrafluoroethylene_sheet'                // 聚四氟乙烯片
	var CIRC = '#c:circuits/mv'                                 // LTX 高级电路芯片
	var ECASE = 'kubejs:elite_machine_casing'                    // 高级现代化机器外壳
	var TCASE = 'new_horizoncore:common_titanium_casing'         // 通用钛机壳
	var TFRAME = 'new_horizoncore:titanium_casing_frame'         // 钛机壳框架
	var AFRAME = 'new_horizoncore:poc_frame'                     // 通用航天级复合合金框架
	var ACASE = 'new_horizoncore:alloy_casing'                   // 通用航天级复合合金机壳
	var AERO_PLATE = 'unbound:hull_plate'                        // 航天级复合合金材料板
	var AERO_ROD = 'kubejs:aerospace_composite_rod'              // 航天级复合合金棒

	// ---- 高级零件套 ----
	var MOTOR = 'kubejs:advanced_electric_motor'
	var PISTON = 'kubejs:advanced_electric_piston'
	var PUMP = 'kubejs:advanced_electric_pump'
	var BELT = 'kubejs:advanced_conveyor_belt'
	var ARM = 'kubejs:advanced_mechanical_arm'
	var SENSOR = 'kubejs:advanced_sensor'
	var EMIT = 'kubejs:advanced_emitter'
	var FFG = 'kubejs:advanced_force_field_generator'           // 高级力场发生器
	var FAN = 'kubejs:turbine_fan'                               // 涡轮风扇总成

	// ---- 自研合金（2026-12-10）----
	var THERMAL = 'kubejs:hs_thermal_alloy_ingot'                // 高强度导热合金锭（铜基）
	var INSUL = 'kubejs:ceramic_insulator_pad'                   // 陶瓷隔热垫

	// ---- LV 档材料（化学反应釜这类低压机器用）----
	var TEFLON = 'kubejs:tetrafluoroethylene_block'              // 四氟乙烯块（聚四氟乙烯外壳）
	var COMP_PLATE = 'kubejs:composite_alloy_plate'              // 现代化多层复合合金材料板
	var T1CIRC = '#c:circuits/lv'                               // 基础电路芯片
	var BPUMP = 'kubejs:basic_electric_pump'                     // 基础电动泵
	var BARM = 'kubejs:basic_mechanical_arm'                     // 基础机械臂
	var BMOTOR = 'kubejs:basic_electric_motor'                   // 基础电动马达
	var BPISTON = 'kubejs:basic_electric_piston'                 // 基础电动活塞
	var HVCOIL = 'immersiveengineering:wirecoil_steel'           // 高压线圈（IE 物品版线圈）
	var MCASE = 'kubejs:modern_machine_casing'                   // 现代化机器外壳（LV 档机身）

	// ---- MEK 机器人 / 物流分类机专用材料（2026-12-12 用户定稿）----
	var ETAB = 'mekanism:energy_tablet'                          // MEK 能量板
	var REALLOY = 'mekanism:alloy_reinforced'                    // MEK 强化合金
	var OBSI = 'mekanism:ingot_refined_obsidian'                 // 强化黑曜石锭

	// MEK 机器人原配方是 mekanism:mek_data，下面的 shaped/shapeless 清理覆盖不到，按 id 显式删
	event.remove({ id: 'mekanism:robit' })
	event.remove({ id: 'mekanism:logistical_sorter' })

	// AE2 无线接收器原配方（jar 内 data/ae2/recipe/network/wireless_part.json，配方 id
	// 是 ae2:network/wireless_part 而不是 ae2:wireless_receiver），先按 id 显式删，
	// TABLE 里的新条目再按产出物清一遍，确保工作台原配方不留。
	event.remove({ id: 'ae2:network/wireless_part' })

	// AE 无线收发器 aewireless:wireless_transceiver（jar 内 data/aewireless/recipe/crafting/
	// wireless_transceiver.json），原工作台配方显式按 id 删，下面新条目再按产物清一遍。
	event.remove({ id: 'aewireless:crafting/wireless_transceiver' })

	// AE2 无线信号增幅器原配方（jar 内 data/ae2/recipe/network/wireless_booster.json）
	event.remove({ id: 'ae2:network/wireless_booster' })

	// [id, 产物, 数量, 时长t, 焊锡mB, [[物品,数量]...]]
	var TABLE = [
		// ── 建材 ───────────────────────────────────────────────────────────
		// 钛机壳框架：4 根钛棒焊成 2 个方框（棒做四边，焊锡收口）
		['titanium_casing_frame', 'new_horizoncore:titanium_casing_frame', 2, 120, 20,
			[[ROD, 8]]],

		// 通用钛机壳：4 块钛板包 1 个框架（用户指定 4 钛板 + 钛机壳框架）
		['common_titanium_casing', 'new_horizoncore:common_titanium_casing', 1, 140, 20,
			[[PLATE, 4], [TFRAME, 1]]],

		// 通用航天级复合合金框架（poc_frame）：4 板 + 4 棒焊成 2 个方框
		//   2026-12-10 二轮补：此前该方块只注册没配方，却是所有航天级结构件的主材
		['poc_frame', 'new_horizoncore:poc_frame', 2, 160, 30,
			[[AERO_PLATE, 4], [AERO_ROD, 4]]],

		// 通用航天级复合合金机壳：4 航天板包 1 个框架（与通用钛机壳同工序）
		['alloy_casing', 'new_horizoncore:alloy_casing', 1, 180, 30,
			[[AERO_PLATE, 4], [AFRAME, 1]]],

		// 精英高端机器外壳（2026-12-12 用户指定）：上层 718 沉淀硬化镍基合金、下层四氟乙烯
		//   6 沉淀镍基板 + 1 钛机壳框架 + 4 聚四氟乙烯片 + 2 MEK 精英热导线，60mB 焊锡
		['elite_high_casing', 'new_horizoncore:elite_high_casing', 1, 260, 60,
			[[NI718, 6], [TFRAME, 1], [PTFE, 4], [ECAB, 2]]],

		// ── 新物品 ─────────────────────────────────────────────────────────
		// 涡轮风扇总成：双面钛环夹叶轮，滚珠做轴承，线圈做磁悬浮感应环
		['turbine_fan', 'kubejs:turbine_fan', 1, 160, 20,
			[[PLATE, 2], [RING, 2], [BALL, 4], [UHV, 2]]],

		// ── 单方块机器（必须：零件 + 高级外壳 + 高级电路板）──────────────────
		// 高级旋转冷凝器：双外壳夹 4 板，泵走气液两路，机械臂换向
		['advanced_rotary_condenser', 'unbound:advanced_rotary_condenser', 1, 220, 40,
			[[ECASE, 1], [PLATE, 4], [PUMP, 2], [ARM, 1], [UHV, 2], [CIRC, 2]]],

		// 基础内燃机（2026-12-12 用户定稿）：整机只用基础件——现代化机器外壳 +
		//   现代化复合材料板 + 基础电动活塞×2 + 基础马达 + 高压线圈（IE）+ 基础电路芯片
		//   高级装配机版本保留，另在文件末尾追加基础装配机版本（同料）
		['basic_combustion_engine', 'new_horizoncore:basic_combustion_engine', 1, 180, 30,
			[[MCASE, 1], [COMP_PLATE, 4], [BPISTON, 2], [BMOTOR, 1], [HVCOIL, 1], [T1CIRC, 1]], 96],

		// 电极成型机（单方块压机）：双活塞对压 + 机械臂送模
		['electrode_press', 'new_horizoncore:electrode_press', 1, 160, 30,
			[[ECASE, 1], [PLATE, 4], [PISTON, 2], [ARM, 1], [UHV, 2], [CIRC, 1]]],

		// 水冰熔水器（单方块）：双泵抽送 + 钛环加热套
		['ice_melter', 'new_horizoncore:ice_melter', 1, 160, 30,
			[[ECASE, 1], [PLATE, 4], [PUMP, 2], [RING, 2], [UHV, 2], [CIRC, 1]]],

		// ── 高级系列单方块（2026-12-11 用户定稿，高级现代化机器外壳机身）──────
		// 高级激光切割器：双发射器 + 传感器聚焦（基础激光雕刻机配方全量镜像）
		['advanced_laser_cutter', 'new_horizoncore:advanced_laser_cutter', 1, 240, 40,
			[[ECASE, 1], [PLATE, 4], [EMIT, 2], [SENSOR, 1], [UHV, 1], [CIRC, 2]]],

		// 高级车床：双马达主轴 + 机械臂送料（新电路板流程牵拉/拉长配方）
		['advanced_lathe', 'new_horizoncore:advanced_lathe', 1, 220, 40,
			[[ECASE, 1], [PLATE, 4], [MOTOR, 2], [ARM, 1], [UHV, 1], [CIRC, 1]]],

		// 高级冲压机：双活塞对压 + 机械臂换模（基础通用冲压机配方全量镜像，带模具槽）
		['advanced_press', 'new_horizoncore:advanced_press', 1, 220, 40,
			[[ECASE, 1], [PLATE, 4], [PISTON, 2], [ARM, 1], [UHV, 2], [CIRC, 1]]],

		// ── 基础系列单方块（2026-12-11 用户定稿，现代化机器外壳机身，LV 档）──
		// 基础激光切割机：泵走液路 + 马达驱动（MMCR 激光雕刻机池原样镜像）
		['basic_laser_cutter', 'new_horizoncore:basic_laser_cutter', 1, 200, 20,
			[[MCASE, 1], [COMP_PLATE, 4], [BPUMP, 1], [BMOTOR, 1], [BARM, 1], [T1CIRC, 2]], 96],

		// 2026-12-11 用户定稿：基础车床 / 基础冲压机 / 基础电弧炉 改工作台合成（见下方 SHAPED 段），
		// 不再走高级装配机、不带液态焊锡。

		// 高级电弧炉：高级外壳机身 + 泵/传感器/超高压线圈（以高级同级机器为模板）
		['advanced_arc_furnace', 'new_horizoncore:advanced_arc_furnace', 1, 240, 40,
			[[ECASE, 1], [PLATE, 4], [MOTOR, 1], [PUMP, 1], [SENSOR, 1], [UHV, 2], [CIRC, 2]]],

		// 高级流体固化机：双泵走流体/化学品双路 + 2 传送带换模（配方与基础固化机一致）
		['advanced_fluid_solidifier', 'new_horizoncore:advanced_fluid_solidifier', 1, 220, 40,
			[[ECASE, 1], [PLATE, 4], [PUMP, 2], [BELT, 2], [UHV, 1], [CIRC, 1]]],

		// 高级电解分离器：双泵走流体/化学品双路 + 双传感器稳流 + 超高压线圈电极
		['advanced_electrolyzer', 'new_horizoncore:advanced_electrolyzer', 1, 260, 60,
			[[ECASE, 1], [PLATE, 4], [PUMP, 2], [SENSOR, 2], [UHV, 2], [CIRC, 2]]],

		// 高级化学氧化机：八种高级部件各一、不重复——外壳/钛板/电动泵/马达/机械臂/传感器/超高压线圈/电路芯片
		['advanced_chemical_oxidizer', 'new_horizoncore:advanced_chemical_oxidizer', 1, 260, 60,
			[[ECASE, 1], [PLATE, 4], [PUMP, 1], [MOTOR, 1], [ARM, 1], [SENSOR, 1], [UHV, 1], [CIRC, 1]]],

		// 高级化学加压室：八种高级部件各一、不重复——外壳/钛板/电动泵/马达/电动活塞(加压)/传感器/超高压线圈/电路芯片
		['advanced_pressurized_chamber', 'new_horizoncore:advanced_pressurized_chamber', 1, 260, 60,
			[[ECASE, 1], [PLATE, 4], [PUMP, 1], [MOTOR, 1], [PISTON, 1], [SENSOR, 1], [UHV, 1], [CIRC, 1]]],

		// 真空燃气轮机：高级外壳 + 蒸汽涡轮同款转子 + 防爆玻璃观察窗 + 高级部件各一
		['vacuum_gas_turbine', 'new_horizoncore:vacuum_gas_turbine', 1, 280, 70,
			[[ECASE, 1], [PLATE, 4], ['new_horizoncore:csp_rotor', 1], ['new_horizoncore:blast_glass', 2], [MOTOR, 1], [PUMP, 1], [SENSOR, 1], [UHV, 1], [CIRC, 1]]],

		// ── 多方块主控 ─────────────────────────────────────────────────────
		// 化学反应釜（3×3×3）：**LV 档机器**（2026-12-10 用户修正）——
		// 外壳直接是四氟乙烯块（它的结构壳本来就是聚四氟乙烯），配现代化复合材料板 +
		// 基础零件套 + 基础电路芯片，不用高级机器外壳、不用超高压线圈
		['chemical_reactor', 'new_horizoncore:chemical_reactor', 1, 160, 20,
			[[TEFLON, 4], [COMP_PLATE, 4], [BPUMP, 2], [BARM, 1], [BMOTOR, 1], [T1CIRC, 2]], 96],

		// 球形蒸汽储罐（7×7×10）：钛壳球罐 + 合金框架底座，压力传感 + 大流量热导线
		['csp_tank', 'new_horizoncore:csp_tank', 1, 300, 80,
			[[ECASE, 1], [TCASE, 4], [AFRAME, 4], [PLATE, 6], [PUMP, 1], [SENSOR, 1], [CIRC, 1], [HCAB, 4]]],

		// 聚光蒸汽塔（15×15×9）：定日镜场追踪 + 塔身换热，传感器/机械臂都要
		['csp_tower', 'new_horizoncore:csp_tower', 1, 420, 120,
			[[ECASE, 1], [TCASE, 6], [TFRAME, 4], [PLATE, 8], [ARM, 2], [PUMP, 2], [SENSOR, 1], [CIRC, 3], [UHV, 4]]],

		// 蒸汽轮机（13×7×6）：中间风扇总成 + 合金框架箍，双马达调阀
		['csp_turbine', 'new_horizoncore:csp_turbine', 1, 400, 100,
			[[ECASE, 1], [TCASE, 4], [AFRAME, 4], [PLATE, 8], [FAN, 1], [MOTOR, 2], [CIRC, 2], [UHV, 4]]],

		// 焦化机（9×7×6）：纯电加热筒体，加热丝用高级热导线通长绕
		['coking_unit', 'new_horizoncore:coking_unit', 1, 360, 80,
			[[ECASE, 1], [ACASE, 4], [AFRAME, 2], [PLATE, 6], [ARM, 2], [CIRC, 2], [HCAB, 6]]],

		// 真空燃烧器（6×3×5）：纯氧气路密闭，双泵抽送 + 热导线导热
		['vacuum_combustor', 'new_horizoncore:vacuum_combustor', 1, 300, 60,
			[[ECASE, 1], [TCASE, 2], [AFRAME, 4], [PLATE, 4], [PUMP, 2], [CIRC, 2], [HCAB, 4]]],

		// 铝热还原炉（9×9×9）：发射器做点火头，机械臂开合盖板
		['aluminothermic_reactor', 'new_horizoncore:aluminothermic_reactor', 1, 400, 100,
			[[ECASE, 1], [TCASE, 4], [TFRAME, 4], [PLATE, 8], [EMIT, 2], [ARM, 2], [CIRC, 2], [UHV, 4]]],

		// 电子束熔炼炉（9×9×10）：四支电子枪 = 4 发射器，真空泵组 4 台
		['electron_beam_melter', 'new_horizoncore:electron_beam_melter', 1, 460, 120,
			[[ECASE, 1], [TCASE, 4], [TFRAME, 4], [PLATE, 8], [EMIT, 4], [PUMP, 4], [CIRC, 3], [UHV, 6]]],

		// 再生燃料电池（5×11×5）：电堆环 + 两端气路，大电流走热导线
		['regen_fuel_cell', 'new_horizoncore:regen_fuel_cell', 6, 340, 80,
			[[ECASE, 1], [TCASE, 4], [TFRAME, 4], [PLATE, 6], [PUMP, 2], [HCAB, 6]]],

		// 大型太阳能阵列（9×9×3）：收拢转轴 + 光伏单元，靠传感器追光
		['solar_array', 'new_horizoncore:solar_array', 1, 320, 80,
			[[ECASE, 1], [TCASE, 4], [PLATE, 6], [SENSOR, 2], [CIRC, 2], [UHV, 4], [HCAB, 4]]],

		// 树木栽培场（7×16×8）：两条水培槽 + 两条灯轨，泵水 + 补光控制
		['tree_cultivation_yard', 'new_horizoncore:tree_cultivation_yard', 1, 380, 80,
			[[ECASE, 1], [TCASE, 4], [TFRAME, 2], [PLATE, 6], [PUMP, 2], [SENSOR, 2], [CIRC, 1], [HCAB, 4]]],

		// 生物科技园艺机（2026-12-12 用户定稿）：四路高级电路控温控光 + 四条水培槽 +
		//   四组高热光照器 + 钛玻璃观察窗，整机压在一个高级现代化机器外壳里
		['digital_garden', 'ltxi:digital_garden', 1, 320, 120,
			[[CIRC, 4], [ECASE, 1], ['ltxi:titanium_glass', 4], ['new_horizoncore:hydroponic_trough', 4], ['new_horizoncore:grow_light', 4]]],

		// 船坞主控：机械臂 + 传送带成套（装卸无人机/货物）
		['drone_dock_controller', 'unbound:drone_dock_controller', 1, 400, 100,
			[[ECASE, 1], [TCASE, 4], [PLATE, 6], [ARM, 2], [BELT, 2], [SENSOR, 2], [CIRC, 3], [UHV, 4]]],

		// 月球基地核心舱主控（19×13×19 球形）：高级外壳 + 钛机壳/框架 + 防爆玻璃穹顶 +
		//   双氧路与燃料泵 + 环境传感器 + MV 热导线；配 2 流体进口 + 2 MV 电源口
		['lunar_habitat_core', 'new_horizoncore:lunar_habitat_core', 1, 480, 120,
			[[ECASE, 1], [TCASE, 6], [AFRAME, 4], ['new_horizoncore:blast_glass', 6], [PLATE, 8], [PUMP, 4], [SENSOR, 2], [CIRC, 4], [UHV, 4]]],

		// 月球基地走廊主控（4×5×24 长廊）：同一套维生内核，规模缩减
		['lunar_corridor', 'new_horizoncore:lunar_corridor', 1, 360, 80,
			[[ECASE, 1], [TCASE, 4], ['new_horizoncore:blast_glass', 4], [PLATE, 6], [PUMP, 2], [SENSOR, 2], [CIRC, 3], [HCAB, 4]]],

		// MEK 机器人（2026-12-12 用户定稿）：2 能量板 + 4 强化合金 + 6 强化黑曜石锭 +
		//   2 传送带（高级传送带）+ 1 高级发射器 + 1 高级传感器 + 4 高级电路芯片 +
		//   1 钛框架（钛机壳框架）+ 1 高级力场发生器 + 1B 液态焊锡
		['robit', 'mekanism:robit', 1, 480, 1000,
			[[ETAB, 2], [REALLOY, 4], [OBSI, 6], [BELT, 2], [EMIT, 1], [SENSOR, 1], [CIRC, 4], [TFRAME, 1], [FFG, 1]]],

		// MEK 物流分类机（2026-12-12 用户定稿）：2 高级电动马达 + 2 高级电动活塞 +
		//   1 高级传送带 + 2 高级电路芯片 + 8 强化黑曜石锭。
		//   ⚠ 用户未指定焊锡量，按高级装配机最低可运行量填 200mB（0.2B），要改说一声。
		['logistical_sorter', 'mekanism:logistical_sorter', 1, 240, 200,
			[[MOTOR, 2], [PISTON, 2], [BELT, 1], [CIRC, 2], [OBSI, 8]]],

		// 数字型采矿机（2026-12-12 用户定稿）：4 高级现代化机器外壳 + 2 传送核心 +
		//   4 高级电路芯片（#c:circuits/mv，含 LTX 高级电路芯片）+ 1 机器人 + 2 物流分类机 +
		//   4 高级传送带 + 2 高级机械臂 + 2 高级力场发生器 + 3B 液态焊锡
		['digital_miner', 'mekanism:digital_miner', 1, 600, 3000,
			[[ECASE, 4], ['mekanism:teleportation_core', 2], [CIRC, 4], ['mekanism:robit', 1], ['mekanism:logistical_sorter', 2], [BELT, 4], [ARM, 2], [FFG, 2]]],

		// 外隔热内置加热器（焦化机炉壁，一次 4 块）：
		//   ｜外｜ 陶瓷隔热垫 → ｜芯｜ 高强度导热合金锭做发热骨架 → 高级热导线绕丝 → 钛板外壳
		//   导热合金是"发热体 + 均温"那一层，隔热垫朝外挡热，热导线负责把电送进芯里
		['insulated_heater', 'new_horizoncore:insulated_heater', 6, 260, 60,
			[[PLATE, 4], [THERMAL, 4], [INSUL, 4], [HCAB, 2]]],

		// AE2 无线接收器（2026-12-12 用户定稿）：1 福鲁克伊斯珍珠 + 1 高级发射器 kubejs:advanced_emitter
		//   + 4 沉淀硬化镍基板 + 2 精英芯片处理核心 + 150mB 液态焊锡
		['ae2_wireless_receiver', 'ae2:wireless_receiver', 1, 400, 150,
			[['ae2:fluix_pearl', 1], ['kubejs:advanced_emitter', 1], [NI718, 4], ['unbound:elite_chip_core', 2]]],

		// AE 无线收发器 aewireless:wireless_transceiver（2026-12-12 用户定稿）：
		//   1 精英高端机器外壳 + 2 无线接收器 + 2 高级力场发生器 + 2 高级传感器 +
		//   1 无线信号增幅器 + 1000mB 液态焊锡
		['ae_wireless_transceiver', 'aewireless:wireless_transceiver', 1, 480, 1000,
			[['new_horizoncore:elite_high_casing', 1], ['ae2:wireless_receiver', 2], [FFG, 2], [SENSOR, 2], ['ae2:wireless_booster', 1]]],

		// AE2 无线信号增幅器（2026-12-12 用户定稿，高级装配机）：
		//   1 精英芯片处理核心 + 4 沉淀硬化镍基板 + 1 高级传感器 + 1 高级发射器 +
		//   4 强化合金 + 150mB 液态焊锡（焊锡量未指定，按无线接收器同档）
		['ae2_wireless_booster', 'ae2:wireless_booster', 1, 320, 150,
			[['unbound:elite_chip_core', 1], [NI718, 4], [SENSOR, 1], [EMIT, 1], [REALLOY, 4]]],

		// ── 2026-12-14 补：注册了但一直无本体配方的机器 ──────────────────
		// 高级灌装机：双泵走流体/化学品双路 + 传感器计量 + 传送带进出瓶（对齐高级固化机档）
		['advanced_filling_machine', 'new_horizoncore:advanced_filling_machine', 1, 240, 40,
			[[ECASE, 1], [PLATE, 4], [PUMP, 2], [BELT, 2], [SENSOR, 1], [CIRC, 1], [UHV, 1]]],

		// 氧气场发生器：高级外壳 + 双泵氧路 + 双传感器环境监控 + 发射器布场 + 力场发生器
		['oxygen_field_generator', 'new_horizoncore:oxygen_field_generator', 1, 280, 60,
			[[ECASE, 1], [PLATE, 4], [PUMP, 2], [SENSOR, 2], [EMIT, 1], [FFG, 1], [CIRC, 2], [UHV, 2]]]
	]

	var failed = []
	var done = 0

	TABLE.forEach(function (row) {
		var rid = row[0], out = row[1], n = row[2], time = row[3], solder = row[4], items = row[5]
		var fe = row[6] || FE          // 第 7 位可选：该条单独指定 FE/t（LV 档机器给低值）
		try {
			if (items.length > 9) {
				throw '物品种类 ' + items.length + ' > 9（超出高级装配机槽位）'
			}
			event.remove({ type: 'unbound:advanced_assembling', output: out })
			event.remove({ type: 'minecraft:crafting_shaped', output: out })
			event.remove({ type: 'minecraft:crafting_shapeless', output: out })

			event.custom({
				type: 'unbound:advanced_assembling',
				duration: time,
				priority: 0,
				inputs: {
					item: items.map(function (it) {
						return { content: it[0].charAt(0) === '#' ? { tag: String(it[0]).substring(1), count: it[1] } : { item: it[0], count: it[1] } }
					}),
					fluid: [{ content: { fluid: S, amount: solder } }],
					forge_energy: [{ content: fe, perTick: true }]
				},
				outputs: {
					item: [{ content: { item: out, count: n } }]
				}
			}).id('unbound:advanced_assembling/' + rid)

			done++
		} catch (e) {
			failed.push(rid + ' :: ' + e)
		}
	})

	console.info('[机器配方] 高级装配机 ' + done + '/' + TABLE.length +
		' 条（钛系材料 + 高级零件套 + LTX 高级电路芯片，焊锡 20~120mB）')
	if (failed.length) console.error('[机器配方] 失败：' + failed.join(' | '))

	// ── LTX 园艺机：删掉 LTX 自带的组装器（fabricating）配方 ──────────────
	//   jar 原文 data/ltxi/recipe/fabricating/digital_garden.json
	//   （t4_circuit×1 + 钛锭×8 + 聚合物锭×8 + 钛齿轮×2 + 板岩钢齿轮×1 + 钛玻璃×16）
	//   改为本表上面的高级装配机版本；id 与 type 双保险，另清一遍老装配机配方
	event.remove({ id: 'ltxi:fabricating/digital_garden' })
	event.remove({ type: 'ltxi:fabricating', output: 'ltxi:digital_garden' })
	event.remove({ type: 'ltxi:assembling', output: 'ltxi:digital_garden' })

	// ── 基础系列 · 工作台合成（2026-12-11 用户定稿：机器本身的配方改工作台，不要流体）──
	//   材料与原高级装配机版一致（去掉液态焊锡），3×3 摆放区分三台机器：
	//   冲压机 = 上下双马达对压 / 车床 = 左右双马达主轴 / 电弧炉 = 陶瓷隔热腔夹芯。
	//   ⚠ 电弧炉原 11 件（板×4+隔热×2+电路×2+马达×2+外壳）塞不进 3×3，
	//     现代化复合板 4→2 保住隔热腔×2 与双电路的机器特征。
	event.remove({ type: 'unbound:advanced_assembling', output: 'new_horizoncore:basic_press' })
	event.remove({ type: 'unbound:advanced_assembling', output: 'new_horizoncore:basic_lathe' })
	event.remove({ type: 'unbound:advanced_assembling', output: 'new_horizoncore:basic_arc_furnace' })

	event.shaped('new_horizoncore:basic_press', ['CMC', 'AXT', 'CMC'], {
		C: COMP_PLATE, M: BMOTOR, A: BARM, X: MCASE, T: T1CIRC
	}).id('kubejs:machine_bench/basic_press')

	event.shaped('new_horizoncore:basic_lathe', ['CAC', 'MXM', 'CTC'], {
		C: COMP_PLATE, A: BARM, M: BMOTOR, X: MCASE, T: T1CIRC
	}).id('kubejs:machine_bench/basic_lathe')

	event.shaped('new_horizoncore:basic_arc_furnace', ['IMI', 'CXC', 'TMT'], {
		I: INSUL, M: BMOTOR, C: COMP_PLATE, X: MCASE, T: T1CIRC
	}).id('kubejs:machine_bench/basic_arc_furnace')

	// 2026-12-14 补：基础灌装机（LV 档，对齐上面三台基础机，工作台合成无焊锡）
	//   中心现代化外壳 + 四角复合板×4 + 上下基础泵×2（流体/化学品双路）
	//   + 左右基础电路芯片×2。高级灌装机走上面 TABLE 的高级装配机版本，两者不冲突。
	event.shaped('new_horizoncore:basic_filling_machine', ['PBP', 'CMC', 'PBP'], {
		P: COMP_PLATE, B: BPUMP, C: T1CIRC, M: MCASE
	}).id('kubejs:machine_bench/basic_filling_machine')

	console.info('[机器配方] 基础车床/冲压机/电弧炉/灌装机 → 工作台合成（无焊锡）')

	// ── 基础内燃机 · 基础装配机版本（2026-12-12 用户定稿）─────────────────
	//   与 TABLE 中保留的高级装配机版本【同料】：现代化机器外壳 + 现代化复合材料板×4 +
	//   基础电动活塞×2 + 基础电动马达 + 高压线圈（IE）+ 基础电路芯片（#c:circuits/lv）。
	//   TABLE 循环只清高级装配机/工作台同名配方，不会碰本条；两条并存，机器本体不变。
	event.custom({
		type: 'unbound:assembling',
		duration: 180,
		priority: 0,
		inputs: {
			item: [
				{ content: { item: MCASE, count: 1 } },
				{ content: { item: COMP_PLATE, count: 4 } },
				{ content: { item: BPISTON, count: 2 } },
				{ content: { item: BMOTOR, count: 1 } },
				{ content: { item: HVCOIL, count: 1 } },
				{ content: { tag: 'c:circuits/lv', count: 1 } }
			],
			fluid: [{ content: { fluid: S, amount: 30 } }],
			forge_energy: [{ content: 96, perTick: true }]
		},
		outputs: {
			item: [{ content: { item: 'new_horizoncore:basic_combustion_engine', count: 1 } }]
		}
	}).id('unbound:assembling/basic_combustion_engine')

	console.info('[机器配方] 基础内燃机：高级装配机配方保留 + 基础装配机配方新增（均为基础件）')
})
