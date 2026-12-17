// ============================================================
// 结构件 / 通用接口 / 船坞件配方（2026-12-10）
//
//   口径沿用 unbound_machine_recipes.js：
//     · 全部走【高级装配机】unbound:advanced_assembling + 液态焊锡
//     · 主材钛系，复材件（合金机壳 / 合金框架 / 复合材料板）为辅，**不出现铌**
//     · 电路统一 LTX 高级电路芯片 ltxi:t2_circuit
//     · 线缆只用 超高压线圈（琥珀金）/ MEK 高级热导线
//
//   覆盖：
//     CSP    定日镜 / 吸热器 / 防爆玻璃 / 汽轮机转子
//     焦化   水冷铜坩埚
//     温室   高热光照器 / 水培槽
//     能源   光伏单元 / 收拢转轴 / 燃料电池电堆
//     建材   月壤烧结块（走熔炉烧结，不走装配机）
//     接口   MV 通用接口 × 8（物品 / 流体 / 化学品 / 电源，各进各出）
//     接口   通用室内传输口 × 4（流体 / 化学品，各进各出；2026-12-13 追加）
//     接口   ★2026-12-16 三类接口各加专属区分件，消除同输入选方冲突（见 TABLE.portTag）
//     船坞   地基 / 滑轨 / 推送器 / 电池 / 对接口 / 机身
//
//   新零件：mirror_segment 反光镜片 / port_terminal_strip 接口端子排 / dock_clamp 船坞锁扣
//
//   ⚠ 高级装配机只有 9 个物品输入槽，本表逐条核对
//   ⚠ Rhino：回调里只用 var
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['unbound'] == null) return

	var FE = 352
	var S = 'kubejs:liquid_solder'

	// 钛系主材
	var PLATE = 'kubejs:titanium_plate'
	var RING = 'kubejs:titanium_ring'
	var BALL = 'kubejs:titanium_ball'
	var UHV = 'kubejs:uhv_coil'
	var HCAB = 'mekanism:advanced_thermodynamic_conductor'
	var CIRC = '#c:circuits/mv'
	var ECASE = 'kubejs:elite_machine_casing'
	var TCASE = 'new_horizoncore:common_titanium_casing'
	var TFRAME = 'new_horizoncore:titanium_casing_frame'
	var AFRAME = 'new_horizoncore:poc_frame'
	var COMP_PLATE = 'kubejs:composite_alloy_plate'
	var TEFLON = 'kubejs:tetrafluoroethylene_block'

	// 高级零件套
	var MOTOR = 'kubejs:advanced_electric_motor'
	var PISTON = 'kubejs:advanced_electric_piston'
	var PUMP = 'kubejs:advanced_electric_pump'
	var BELT = 'kubejs:advanced_conveyor_belt'
	var ARM = 'kubejs:advanced_mechanical_arm'
	var SENSOR = 'kubejs:advanced_sensor'
	var EMIT = 'kubejs:advanced_emitter'

	// 新零件 + 自研合金 + 现成件
	var MIRROR = 'kubejs:mirror_segment'
	var TERM = 'kubejs:port_terminal_strip'
	var CLAMP = 'kubejs:dock_clamp'
	var PANEL = 'kubejs:hs_heat_alloy_panel'
	var THERMAL = 'kubejs:hs_thermal_alloy_ingot'
	var TANK = 'mekanism:advanced_chemical_tank'
	var WAFER = 'kubejs:silicon_wafer'
	var GLASS = 'minecraft:glass'
	var COPPER = 'minecraft:copper_ingot'
	var FAN = 'kubejs:turbine_fan'

	// ------------------------------------------------------------
	// 一、结构件
	// ------------------------------------------------------------
	var STRUCT = [
		// 定日镜 ×2：镜片 + 钛支架 + 追光传感器（每面镜独立可调）
		['heliostat', 'new_horizoncore:heliostat', 2, 180, 30,
			[[MIRROR, 2], [PLATE, 4], [TFRAME, 1], [SENSOR, 1]]],

		// 吸热器：吸热面板（银基吸热）+ 导热合金（均温）+ 双泵强制循环
		['receiver', 'new_horizoncore:receiver', 6, 320, 80,
			[[PANEL, 4], [THERMAL, 4], [PLATE, 6], [TFRAME, 2], [PUMP, 2]]],

		// 防爆玻璃 ×4：两层玻璃夹钛环骨架层压（炉口 / 观察窗）
		['blast_glass', 'new_horizoncore:blast_glass', 4, 120, 20,
			[[GLASS, 4], [RING, 2]]],

		// 汽轮机转子：中间风扇总成 + 滚珠轴承组 + 双马达调速
		['csp_rotor', 'new_horizoncore:csp_rotor', 1, 260, 60,
			[[FAN, 1], [BALL, 8], [RING, 4], [MOTOR, 2], [CIRC, 1]]],

		// 水冷铜坩埚 ×2：厚铜壁 + 钛外套 + 水冷泵
		['copper_crucible', 'new_horizoncore:copper_crucible', 2, 200, 40,
			[[COPPER, 8], [PLATE, 2], [PUMP, 1], [UHV, 2]]],

		// 高热光照器 ×2：发射器做灯芯 + 玻璃罩 + 高压线圈驱动
		['grow_light', 'new_horizoncore:grow_light', 2, 180, 30,
			[[EMIT, 2], [GLASS, 2], [UHV, 2], [CIRC, 1]]],

		// 水培槽 ×4：钛槽 + 四氟内衬（耐营养液）+ 循环泵
		['hydroponic_trough', 'new_horizoncore:hydroponic_trough', 4, 180, 30,
			[[PLATE, 4], [TEFLON, 2], [PUMP, 1], [COMP_PLATE, 1]]],

		// 光伏单元 ×4：硅晶圆 + 玻璃盖板 + 复合基板（层压件）
		['solar_cell', 'new_horizoncore:solar_cell', 4, 200, 40,
			[[WAFER, 4], [GLASS, 2], [COMP_PLATE, 2], [CIRC, 1]]],

		// 收拢转轴 ×2：双马达对转 + 钛环座
		['solar_tracker', 'new_horizoncore:solar_tracker', 2, 160, 30,
			[[MOTOR, 2], [RING, 2], [PLATE, 2], [CIRC, 1]]],

		// 燃料电池电堆 ×2：导热合金做双极板 + 双泵供气 + 热导线集流
		['rfc_cell', 'new_horizoncore:rfc_cell', 2, 240, 50,
			[[PLATE, 4], [THERMAL, 2], [PUMP, 2], [HCAB, 2], [CIRC, 1]]],

		// 月壤烧结块不走装配机，见文件末尾的熔炉/高炉配方
	]

	// ------------------------------------------------------------
	// 二、MV 通用接口 ×8：同一块总线板 + 各自的功能件
	//     进 = 传感器（感知物料到位），出 = 发射器（主动推送）
	// ------------------------------------------------------------
	var PORTS = [
		['mv_item_port_in', 'new_horizoncore:mv_item_port_in', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [BELT, 1], [SENSOR, 1]]],
		['mv_item_port_out', 'new_horizoncore:mv_item_port_out', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [BELT, 1], [EMIT, 1]]],
		['mv_fluid_port_in', 'new_horizoncore:mv_fluid_port_in', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [PUMP, 1], [SENSOR, 1]]],
		['mv_fluid_port_out', 'new_horizoncore:mv_fluid_port_out', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [PUMP, 1], [EMIT, 1]]],
		['mv_chemical_port_in', 'new_horizoncore:mv_chemical_port_in', 2, 160, 25,
			[[TERM, 1], [PLATE, 2], [TANK, 1], [SENSOR, 1]]],
		['mv_chemical_port_out', 'new_horizoncore:mv_chemical_port_out', 2, 160, 25,
			[[TERM, 1], [PLATE, 2], [TANK, 1], [EMIT, 1]]],
		['mv_energy_port_in', 'new_horizoncore:mv_energy_port_in', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [UHV, 2], [SENSOR, 1]]],
		['mv_energy_port_out', 'new_horizoncore:mv_energy_port_out', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [UHV, 2], [EMIT, 1]]],

		// 通用室内传输口 ×4（2026-12-13：外观/容量照搬 MV 流体·化学品接口，中央内格改黄）
		//   与 MV 通用接口同口径：端子排 + 钛板 + 功能件 + 传感器(进)/发射器(出)
		['universal_indoor_fluid_port_in', 'new_horizoncore:universal_indoor_fluid_port_in', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [PUMP, 1], [SENSOR, 1]]],
		['universal_indoor_fluid_port_out', 'new_horizoncore:universal_indoor_fluid_port_out', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [PUMP, 1], [EMIT, 1]]],
		['universal_indoor_chemical_port_in', 'new_horizoncore:universal_indoor_chemical_port_in', 2, 160, 25,
			[[TERM, 1], [PLATE, 2], [TANK, 1], [SENSOR, 1]]],
		['universal_indoor_chemical_port_out', 'new_horizoncore:universal_indoor_chemical_port_out', 2, 160, 25,
			[[TERM, 1], [PLATE, 2], [TANK, 1], [EMIT, 1]]]
	]

	// ------------------------------------------------------------
	// 二·补、三个新零件的来源（2026-12-10 二轮：此前只注册没配方）
	//   反光镜片 = 玻璃 + 银反射层 + 钛背板；端子排 = 钛壳 + 铜柱 + 四氟绝缘隔板；
	//   锁扣总成 = 钛板 U 形钳 + 钛环铰点 + 电动活塞驱动
	// ------------------------------------------------------------
	var PARTS = [
		['mirror_segment', 'kubejs:mirror_segment', 4, 160, 20,
			[[GLASS, 4], ['immersiveengineering:plate_silver', 2], [PLATE, 2], [RING, 1]]],

		['port_terminal_strip', 'kubejs:port_terminal_strip', 2, 140, 20,
			[[PLATE, 2], [COPPER, 4], [TEFLON, 1]]],

		['dock_clamp', 'kubejs:dock_clamp', 2, 180, 30,
			[[PLATE, 4], [RING, 2], [PISTON, 1]]]
	]

	// ------------------------------------------------------------
	// 二·补二、船坞仓库 + 7 个船坞接口（2026-12-10 二轮：此前全部无配方）
	//   船坞接口 = 端子排 + 钛板 + 功能件 + 传感器/发射器（与 MV 通用接口同口径，不含电路芯片）
	// ------------------------------------------------------------
	var DOCK_PORTS = [
		['drone_dock_warehouse', 'unbound:drone_dock_warehouse', 1, 260, 40,
			[[TCASE, 4], [PLATE, 4], [TERM, 2], [BELT, 1], [SENSOR, 1]]],

		['drone_dock_item_port', 'unbound:drone_dock_item_port', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [BELT, 1], [SENSOR, 1]]],
		['drone_dock_item_out_port', 'unbound:drone_dock_item_out_port', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [BELT, 1], [EMIT, 1]]],
		['drone_dock_fluid_port', 'unbound:drone_dock_fluid_port', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [PUMP, 1], [SENSOR, 1]]],
		['drone_dock_fluid_out_port', 'unbound:drone_dock_fluid_out_port', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [PUMP, 1], [EMIT, 1]]],
		['drone_dock_chem_port', 'unbound:drone_dock_chem_port', 2, 160, 25,
			[[TERM, 1], [PLATE, 2], [TANK, 1], [SENSOR, 1]]],
		['drone_dock_chem_out_port', 'unbound:drone_dock_chem_out_port', 2, 160, 25,
			[[TERM, 1], [PLATE, 2], [TANK, 1], [EMIT, 1]]],
		['drone_dock_energy_port', 'unbound:drone_dock_energy_port', 2, 140, 20,
			[[TERM, 1], [PLATE, 2], [UHV, 2], [SENSOR, 1]]]
	]

	// ------------------------------------------------------------
	// 三、船坞件
	// ------------------------------------------------------------
	var DOCK = [
		// 地基 ×4：复材框架 + 钛承重板 + 复合材料填层
		['dock_foundation', 'new_horizoncore:dock_foundation', 4, 180, 40,
			[[AFRAME, 1], [PLATE, 4], [COMP_PLATE, 2]]],

		// 滑轨 ×4：钛导轨 + 传送带 + 滚环
		['dock_rail', 'new_horizoncore:dock_rail', 4, 200, 40,
			[[PLATE, 4], [BELT, 1], [RING, 2]]],

		// 推送器 ×2：双活塞 + 传送带送料 + 马达驱动
		['dock_pusher', 'new_horizoncore:dock_pusher', 2, 220, 50,
			[[PISTON, 2], [BELT, 1], [MOTOR, 1], [PLATE, 2]]],

		// 充电电池 ×2：高压线圈蓄能 + 热导线大电流
		['dock_battery', 'new_horizoncore:dock_battery', 2, 240, 50,
			[[PLATE, 4], [UHV, 4], [HCAB, 2], [CIRC, 1]]],

		// 对接口 ×2：锁扣机械 + 双传感器（对位/到位）+ 总线控制
		['dock_port', 'new_horizoncore:dock_port', 2, 220, 50,
			[[CLAMP, 2], [SENSOR, 2], [CIRC, 1], [PLATE, 2]]],

		// 机身 ×4：钛机壳外包 + 钛板骨架
		['dock_hull', 'new_horizoncore:dock_hull', 4, 160, 30,
			[[TCASE, 2], [PLATE, 4]]]
	]

	var TABLE = STRUCT.concat(PORTS).concat(PARTS).concat(DOCK_PORTS).concat(DOCK)
	var failed = []
	var done = 0

	// --------------------------------------------------------
	// 2026-12-16 接口选方冲突修复（CL #5~#19）：
	//   船坞 / MV / 通用室内三类端口此前用料完全相同，同设备同输入会互抢配方。
	//   给每类加一个「专属区分件」（复用包内已有零件，不新增物品、不改各行数据）：
	//     船坞 drone_dock_*       → 船坞锁扣 CLAMP
	//     MV   mv_*               → 高级电路芯片 #c:circuits/mv
	//     室内 universal_indoor_* → 钛环 RING
	//   同系列 in/out 已由 传感器 SENSOR / 发射器 EMIT 区分，无需再动。
	// --------------------------------------------------------
	function portTag(rid) {
		if (rid.indexOf('drone_dock_') === 0) return CLAMP
		if (rid.indexOf('mv_') === 0) return CIRC
		if (rid.indexOf('universal_indoor_') === 0) return RING
		return null
	}

	TABLE.forEach(function (row) {
		var rid = row[0], out = row[1], n = row[2], time = row[3], solder = row[4], items = row[5]
		var tag = portTag(rid)
		if (tag) items = items.concat([[tag, 1]])
		var fe = row[6] || FE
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
			failed.push(rid + ': ' + e)
		}
	})

	// ------------------------------------------------------------
	// 四、月壤烧结块：冰霜风化层 → 烧结（熔炉 / 高炉）
	//     炉渣玻璃化的思路：风化层里的冰先蒸发，矿物颗粒再烧结成整块
	// ------------------------------------------------------------
	event.remove({ output: 'new_horizoncore:regolith_brick' })
	event.smelting('new_horizoncore:regolith_brick', 'kubejs:frost_regolith').xp(0.3).id('unbound:regolith_brick_smelting')
	event.blasting('new_horizoncore:regolith_brick', 'kubejs:frost_regolith').xp(0.3).id('unbound:regolith_brick_blasting')

	console.info('[结构件配方] 装配 ' + done + ' 条，烧结 2 条，失败 ' + failed.length)
	if (failed.length) console.warn('[结构件配方] 失败：' + failed.join(' | '))
})
