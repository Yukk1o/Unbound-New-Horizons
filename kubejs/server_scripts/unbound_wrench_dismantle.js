// ============================================================
//  UNBOUND 扳手拆卸权限系统（2026-12-12 用户定稿）
//  ─────────────────────────────────────────────────────────────
//  核心规则：
//   · 所有机器方块必须用【对应或更高级】的扳手才能拆；用镐子/徒手/低级扳手
//     → 完全挖不动（基岩式：Tool 速度 0，进度条纹丝不动，无红字无撤回）
//   · 扳手不能用来挖矿：手持扳手挖任何非授权方块 → 同样基岩式完全挖不动
//   · 四级累进兼容：铜 ⊂ 钢 ⊂ 复合 ⊂ 钛，钛通吃全部
//   · 下蹲 + 右键（任意扳手）：改变机器方块朝向
//
//  扳手等级：
//    1 铜机械扳手        new_horizoncore:copper_wrench
//    2 钢机械扳手        new_horizoncore:steel_wrench
//    3 现代化复合材料合金机械扳手 new_horizoncore:composite_alloy_wrench
//    4 钛扳手            new_horizoncore:titanium_wrench
//
//  等级映射（方块 id → 所需扳手等级）由下方 prefixOf / exactOf / 特判函数给出。
//  修改分级只需改这个文件，重启或 /reload 生效（server script）。
// ============================================================

// 扳手 id → 等级
var WRENCH_TIER = {
	'new_horizoncore:copper_wrench': 1,
	'new_horizoncore:steel_wrench': 2,
	'new_horizoncore:composite_alloy_wrench': 3,
	'new_horizoncore:titanium_wrench': 4
}

// ── 精确清单：铜级（1）──────────────────────────────────────
// IE 基础多方块（焦炉砖 / 高炉砖 + 主控）；EIO 半自磨机；EU 熔炉发电机；
// EIO 虚空框架；EU 机器方块
var COPPER_EXACT = [
	'immersiveengineering:cokebrick',
	'immersiveengineering:coke_oven',
	'immersiveengineering:blastbrick',
	'immersiveengineering:blast_furnace',
	'enderio:sag_mill',
	'excessive_utilities:furnace_generator',
	'enderio:void_chassis',
	'excessive_utilities:machine_block'
]

// ── 精确清单：钢级（2）──────────────────────────────────────
// EIO 全系机器（enderio + enderio_evolution，排除玻璃/合金块/装饰）
// IE 全系多方块机器 + 机器设备（工程师块、连接器、传送带、储罐等）
// 基础机身外壳（kubejs:plate_roller_casing）
var STEEL_EXACT = [
	'immersiveengineering:blastbrick_reinforced',  // 强化高炉砖（用户指定钢级）
	'kubejs:plate_roller_casing',
	// —— Ender IO 机器 ——
	'enderio:alloy_smelter','enderio:sag_mill','enderio:crafter','enderio:enchanter',
	'enderio:fluid_tank','enderio:pressurized_fluid_tank','enderio:powered_spawner',
	'enderio:stirling_generator','enderio:soul_engine','enderio:vat','enderio:drain',
	'enderio:conduit','enderio:wired_charger','enderio:wireless_charger',
	'enderio:wireless_charger_antenna','enderio:wireless_charger_antenna_advanced',
	'enderio:vacuum_chest','enderio:impulse_hopper','enderio:xp_vacuum','enderio:xp_obelisk',
	'enderio:attractor_obelisk','enderio:aversion_obelisk','enderio:inhibitor_obelisk',
	'enderio:relocator_obelisk','enderio:weather_obelisk','enderio:block_detector',
	'enderio:slice_and_splice','enderio:soul_binder','enderio:painting_machine',
	'enderio:farming_station','enderio:basic_capacitor_bank','enderio:advanced_capacitor_bank',
	'enderio:vibrant_capacitor_bank','enderio:creative_power','enderio:ensouled_chassis',
	'enderio:void_chassis','enderio:energetic_photovoltaic_module',
	'enderio:pulsating_photovoltaic_module','enderio:vibrant_photovoltaic_module',
	// —— Ender IO Evolution 机器 ——
	'enderio_evolution:basic_alloy_smelter','enderio_evolution:basic_sag_mill',
	'enderio_evolution:basic_slicer','enderio_evolution:basic_soul_binder',
	'enderio_evolution:basic_vat','enderio_evolution:basic_powered_spawner',
	'enderio_evolution:basic_infinity_generator','enderio_evolution:simple_stirling_generator',
	'enderio_evolution:simple_machine_frame',
	'enderio_evolution:crystalline_alloy_smelter','enderio_evolution:crystalline_alloy_sag_mill',
	'enderio_evolution:crystalline_alloy_slicer','enderio_evolution:crystalline_alloy_soul_binder',
	'enderio_evolution:crystalline_alloy_vat','enderio_evolution:crystalline_alloy_powered_spawner',
	'enderio_evolution:crystalline_capacitor_bank','enderio_evolution:crystalline_infinity_generator',
	'enderio_evolution:melodic_alloy_smelter','enderio_evolution:melodic_alloy_sag_mill',
	'enderio_evolution:melodic_alloy_slicer','enderio_evolution:melodic_alloy_soul_binder',
	'enderio_evolution:melodic_alloy_vat','enderio_evolution:melodic_alloy_powered_spawner',
	'enderio_evolution:melodic_capacitor_bank',
	'enderio_evolution:stellar_alloy_smelter','enderio_evolution:stellar_alloy_sag_mill',
	'enderio_evolution:stellar_alloy_slicer','enderio_evolution:stellar_alloy_soul_binder',
	'enderio_evolution:stellar_alloy_vat','enderio_evolution:stellar_alloy_powered_spawner',
	'enderio_evolution:stellar_capacitor_bank','enderio_evolution:stellar_infinity_generator',
	'enderio_evolution:vivid_alloy_smelter','enderio_evolution:vivid_alloy_sag_mill',
	'enderio_evolution:vivid_alloy_slicer','enderio_evolution:vivid_alloy_soul_binder',
	'enderio_evolution:vivid_alloy_vat','enderio_evolution:vivid_alloy_powered_spawner',
	'enderio_evolution:eternal_creative_power',
	// —— Immersive Engineering 机器（多方块主控 + 单方块设备 + 工程块） ——
	'immersiveengineering:coke_oven','immersiveengineering:blast_furnace',
	'immersiveengineering:advanced_blast_furnace','immersiveengineering:alloy_smelter',
	'immersiveengineering:arc_furnace','immersiveengineering:assembler',
	'immersiveengineering:auto_workbench','immersiveengineering:bottling_machine',
	'immersiveengineering:breaker_switch','immersiveengineering:bucket_wheel',
	'immersiveengineering:charging_station','immersiveengineering:cloche',
	'immersiveengineering:crusher','immersiveengineering:current_transformer',
	'immersiveengineering:diesel_generator','immersiveengineering:dynamo',
	'immersiveengineering:electromagnet','immersiveengineering:excavator',
	'immersiveengineering:fermenter','immersiveengineering:floodlight',
	'immersiveengineering:fluid_pipe','immersiveengineering:fluid_placer',
	'immersiveengineering:fluid_pump','immersiveengineering:fluid_sorter',
	'immersiveengineering:furnace_heater','immersiveengineering:generator',
	'immersiveengineering:hatch','immersiveengineering:item_batcher',
	'immersiveengineering:lightning_rod','immersiveengineering:logic_unit',
	'immersiveengineering:machine_interface','immersiveengineering:metal_barrel',
	'immersiveengineering:metal_press','immersiveengineering:mixer',
	'immersiveengineering:pipe_valve','immersiveengineering:radiator',
	'immersiveengineering:radio_tower','immersiveengineering:redstone_breaker',
	'immersiveengineering:redstone_state_cell','immersiveengineering:redstone_switchboard',
	'immersiveengineering:redstone_timer','immersiveengineering:refinery',
	'immersiveengineering:sample_drill','immersiveengineering:sawmill',
	'immersiveengineering:tank','immersiveengineering:transformer',
	'immersiveengineering:watermill','immersiveengineering:windmill',
	'immersiveengineering:workbench','immersiveengineering:circuit_table',
	'immersiveengineering:craftingtable','immersiveengineering:blueprint_shelf',
	'immersiveengineering:basic_engineering','immersiveengineering:light_engineering',
	'immersiveengineering:heavy_engineering','immersiveengineering:rs_engineering',
	'immersiveengineering:resonanz_engineering',
	'immersiveengineering:coil_lv','immersiveengineering:coil_mv','immersiveengineering:coil_hv',
	'immersiveengineering:capacitor_lv','immersiveengineering:capacitor_mv',
	'immersiveengineering:capacitor_hv','immersiveengineering:capacitor_creative',
	'immersiveengineering:connector_lv','immersiveengineering:connector_mv',
	'immersiveengineering:connector_hv','immersiveengineering:connector_lv_relay',
	'immersiveengineering:connector_mv_relay','immersiveengineering:connector_hv_relay',
	'immersiveengineering:connector_redstone','immersiveengineering:connector_bundled',
	'immersiveengineering:connector_probe','immersiveengineering:connector_structural',
	'immersiveengineering:conveyor_basic','immersiveengineering:conveyor_covered',
	'immersiveengineering:conveyor_dropper','immersiveengineering:conveyor_extract',
	'immersiveengineering:conveyor_splitter','immersiveengineering:conveyor_vertical'
]

// ── 精确清单：复合级（3）────────────────────────────────────
// 自建基础系列机器 / 多方块 / 接口 / 特殊发电机 / LTX
var COMPOSITE_EXACT = [
	// 自建基础系列机器 + 多方块
	'unbound:basic_assembler',
	'new_horizoncore:basic_laser_cutter',
	'new_horizoncore:basic_lathe',
	'new_horizoncore:basic_press',
	'new_horizoncore:basic_arc_furnace',
	'new_horizoncore:basic_combustion_engine',
	'new_horizoncore:chemical_reactor',
	'new_horizoncore:implosion_compressor',
	'new_horizoncore:htr',
	'new_horizoncore:htr_coil_mk1',
	'new_horizoncore:htr_coil_mk2',
	'new_horizoncore:htr_coil_mk3',
	'new_horizoncore:htr_coil_mk4',
	'new_horizoncore:htr_coil_mk5',
	// 基础流体固化机（无「高级」）
	'unbound:fluid_solidifier',
	// 多方块：四氟乙烯 / 高温加工反应炉相关部件
	'kubejs:tetrafluoroethylene_block',
	'kubejs:htr_casing',
	'kubejs:htr_core',
	'kubejs:htr_vent',
	// LTX 电路芯片装配机 + 电解离心机（用户定：归复合）
	'ltxi:assembler',
	'ltxi:electrocentrifuge',
	// 现代化机器外壳
	'kubejs:modern_machine_casing'
]

// ── 精确清单：钛级（4）──────────────────────────────────────
// 高级机器外壳 / 精英高端机器外壳
var TITANIUM_EXACT = [
	'kubejs:elite_machine_casing',
	'new_horizoncore:elite_high_casing',
	// 2026-12-14 修正：这两台真实命名空间是 unbound:（不是 new_horizoncore），
	// 此前因裸名拼接错误从未被扳手管理。用完整 id 登记为钛级(4)，钛扳手可破坏+改朝向。
	'unbound:advanced_assembler',
	'unbound:advanced_rotary_condenser'
]

// LV / MV 接口（复合级 LV，钛级 MV）
var LV_PORT = [
	'new_horizoncore:lv_chemical_port_in','new_horizoncore:lv_chemical_port_out',
	'new_horizoncore:lv_energy_port_in','new_horizoncore:lv_energy_port_out',
	'new_horizoncore:lv_fluid_port_in','new_horizoncore:lv_fluid_port_out',
	'new_horizoncore:lv_item_port_in','new_horizoncore:lv_item_port_out'
]
var MV_PORT = [
	'new_horizoncore:mv_chemical_port_in','new_horizoncore:mv_chemical_port_out',
	'new_horizoncore:mv_energy_port_in','new_horizoncore:mv_energy_port_out',
	'new_horizoncore:mv_fluid_port_in','new_horizoncore:mv_fluid_port_out',
	'new_horizoncore:mv_item_port_in','new_horizoncore:mv_item_port_out'
]

// ── 前缀规则：[命名空间:前缀, 等级] ─────────────────────────
// 用 startsWith 匹配，按顺序首个命中生效。
// 注意：EIO / IE 的装饰方块（彩玻璃、合金块、混凝土、矿石）绝不能误伤，
//       因此它们的机器走上面 STEEL_EXACT 精确清单，不使用前缀规则。
var PREFIX_RULES = [
	// MEK 高级/精英/终极工厂与机器 → 钛（4）
	['mekanism:advanced_', 4],
	['mekanism:elite_', 4],
	['mekanism:ultimate_', 4],
	// MEK 基础工厂 + 化学工厂/机器 → 复合（3）
	['mekanism:basic_', 3],
	['mekanism:chemical_', 3]
]

// ── 自建 new_horizoncore 机器分级 ───────────────────────────
// advanced_* 单方块机器 + 钛机壳多方块 → 钛（4）；其余基础 → 复合（3）
var NH_ADVANCED = [
	// 2026-12-14 修正：advanced_assembler / advanced_rotary_condenser 的真实 id 是
	// unbound: 命名空间（见 AdvancedAssemblerMachine.ID / AdvancedRotaryCondenserMachine.ID），
	// 原先放这里被裸名拼成 new_horizoncore:advanced_xxx，标签打在不存在方块上 → 两台机器
	// 从未被扳手管理。已改用 TITANIUM_EXACT 的完整 id 登记，见下方。
	'advanced_chemical_oxidizer','advanced_electrolyzer',
	'advanced_fluid_solidifier','advanced_pressurized_chamber',
	'advanced_laser_cutter','advanced_lathe','advanced_press','advanced_arc_furnace',
	// 2026-12-14 新增：灌注机高级款（钛级），前缀 advanced_ 自动命中 tierRequired=4
	'advanced_filling_machine'
]
// 钛机壳相关多方块设备及方块（用户定：归钛）
var NH_TITANIUM_SET = [
	'csp_tower','csp_tank','csp_turbine','csp_rotor','solar_array','solar_cell','solar_tracker',
	'regen_fuel_cell','rfc_cell','vacuum_combustor','vacuum_gas_turbine',
	'electron_beam_melter','aluminothermic_reactor','tree_cultivation_yard',
	'lunar_habitat_core','lunar_corridor','t1_substation','t1_substation_energy_in',
	't1_substation_energy_out','water_ice_harvester','electrode_press','ice_melter',
	'common_titanium_casing','titanium_casing_frame','alloy_casing',
	'regolith_brick','heliostat','receiver','blast_glass','insulated_heater',
	'copper_crucible','grow_light','hydroponic_trough',
	'dock_hull','dock_foundation','dock_rail','dock_pusher','dock_battery','dock_port',
	// 2026-12-14 补齐：此前漏分级的机器（tierRequired 曾返回 0，扳手完全管不到）
	'coking_unit',                          // 炼焦单元：钛机壳多方块 → 钛(4)
	'oxygen_field_generator',               // 氧气立场发生器：精英机壳 → 钛(4)
	'universal_indoor_fluid_port_in',       // 通用室内流体口：MV 外观钛机壳 → 钛(4)
	'universal_indoor_fluid_port_out',
	'universal_indoor_chemical_port_in',    // 通用室内化学品口：同上 → 钛(4)
	'universal_indoor_chemical_port_out'
]

// MEK 发电机：风力/太阳能/热力/燃气 → 复合（3）
var MEK_GEN_COMPOSITE = [
	'mekanismgenerators:wind_generator','mekanismgenerators:solar_generator',
	'mekanismgenerators:heat_generator','mekanismgenerators:gas_burning_generator'
]
// EU 爆炸/岩浆发电机 → 复合（3）
var EU_EXPLOSIVE_MAGMATIC = [
	'excessive_utilities:explosive_generator','excessive_utilities:magmatic_generator'
]
// LTX 机器全集（除电解离心机已列复合外）→ 钛（4）
var LTX_MACHINES = [
	'ltxi:assembler','ltxi:auto_fabricator','ltxi:fabricator','ltxi:chem_lab',
	'ltxi:digital_furnace','ltxi:digital_blast_furnace','ltxi:digital_smoker',
	'ltxi:digital_garden','ltxi:electrocentrifuge','ltxi:energy_cell_array',
	'ltxi:infinite_energy_cell_array','ltxi:equipment_upgrade_station',
	'ltxi:geo_synthesizer','ltxi:grinder','ltxi:mixer','ltxi:material_fusing_chamber',
	'ltxi:molecular_reconstructor','ltxi:arc_turret','ltxi:railgun_turret',
	'ltxi:rocket_turret'
]

// MEK 基础加工机器（无前缀）→ 复合（3）
var MEK_BASIC_MACHINES = [
	'mekanism:crusher','mekanism:enrichment_chamber','mekanism:metallurgic_infuser',
	'mekanism:purification_chamber','mekanism:energized_smelter','mekanism:precision_sawmill',
	'mekanism:painting_machine','mekanism:combiner','mekanism:osmium_compressor',
	'mekanism:chemical_crystallizer','mekanism:chemical_dissolution_chamber',
	'mekanism:chemical_infuser','mekanism:chemical_injection_chamber',
	'mekanism:chemical_oxidizer','mekanism:chemical_washer',
	'mekanism:electrolytic_separator','mekanism:rotary_condensentrator',
	'mekanism:pressure_disperser','mekanism:thermal_evaporation_controller',
	'mekanism:solar_neutron_activator','mekanism:isotopic_centrifuge',
	'mekanism:formulaic_assemblicator','mekanism:modification_station',
	'mekanism:qio_dashboard','mekanism:qio_drive_array','mekanism:qio_exporter',
	'mekanism:qio_importer','mekanism:qio_redstone_adapter',
	'mekanism:seismic_vibrator','mekanism:quantum_entangloporter'
]

// MEK 高级机器（无 advanced_ 前缀的顶层设备）→ 钛（4）
var MEK_ADVANCED_MACHINES = [
	'mekanism:antiprotonic_nucleosynthesizer','mekanism:digital_miner',
	'mekanism:dimensional_stabilizer','mekanism:laser','mekanism:laser_amplifier',
	'mekanism:laser_tractor_beam','mekanism:nutritional_liquifier',
	'mekanism:pigment_extractor','mekanism:pigment_mixer','mekanism:oredictionificator',
	'mekanism:fluidic_plenisher','mekanism:personal_barrel','mekanism:personal_chest',
	'mekanism:security_desk','mekanism:teleporter','mekanism:chargepad',
	'mekanism:logistical_sorter','mekanism:diversion_transporter',
	'mekanism:restrictive_transporter','mekanism:radioactive_waste_barrel'
]

// EU 其余发电机/机器 → 钛（4）（熔炉发电机/机器方块/爆炸/岩浆已单独定级）
var EU_TITANIUM_SET = [
	'excessive_utilities:crusher','excessive_utilities:culinary_generator',
	'excessive_utilities:death_generator','excessive_utilities:disenchantment_generator',
	'excessive_utilities:dragon_egg_mill','excessive_utilities:ender_generator',
	'excessive_utilities:fire_mill','excessive_utilities:frosty_generator',
	'excessive_utilities:halitosis_generator','excessive_utilities:heated_redstone_generator',
	'excessive_utilities:lava_mill','excessive_utilities:magic_infuser',
	'excessive_utilities:nether_star_generator','excessive_utilities:overclocked_generator',
	'excessive_utilities:pink_generator','excessive_utilities:potion_generator',
	'excessive_utilities:rainbow_generator','excessive_utilities:slimy_generator',
	'excessive_utilities:survivalist_generator','excessive_utilities:water_mill',
	'excessive_utilities:wind_mill','excessive_utilities:energy_retrieval_node',
	'excessive_utilities:energy_transfer_node','excessive_utilities:trash_can_energy'
]

// ── Set 化辅助 ─────────────────────────────────────────────
function toSet(arr) { var s = {}; for (var i=0;i<arr.length;i++) s[arr[i]]=true; return s }
var S_COPPER = toSet(COPPER_EXACT)
var S_STEEL = toSet(STEEL_EXACT)
var S_COMPOSITE = toSet(COMPOSITE_EXACT)
var S_TITANIUM = toSet(TITANIUM_EXACT)
var S_LV = toSet(LV_PORT)
var S_MV = toSet(MV_PORT)
var S_NH_ADV = toSet(NH_ADVANCED)
// NH_TITANIUM_SET 存的是裸路径，补上命名空间再 Set 化
var S_NH_TI = toSet(NH_TITANIUM_SET.map(function (p) { return 'new_horizoncore:' + p }))
var S_MEKGEN_C = toSet(MEK_GEN_COMPOSITE)
var S_MEKBASIC = toSet(MEK_BASIC_MACHINES)
var S_MEKADV = toSet(MEK_ADVANCED_MACHINES)
var S_EU_EM = toSet(EU_EXPLOSIVE_MAGMATIC)
var S_EU_TI = toSet(EU_TITANIUM_SET)
var S_LTX = toSet(LTX_MACHINES)

// ── 核心：返回方块所需扳手等级（0 = 普通方块，不受限）────────
function tierRequired(id) {
	if (!id || id.indexOf(':') < 0) return 0

	// 精确清单优先
	if (S_COPPER[id]) return 1
	if (S_STEEL[id]) return 2
	if (S_COMPOSITE[id]) return 3
	if (S_TITANIUM[id]) return 4
	if (S_LV[id]) return 3
	if (S_MV[id]) return 4
	if (S_MEKGEN_C[id]) return 3
	if (S_MEKBASIC[id]) return 3
	if (S_MEKADV[id]) return 4
	if (S_EU_EM[id]) return 3
	if (S_EU_TI[id]) return 4

	// LTX：电解离心机=复合(3)，其余 LTX 机器=钛(4)
	if (id === 'ltxi:electrocentrifuge') return 3
	if (S_LTX[id]) return 4

	// new_horizoncore 自建
	if (id.indexOf('new_horizoncore:') === 0) {
		var n = id.substring('new_horizoncore:'.length)
		if (S_LTX['new_horizoncore:' + n]) return 4
		// advanced_* 单方块机器 → 钛
		if (n.indexOf('advanced_') === 0) return 4
		// 钛机壳相关多方块 / 相关方块 → 钛
		if (S_NH_TI[id]) return 4
		// 其余自建机器（basic_* / 未点名但属机器）→ 复合
		if (n.indexOf('basic_') === 0) return 3
		return 0
	}

	// 前缀规则（MEK / EIO / IE / EU 及 enderio_evolution）
	for (var i=0;i<PREFIX_RULES.length;i++) {
		if (id.indexOf(PREFIX_RULES[i][0]) === 0) return PREFIX_RULES[i][1]
	}

	return 0
}

// 手持物品是否是扳手，返回等级（0=不是扳手）
function wrenchTier(itemId) {
	return WRENCH_TIER[itemId] || 0
}

// 供诊断命令用：打印某方块等级
function describeTier(id) {
	var t = tierRequired(id)
	return t === 0 ? '普通方块(不限)' : ('需 ' + t + ' 级扳手')
}

// ============================================================
//  事件顺序说明（2026-12-13 最终定稿）
//  ─────────────────────────────────────────────────────────────
//  ① BlockEvents.rightClicked：下蹲+扳手旋转机器朝向（静默，无提示）。
//  ② ServerEvents.tags：给机器打 t1~t4 标签，配合 Java 侧 WrenchTier 的 Tool 规则。
//
//  挖掘完全交给 Java 侧 Tool 组件（基岩式，无事件拦截）：
//   · 授权机器（对应/高级扳手）→ minesAndDrops(t1~tRank,24) → 绿条+掉落+高速
//   · 普通方块/矿石/低级扳手挖高级机器 → 不匹配任何规则 → defaultMiningSpeed=0
//       → 进度条纹丝不动、挖不掉（镐子挖基岩手感，无红字无撤回）
// ============================================================

// ============================================================
//  事件②：下蹲 + 右键改变机器方块朝向（任意扳手通用）
//  ─────────────────────────────────────────────────────────────
//  手持任意扳手 + 潜行 + 右键机器方块 → facing 顺时针旋转 90°。
//  支持 facing / horizontal_facing 两种属性名；无朝向属性的机器跳过。
// ============================================================
BlockEvents.rightClicked(event => {
	// 同样：cancel 抛 EventExit，不能在 try 内吞掉，留到 try 外执行。
	var vgtRotCancel = false
	try {
		var player = event.player
		if (!player || !player.isCrouching()) return

		var item = event.item
		var itemId = ''
		try { itemId = String(item.id) } catch (e) { return }
		if (wrenchTier(itemId) === 0) return   // 非扳手

		var blk = event.block
		var id = ''
		try { id = String(blk.id) } catch (e2) { return }
		if (tierRequired(id) === 0) return      // 非机器方块不旋转

		// 读取方块状态，找 facing / horizontal_facing 属性并旋转
		var state = blk.getBlockState()
		var targetProp = null
		var it = state.getProperties().iterator()
		while (it.hasNext()) {
			var pr = it.next()
			var nm = String(pr.getName())
			if (nm === 'facing' || nm === 'horizontal_facing') { targetProp = pr; break }
		}
		if (!targetProp) {
			return   // 无可旋转朝向：静默返回，不提示
		}

		var cur = state.getValue(targetProp)
		var next = cur.getClockWise()
		blk.setBlockState(state.setValue(targetProp, next))
		// 旋转后需取消右键，避免机器 GUI 同时弹出（静默，无聊天提示）
		vgtRotCancel = true
	} catch (err) {
		console.info('[扳手权限] 旋转异常: ' + err)
	}
	if (vgtRotCancel) {
		event.cancel()
	}
})

// ============================================================
//  挖掘拦截已改为「基岩式」（2026-12-13）：不再用 BlockEvents.broken + cancel。
//  ─────────────────────────────────────────────────────────────
//  扳手挖普通方块/矿石/低级挖高级机器 → WrenchTier 的 Tool defaultMiningSpeed=0
//  → getDestroyProgress=0 → 进度条纹丝不动、方块挖不掉，和镐子挖基岩一样，
//  没有「挖掉瞬间撤回」穿帮动画，也没有红字提示。
//  授权机器仍命中 t1~t4 的 minesAndDrops(24) → 绿条 + 掉落 + 高速。
//  分级/打标签逻辑保留在文件末尾的 ServerEvents.tags。
// ============================================================

console.info('[扳手权限] 分级表已加载：铜/钢/复合/钛四级，累进兼容，下蹲右键旋转')

// ============================================================
//  事件③：给所有机器方块按等级打 t1~t4「扳手正确工具」标签（2026-12-13 定稿）
//  ─────────────────────────────────────────────────────────────
//  1.21.1 挖掘两条独立判定：getMiningSpeed（速度）+ isCorrectForDrops（进度条色/掉落）。
//  扳手 Tool 组件按等级登记了 t1~t4 的 minesAndDrops 规则（见 WrenchTier.java）：
//  铜认 t1、钢认 t1+t2、复合认 t1..t3、钛认 t1..t4。
//  这里遍历注册表所有方块，对本文件 tierRequired(id) 判定的机器打对应等级标签：
//   · 每个机器只打一个标签（tierRequired 返回的最高等级，与分级表完全一致）
//   · 正确扳手命中 → 绿条+掉落+高速；错误工具不命中 → 红条+不掉落+能挖掉
//  用 tierRequired 单一真源，无需再维护第二份清单，杜绝等级错配。
// ============================================================
ServerEvents.tags('block', event => {
	var buckets = { 1: [], 2: [], 3: [], 4: [] }
	// 关键修复：不再遍历 event.getElementIds()。该方法返回 Set<ResourceLocation>，
	// String(obj) 在 Rhino 里拿不到干净的 'namespace:path'，导致 tierRequired 全判 0，
	// 结果 t1=t2=t3=t4=0，没有任何机器被贴上标签。
	// 改用本脚本现成的精确清单（都是干净的 'namespace:path' 字符串），
	// 并调用 tierRequired(id) 单一真源分级，杜绝等级错配。
	var raw = []
		.concat(COPPER_EXACT, STEEL_EXACT, COMPOSITE_EXACT, TITANIUM_EXACT)
		.concat(LV_PORT, MV_PORT)
		.concat(MEK_GEN_COMPOSITE, EU_EXPLOSIVE_MAGMATIC)
		.concat(LTX_MACHINES, MEK_BASIC_MACHINES, MEK_ADVANCED_MACHINES, EU_TITANIUM_SET)
		.concat(NH_ADVANCED.map(function (p) { return 'new_horizoncore:' + p }))
		.concat(NH_TITANIUM_SET.map(function (p) { return 'new_horizoncore:' + p }))
	var seen = {}
	for (var i = 0; i < raw.length; i++) {
		var id = raw[i]
		if (seen[id]) continue
		seen[id] = true
		var lv = tierRequired(id)
		if (lv >= 1 && lv <= 4) buckets[lv].push(id)
	}
	for (var lv = 1; lv <= 4; lv++) {
		if (buckets[lv].length > 0) {
			event.add('new_horizoncore:wrench_mineable_t' + lv, buckets[lv])
		}
	}
	// 前缀规则无法逐条列举，用正则对象（TagEventFilter$RegEx 原生支持）。
	// 等级与 tierRequired 的 PREFIX_RULES 保持一致：高级/精英/终极/advanced=4，基础/化学/basic=3。
	event.add('new_horizoncore:wrench_mineable_t4', /^mekanism:(advanced_|elite_|ultimate_)/)
	event.add('new_horizoncore:wrench_mineable_t3', /^mekanism:(basic_|chemical_)/)
	event.add('new_horizoncore:wrench_mineable_t4', /^new_horizoncore:advanced_/)
	event.add('new_horizoncore:wrench_mineable_t3', /^new_horizoncore:basic_/)

	console.info('[扳手权限] wrench_mineable_t1..t4 已写入：t1=' + buckets[1].length
		+ ' t2=' + buckets[2].length + ' t3=' + buckets[3].length + ' t4=' + buckets[4].length + ' +前缀规则')
})
