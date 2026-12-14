// ============================================================
// LTX 电路芯片装配机（ltxi:assembling）→ 基础装配机（unbound:assembling）配方移植
//                                              2026-12-05 用户定案
//
//   规则：除「电路芯片 + 精英芯片处理核心」以外，LT 装配机的配方全部搬到基础装配机。
//     · 留在 LTX 的 6 条（芯片链自己闭环，故不搬）：
//         ltxi:circuit_board → ltxi:t1_circuit → ltxi:t2_circuit → ltxi:t3_circuit
//         → unbound:elite_chip_core（2026-12-11 追加：精英芯片处理核心）
//       （电路板是芯片的基板，跟着芯片一起留下）
//     · 其余 42 条 → unbound:assembling（基础装配机）
//     ⚠ 2026-12-05 修订：其中 14 条电路件（电阻/二极管/晶体管/集成电路/MLCC/
//       八进电容 + 各层基板与电路板）已从基础装配机撤回 LT 装配机，
//       基础装配机实际保留 28 条；同日晚些时候又加入石板钢线圈（出 2 个）
//       与加热腔核心两条（均消耗 Mekanism 化学品「锡」），共 30 条。
//
//   摆法上没人手摆，MBD2 配方是「槽位够就行」，所以只登记：
//     物品输入 ×N（≤9 槽，原配方最多 6 种）+ 流体输入 ×1（罐 32000mB）+ 能量
//     原 craft_time 原样作为 duration；统一 32 FE/t。
//
//   ✔ 实现方式（2026-12-05 修正）：只靠 remove 是清不干净的 —— KubeJS 的
//     remove / forEachRecipe 都只看得见「本次 reload 之前已加载」的配方，
//     同一次 reload 里其它脚本 event.custom 出来的 42 条它删不到（LT 里因此
//     一直残留一大堆）。所以那 42 条的注册已从各脚本源码里整体删除
//     （tools/strip_lt_assembling.py），这里只剩两件事：
//       ① event.remove({type:'ltxi:assembling'}) 清掉 jar 自带的 5 条；
//       ② 按原 JSON 补回保留的 6 条（id 与 jar 侧同名，不会重复注册）。
//
//   ✔ ltxi:impulse_tech_part 需要 16000mB 氢：2026-12-06 起这条只注册到高级装配机
//     （unbound:advanced_assembling，TANK_CAPACITY=32000）；基础装配机槽已砍到 16000，
//     经 global.UB_ASSEMBLY 桥自动跳过本机的 16B 配方。
//
//   ⚠ MBD2 的 Content 用 SizedIngredient.FLAT_CODEC，物品写作
//     {"item"|"tag": ..., "count": n}，流体写作 {"fluid": ..., "amount": n}；
//     能量是裸整数 + perTick。
// ============================================================
ServerEvents.recipes(event => {
	const FE_PER_TICK = 32

	// ------------------------------------------------------------
	// 精英电路芯片自动装配机复制函数（2026-12-11 23:34 修正）
	//   ⚠ KubeJS 禁止在 server 脚本里给 global 赋值；因此这里用本文件局部函数。
	//   space_computer / z_ae2 两个脚本各自内置同一份函数（公式必须保持一致）。
	//   KubeJS 同一次 reload 里 forEachRecipe 看不见其它脚本刚 event.custom 出来的
	//   配方，所以必须在每条 ltxi:assembling 原配方的注册点就地调用本函数。
	//
	//   生成：type=ltxi:fabricating，id=kubejs:fabricating/elite_auto/xxx
	//         group=elite_chip_auto
	//         energy_required=round(548×craft_time×复杂度 + 流体mB×200)
	//         复杂度=1+0.08×(配料种类-1)+0.02×(配料总件数-种类数)+0.15×流体种类
	//   ⚠ fabricating 没有流体槽，原 fluid_ingredients 按 200 FE/mB 折进总能量。
	// ------------------------------------------------------------
	function eliteAuto(autoEvent, src, srcId) {
		if (src == null || src.type !== 'ltxi:assembling') {
			console.error('[精英自动装配机桥] 非法源配方（type 必须是 ltxi:assembling）: ' + srcId)
			return
		}
		var result = src.item_results && src.item_results[0]
		if (result == null || result.id == null) {
			console.error('[精英自动装配机桥] 源配方没有单个物品产物: ' + srcId)
			return
		}
		var autoIngredients = []
		var srcIngs = src.ingredients || []
		srcIngs.forEach(function (ing) {
			var copy = { count: ing.count || 1 }
			if (ing.item) copy.item = ing.item
			if (ing.tag) copy.tag = ing.tag
			autoIngredients.push(copy)
		})
		var autoFluids = src.fluid_ingredients || []
		var kinds = autoIngredients.length
		var totalCount = 0
		autoIngredients.forEach(function (ing) { totalCount += ing.count || 1 })
		var fluidMb = 0
		autoFluids.forEach(function (f) { fluidMb += f.amount || 0 })
		var factor = 1 + 0.08 * (kinds - 1) + 0.02 * (totalCount - kinds) + 0.15 * autoFluids.length
		var ticks = src.craft_time || 200
		var energy = Math.round(548 * ticks * factor + fluidMb * 200)
		var targetId = 'kubejs:fabricating/elite_auto/' + String(srcId).replace('ltxi:assembling/', '')
		autoEvent.custom({
			type: 'ltxi:fabricating',
			group: 'elite_chip_auto',
			energy_required: energy,
			ingredients: autoIngredients,
			result: { count: result.count || 1, id: result.id }
		}).id(targetId)
	}

	// ---------- ⓪ 2026-12-06 15:14 用户定稿：基础装配机移除 8 条高阶部件 ----------
	//   巨构装配厂控制器 / 机械臂（装配核心件）/ 装配机械 /
	//   钛·铌·托林·深渊钽线圈 / 光学模块(LTX) —— 改为「仅高级装配机可制作」。
	//   TABLE 里那 8 条经 global.UB_ASSEMBLY 桥按 ADV_ONLY 名单跳过基础机注册；
	//   这里再删掉数据包自带、不走桥的机械臂旧配方，基础机才彻底没有机械臂。
	//   （高级机版本由桥注册，id=unbound:advanced_assembling/...，不受此 remove 影响）
	event.remove({ id: 'unbound:assembling/mechanical_arm' })

	// ---------- ① 清空 LT 装配机，只留芯片链 4 条 ----------
	event.remove({ type: 'ltxi:assembling' })

	const LT_KEEP = [
		// 2026-12-11 19:32 用户定稿：精英电路底板配方（配方顶替）
		//   聚合物粒 + 超高压线圈×4 + 玻璃纤维布×2 + 环氧树脂 20mB
		['ltxi:assembling/circuit_board', {"type": "ltxi:assembling", "ingredients": [{"count": 1, "item": "ltxi:polymer_ingot"}, {"count": 4, "item": "kubejs:uhv_coil"}, {"count": 2, "item": "kubejs:fiberglass_cloth"}], "fluid_ingredients": [{"fluid": "kubejs:epoxy_resin", "amount": 20}], "item_results": [{"count": 1, "id": "ltxi:circuit_board"}]}],
		['ltxi:assembling/t1_circuit', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"count": 1, "item": "kubejs:epoxy_resin_circuit_board"}, {"count": 2, "item": "kubejs:steel_bolt"}, {"count": 1, "item": "kubejs:integrated_circuit"}, {"count": 2, "item": "kubejs:resistor"}], "fluid_ingredients": [{"fluid": "kubejs:epoxy_resin", "amount": 150}], "item_results": [{"count": 4, "id": "ltxi:t1_circuit"}]}],
		['ltxi:assembling/t2_circuit', {"type": "ltxi:assembling", "craft_time": 300, "ingredients": [{"count": 2, "tag": "c:circuits/lv"}, {"count": 1, "item": "kubejs:epoxy_resin_circuit_board"}, {"count": 2, "item": "kubejs:silver_bolt"}, {"count": 1, "item": "kubejs:diode"}, {"count": 2, "item": "kubejs:capacitor"}, {"count": 1, "item": "kubejs:integrated_circuit"}], "item_results": [{"count": 2, "id": "ltxi:t2_circuit"}]}],
		// 2026-12-11 19:30 用户定稿：精英电路芯片终极配方（配方顶替，600t 档不变），
		//   六路主料：SoC 裸片×6(A线·切割) + SoC 芯片×1(A线·倒装焊) + SoC 电路基板×1(B线·聚酰亚胺)
		//   + 集成电路×2(现有硅链) + 电感×16(新链) + 电容器×32；走 LT 电路芯片装配机
		// 电感×2（2026-12-11 设计稿：绕线+浸漆+焊引脚；LT 装配机 200t，产率沿二极管/电容档）
		['ltxi:assembling/inductor', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"count": 2, "item": "kubejs:enameled_copper_wire"}, {"count": 1, "item": "kubejs:ferrite_core"}], "fluid_ingredients": [{"fluid": "kubejs:liquid_solder", "amount": 50}], "item_results": [{"count": 2, "id": "kubejs:inductor"}]}],
		['ltxi:assembling/t3_circuit', {"type": "ltxi:assembling", "craft_time": 600, "ingredients": [{"count": 6, "item": "kubejs:soc_die"}, {"count": 1, "item": "kubejs:soc_chip"}, {"count": 1, "item": "kubejs:soc_substrate"}, {"count": 2, "item": "kubejs:integrated_circuit"}, {"count": 16, "item": "kubejs:inductor"}, {"count": 32, "item": "kubejs:capacitor"}], "item_results": [{"count": 1, "id": "ltxi:t3_circuit"}]}],
		// 2026-12-11 23:14 用户定稿：精英芯片处理核心（新物品，走 LT 电路芯片装配机）
		//   精英电路芯片×2 + 钛机壳框架×1 + SoC 芯片×4 + 集成电路×8 + SoC 电路基板×2
		//   + 超高压线圈×8 + 液态焊锡 120mB → 1；1000t（50 秒）
		//   ⚠ 6 种物品输入刚好卡住 ltxi:assembling 的 6 配料上限；焊锡走 fluid_ingredients 独立槽。
		['ltxi:assembling/elite_chip_core', {"type": "ltxi:assembling", "craft_time": 1000, "ingredients": [{"count": 2, "item": "ltxi:t3_circuit"}, {"count": 1, "item": "new_horizoncore:titanium_casing_frame"}, {"count": 4, "item": "kubejs:soc_chip"}, {"count": 8, "item": "kubejs:integrated_circuit"}, {"count": 2, "item": "kubejs:soc_substrate"}, {"count": 8, "item": "kubejs:uhv_coil"}], "fluid_ingredients": [{"fluid": "kubejs:liquid_solder", "amount": 120}], "item_results": [{"count": 1, "id": "unbound:elite_chip_core"}]}],
	]
	LT_KEEP.forEach(pair => {
		event.custom(pair[1]).id(pair[0])
	})
	console.info('[装配移植] LT 装配机保留 ' + LT_KEEP.length + ' 条：电路板 + t1/t2/t3 电路芯片 + 精英芯片处理核心')

	// ---------- ② 电路类配方补回 LT 装配机（2026-12-05 用户追加） ----------
	//   基础装配机不要电路配方：电阻 / 二极管 / 晶体管 / 集成电路 / MLCC /
	//   八进电容，以及各层电路基板与电路板，全部按原 JSON 一字不改注册回去。
	//   （注意：unbound:wiring「配线」属于机器内部布线，不在电路件之列，仍留基础装配机）
	const LT_CIRCUIT = [
		['ltxi:assembling/enderio_octadic_capacitor', {"type": "ltxi:assembling", "ingredients": [{"count": 1, "item": "enderio:double_layer_capacitor"}, {"count": 2, "item": "enderio:vibrant_alloy_ingot"}, {"count": 1, "item": "minecraft:glowstone"}], "item_results": [{"count": 1, "id": "enderio:octadic_capacitor"}]}],
		['ltxi:assembling/unbound_circuit_board', {"type": "ltxi:assembling", "ingredients": [{"count": 1, "item": "unbound:copper_sheet"}, {"count": 1, "item": "unbound:wiring"}, {"count": 1, "item": "minecraft:redstone"}, {"count": 1, "item": "minecraft:quartz"}], "item_results": [{"count": 2, "id": "unbound:circuit_board"}]}],
		['ltxi:assembling/kubejs_resistor', {"type": "ltxi:assembling", "craft_time": 100, "ingredients": [{"tag": "c:dusts/redstone", "count": 1}, {"item": "minecraft:iron_nugget", "count": 2}], "item_results": [{"count": 2, "id": "kubejs:resistor"}]}],
		['ltxi:assembling/immersiveengineering_electron_tube', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"tag": "c:glass_blocks", "count": 1}, {"tag": "c:plates/nickel", "count": 1}, {"item": "kubejs:anode_cell", "count": 1}, {"item": "kubejs:cathode_cell", "count": 1}], "item_results": [{"count": 6, "id": "immersiveengineering:electron_tube"}]}],
		['ltxi:assembling/kubejs_diode', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"item": "kubejs:gallium_arsenide_dust", "count": 1}, {"tag": "c:wires/copper", "count": 3}, {"tag": "c:wires/aluminum", "count": 1}, {"tag": "c:resins", "count": 3}], "item_results": [{"count": 2, "id": "kubejs:diode"}]}],
		['ltxi:assembling/kubejs_phenolic_circuit_board', {"type": "ltxi:assembling", "craft_time": 300, "ingredients": [{"item": "kubejs:resin_board", "count": 1}], "item_results": [{"count": 2, "id": "kubejs:phenolic_circuit_board"}], "fluid_ingredients": [{"amount": 250, "tag": "c:phenolic_resin"}]}],
		['ltxi:assembling/kubejs_circuit_substrate', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"item": "kubejs:resin_board", "count": 1}, {"item": "minecraft:redstone", "count": 2}, {"item": "minecraft:gold_nugget", "count": 2}], "item_results": [{"count": 4, "id": "kubejs:circuit_substrate"}]}],
		['ltxi:assembling/kubejs_modern_circuit_substrate', {"type": "ltxi:assembling", "craft_time": 240, "ingredients": [{"item": "kubejs:phenolic_circuit_board", "count": 1}, {"tag": "c:wires/copper", "count": 2}, {"item": "kubejs:resistor", "count": 2}], "item_results": [{"count": 2, "id": "kubejs:modern_circuit_substrate"}]}],
		['ltxi:assembling/immersiveengineering_component_electronic_adv', {"type": "ltxi:assembling", "craft_time": 240, "ingredients": [{"item": "immersiveengineering:electron_tube", "count": 3}, {"item": "kubejs:circuit_substrate", "count": 1}, {"tag": "c:wires/copper", "count": 2}], "item_results": [{"count": 2, "id": "immersiveengineering:component_electronic_adv"}]}],
		['ltxi:assembling/kubejs_epoxy_fiberglass_substrate', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"item": "kubejs:fiberglass_cloth", "count": 2}, {"item": "kubejs:coated_resin", "count": 1}], "item_results": [{"count": 2, "id": "kubejs:epoxy_fiberglass_substrate"}], "fluid_ingredients": [{"amount": 125, "fluid": "kubejs:epoxy_resin"}]}],
		['ltxi:assembling/kubejs_epoxy_resin_circuit_board', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"item": "kubejs:capacitor", "count": 2}, {"item": "unbound:wiring", "count": 2}, {"item": "kubejs:diode", "count": 1}, {"item": "kubejs:epoxy_fiberglass_substrate", "count": 1}], "item_results": [{"count": 2, "id": "kubejs:epoxy_resin_circuit_board"}]}],
		['ltxi:assembling/kubejs_transistor', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"item": "kubejs:chip_die", "count": 1}, {"item": "kubejs:gold_wire", "count": 2}, {"tag": "c:resins", "count": 1}], "item_results": [{"count": 4, "id": "kubejs:transistor"}]}],
		['ltxi:assembling/kubejs_integrated_circuit', {"type": "ltxi:assembling", "craft_time": 240, "ingredients": [{"item": "kubejs:transistor", "count": 2}, {"item": "kubejs:chip_die", "count": 1}, {"tag": "c:wires/copper", "count": 2}, {"tag": "c:resins", "count": 2}], "item_results": [{"count": 2, "id": "kubejs:integrated_circuit"}]}],
		['ltxi:assembling/kubejs_mlcc_stack', {"type": "ltxi:assembling", "craft_time": 200, "ingredients": [{"item": "kubejs:ceramic_green_sheet", "count": 2}, {"tag": "c:dusts/silver", "count": 2}, {"tag": "c:resins", "count": 1}], "item_results": [{"count": 2, "id": "kubejs:mlcc_stack"}]}],
	]
	LT_CIRCUIT.forEach(pair => {
		event.custom(pair[1]).id(pair[0])
	})
	console.info('[装配移植] LT 装配机电路配方补回 ' + LT_CIRCUIT.length + ' 条（基础装配机不再有电路配方）')

	// ---------- ④ 2026-12-11 23:28 用户纠错后补全：复制 LT 装配机配方 ----------
	//    ltxi:auto_fabricator 已改名「§9精英电路芯片自动装配机」，只吃 ltxi:fabricating。
	//    ⚠ 上一版只复制了本文件里的 LT_KEEP + LT_CIRCUIT（20 条），漏掉了：
	//      · unbound_space_computer_recipes.js：电脑硬件 6 件套 + 屏/键/外设 5 条
	//      · unbound_z_ae2_mep2p_tunnel.js：AE2 ME P2P 通道 1 条
	//    那两处现在都在自己的 event.custom 之后调用 eliteAuto 同步复制，
	//    合并后自动装配机共 32 条。复制与耗电公式在本文件顶部的 eliteAuto，
	//    space_computer / z_ae2 两处各有一份完全相同的局部函数，改公式时要三处同步。
	//    机器档位：config/ltxi-machines.toml  [fabricator] energy_usage = 548
	LT_KEEP.concat(LT_CIRCUIT).forEach(function (pair) {
		eliteAuto(event, pair[1], pair[0])
	})
	console.info('[精英自动装配机] 本文件复制 ' + (LT_KEEP.length + LT_CIRCUIT.length) +
		' 条；电脑硬件/外设与 AE2 P2P 由各自脚本复制，共 32 条')

	// ---------- ③ 30 条非电路配方 → 基础装配机 ----------
	//   [产物, 产物数量, [[输入, 数量]...], [流体, 数量] | null, 时间t, [化学品, mB] | null]
	const TABLE = [
		['kubejs:fluid_reaction_core', 4, [['ltxi:titanium_panel', 4], ['kubejs:cylinder', 3], ['kubejs:ignition_generator', 1], ['ltxi:niobium_ingot', 2], ['unbound:wiring', 8]], null, 1200],
		['kubejs:mechanical_arm', 1, [['ltxi:t4_circuit', 1], ['ltxi:titanium_gear', 2], ['ltxi:slatesteel_gear', 2], ['unbound:copper_tube', 4], ['unbound:wiring', 8]], null, 600],
		['kubejs:assembly_machinery', 1, [['kubejs:mechanical_arm', 4], ['ltxi:titanium_panel', 4], ['ltxi:niobium_ingot', 4], ['unbound:wiring', 16]], null, 1200],
		['mmcr:assembly_foundry_controller', 1, [['ltxi:titanium_panel', 4], ['ltxi:t3_circuit', 2], ['unbound:machine_core_mk2', 1], ['ltxi:niobium_ingot', 4], ['unbound:wiring', 8]], null, 1200],
		['mmcr:thermal_generator_controller', 1, [['ltxi:titanium_panel', 4], ['ltxi:t3_circuit', 2], ['unbound:machine_core_mk2', 1], ['enderio:octadic_capacitor', 2], ['unbound:copper_tube', 8]], null, 1200],
		// 2026-12-05：涡轮泵旧配方（钛齿轮/铜管）已删，改由 unbound_rocket_components.js
		//   在基础装配机上用板岩钢齿轮 + 航天合金锭 + 马达重做，且改用液态焊锡
		// 2026-12-05：航电校准器的旧配方已删除，改由 unbound_spacecraft_parts.js
		//   在基础装配机上重做（精英电路 + 传感器阵列 + 控制线束 + 液态焊锡）
		['unbound:fusion_coil', 1, [['#c:circuits/mv', 2], ['ltxi:niobium_ingot', 4], ['unbound:wiring', 4]], null, 300],
		['kubejs:abyss_ingot', 1, [['unbound:void_shard', 4], ['unbound:tetrataenite_ingot', 2], ['unbound:osmiridium_ingot', 2]], null, 800],
		['kubejs:tongs', 1, [['kubejs:heat_resist_alloy', 2], ['kubejs:insulation_cotton', 4], ['minecraft:copper_ingot', 2]], null, 300],
		// 2026-12-05：石板钢线圈从工作台搬到装配机，一份料出 2 个，并消耗 10mB 锡（焊接）
		['new_horizoncore:htr_coil_mk1', 2, [['ltxi:slatesteel_ingot', 4], ['kubejs:heat_resist_alloy', 4], ['kubejs:insulation_cotton', 1]], null, 600, ['mekanism:tin', 10]],
		// 2026-12-05：加热腔核心从工作台搬到装配机，消耗 5mB 锡
		['kubejs:htr_core', 1, [['kubejs:ceramic_insulator_pad', 4], ['kubejs:steel_bolt', 2], ['kubejs:thermocouple_pair', 1], ['kubejs:htr_casing', 1]], null, 300, ['mekanism:tin', 5]],
		['new_horizoncore:htr_coil_mk2', 1, [['ltxi:titanium_ingot', 8], ['kubejs:heat_resist_alloy', 4], ['kubejs:insulation_cotton', 8]], null, 600],
		// 2026-12-10 用户定稿：coil_mk3 改三组元线圈（铌骨架 + 针状石墨发热层 + 氧化铝隔热层），
		//   删旧配方（8铌锭+8耐热合金+16隔热棉），直接用最终新配方
		['new_horizoncore:htr_coil_mk3', 1, [['ltxi:niobium_ingot', 8], ['kubejs:hop_graphite_ingot', 4], ['kubejs:alumina_brick', 4]], null, 1000],
		['new_horizoncore:htr_coil_mk4', 1, [['kubejs:tholin_alloy_ingot', 8], ['kubejs:heat_resist_alloy', 8], ['kubejs:insulation_cotton', 16], ['enderio:octadic_capacitor', 1]], null, 1000],
		['new_horizoncore:htr_coil_mk5', 1, [['spaceploitation:tantalum_ingot', 8], ['kubejs:tholin_alloy_ingot', 4], ['unbound:void_shard', 4], ['kubejs:heat_resist_alloy', 8], ['kubejs:insulation_cotton', 16]], null, 1200],
		['kubejs:nylon_cloth', 2, [['kubejs:nylon_fiber', 4]], null, 200],
		['kubejs:computer_chassis', 1, [['kubejs:computer_motherboard', 1], ['kubejs:computer_cpu', 1], ['kubejs:computer_gpu', 1], ['kubejs:computer_ram', 1], ['kubejs:computer_hard_drive', 1], ['kubejs:computer_psu_case', 1]], null, 200],
		['unbound:grinding_paste', 2, [['minecraft:bowl', 1], ['minecraft:flint', 2], ['minecraft:clay_ball', 1]], null, 120],
		['unbound:polished_lens', 1, [['unbound:lens_blank', 1], ['unbound:grinding_paste', 1], ['minecraft:white_wool', 1]], null, 120],
		['unbound:eyepiece', 1, [['minecraft:leather', 1], ['unbound:polished_lens', 1], ['unbound:copper_tube', 1]], null, 160],
		['unbound:primary_mirror', 1, [['kubejs:mirror_blank', 2], ['unbound:grinding_paste', 1], ['unbound:mirror_coating', 1], ['unbound:copper_sheet', 1]], null, 200],
		['unbound:truss_tube', 1, [['minecraft:iron_bars', 4], ['kubejs:secondary_mirror', 1], ['kubejs:spider_vane', 1], ['minecraft:lapis_lazuli', 1]], null, 200],
		['unbound:equatorial_mount', 1, [['unbound:copper_gear', 2], ['kubejs:composite_alloy_plate', 3], ['unbound:hull_plate', 1]], null, 200],
		['kubejs:secondary_mirror', 1, [['kubejs:mirror_blank', 1], ['unbound:grinding_paste', 1], ['unbound:mirror_coating', 1]], null, 160],
		['unbound:reflector_telescope', 1, [['unbound:truss_tube', 1], ['unbound:primary_mirror', 1], ['unbound:eyepiece', 1], ['unbound:equatorial_mount', 1]], null, 240],
		['mmcr:void_miner_controller', 1, [['ltxi:titanium_panel', 4], ['ltxi:t3_circuit', 2], ['unbound:machine_core_mk2', 1], ['unbound:void_shard', 4], ['ltxi:niobium_ingot', 2], ['unbound:wiring', 8]], null, 1600],
		['unbound:wiring', 4, [['immersiveengineering:wirecoil_copper', 2], ['immersiveengineering:wirecoil_steel', 1]], null, 100],
		['ltxi:impulse_tech_part', 1, [['ltxi:t3_circuit', 1], ['ltxi:titanium_ingot', 16], ['ltxi:slatesteel_ingot', 8], ['ltxi:slatesteel_gear', 1], ['ltxi:electric_chemical', 8]], ['mekanism:hydrogen', 16000], 300],
		// 2026-12-12 用户定案：高级电路芯片(t2) → LTX 精英电路芯片(t3)
		['ltxi:optical_tech_part', 1, [['ltxi:t3_circuit', 1], ['ltxi:titanium_glass', 2], ['ltxi:electric_chemical', 2]], null, 200],
	]

	const failed = []
	let n = 0
	TABLE.forEach(row => {
		// Rhino 坑：forEach 回调里用 const 会报 redeclaration of var —— 这里统一 var
		var outId = row[0], outN = row[1], items = row[2], fluid = row[3], time = row[4], chem = row[5]
		try {
			var inputs = {
				item: items.map(it => ({
					content: it[0].charAt(0) === '#'
						? { tag: String(it[0]).substring(1), count: it[1] }
						: { item: it[0], count: it[1] }
				})),
				forge_energy: [{ content: FE_PER_TICK, perTick: true }]
			}
			if (fluid != null) {
				inputs.fluid = [{ content: { fluid: fluid[0], amount: fluid[1] } }]
			}
			// Mekanism 化学品（mek_chemical 能力）：{ chemical: 'mekanism:tin', amount: n }
			if (chem != null) {
				inputs.mek_chemical = [{ content: { chemical: chem[0], amount: chem[1] } }]
			}
			global.UB_ASSEMBLY(event, {
				type: 'unbound:assembling',
				duration: time,
				priority: 0,
				inputs: inputs,
				outputs: { item: [{ content: { item: outId, count: outN } }] }
			}, 'unbound:assembling/' + String(outId).replace(/[^a-z0-9_]/gi, '_'))
			n++
		} catch (err) {
			failed.push(outId + ' → ' + err)
		}
	})

	if (failed.length > 0) {
		failed.forEach(f => console.error('[装配移植] ✗ ' + f))
	}
	console.info('[装配移植] 基础装配机新增 ' + n + '/' + TABLE.length + ' 条配方（失败 ' + failed.length + ' 条），' +
		'LT 装配机只保留电路板 + 3 级电路芯片 + 精英芯片处理核心')
})
