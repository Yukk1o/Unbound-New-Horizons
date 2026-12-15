// ============================================================
// Unbound 整合包 · 配方改造（轻硬核档 + 星舰造价分级）
// 生成：WorkBuddy · 2026-11-22（v2：修正 Rhino 变量重声明报错）
// 设计蓝图：科技树蓝图_Unbound_v1.2.md
//
// 难度结构：
//   T1 破碎  → EnderIO 破碎机把矿打成粉（原版就有）
//   T2 合金  → EnderIO 合金炉：粉末 → 部件（本文件第2节）
//   T3 装配  → ltxi 装配机：部件 → 组件（本文件第3节）
//   T4 星舰  → ltxi 装配机：星舰结构件（本文件第4节）
//   打怪线保留：耐热砖的怪物变体配方没删，冒险路线照旧
//
// 写法说明：helper 函数放在脚本顶层（不用 const/箭头函数写在 if 块里），
// 因为 KubeJS 7 的 Rhino 引擎对块内 const 重复声明会直接抛异常，
// 一抛异常整个 recipes 事件后面的配方全部不执行。
//
// 改完 /reload 即生效
// ============================================================

const hasEIO = Platform.mods['enderio'] != null
const hasLTXI = Platform.mods['ltxi'] != null
const hasEU = Platform.mods['excessive_utilities'] != null

// EnderIO 合金炉配方助手：inputs = [{n:数量, tag:'c:dusts/iron'} 或 {n:数量, item:'xxx:id'}]
function _eioAlloy(event, energy, exp, inputs, outId, outCount) {
	global.poolApi.regPoolRecipe(event, {
		type: 'enderio:alloy_smelting',
		energy: energy,
		experience: exp,
		inputs: inputs.map(i => (i.tag ? { count: i.n, tag: i.tag } : { count: i.n, item: i.item })),
		output: { count: outCount, id: outId }
	})
}

// ltxi 装配机配方助手（2026-12-05 起为 no-op）
//   LT 电路芯片装配机只保留电路链 4 条（circuit_board / t1 / t2 / t3），
//   统一在 unbound_basic_assembler_recipes.js 的 LT_KEEP 里补回；
//   原先经本助手注册的 5 条（八进电容 / unbound 电路板 / 涡轮泵 / 航电 / 聚变线圈）
//   已整体搬到基础装配机（unbound:assembling），此处保留空函数只为调用点不报错。
function _lxAsm(event, ingredients, results) {
}

// Unbound 破碎机 → EnderIO 破碎机 迁移表
// 格式：[输入物品, 能量, 产出物品, 产出数量]
// （纯原版产物与原料矿的 9 条不迁移：EnderIO 自带同功能配方）
const _CRUSH_MIGRATE = [
	['unbound:raw_adamant', 1600, 'unbound:adamant_dust', 2],
	['unbound:fire_opal', 1600, 'minecraft:amethyst_shard', 3],
	['unbound:shore_evaporite', 1600, 'unbound:benzene_cocrystal', 1],
	['unbound:giant_bone', 1600, 'minecraft:bone_meal', 6],
	['unbound:fulgurite', 1600, 'unbound:charged_glass', 1],
	['unbound:hive_cap', 1600, 'minecraft:chorus_fruit', 2],
	['unbound:scorched_crust', 1600, 'unbound:cinder_briquette', 2],
	['unbound:air_filter', 2400, 'unbound:copper_dust', 1],
	['unbound:circuit_board', 2400, 'unbound:copper_dust', 1],
	['unbound:compressor', 3200, 'unbound:copper_dust', 7],
	['unbound:copper_gear', 2400, 'unbound:copper_dust', 1],
	['unbound:copper_tube', 2400, 'unbound:copper_dust', 2],
	['unbound:raw_dense_iron', 1600, 'unbound:dense_iron_dust', 2],
	['unbound:nozzle', 3200, 'unbound:iron_dust', 1],
	['unbound:hull_plate', 2000, 'minecraft:iron_nugget', 3],
	['unbound:raw_galena', 1600, 'unbound:lead_dust', 2],
	['unbound:facet_dust', 1600, 'unbound:lumen_dust', 1],
	['unbound:methane_ice', 1600, 'unbound:methane_crystal', 2],
	// 2026-12-05 移除：核心样本 / 奥卡托盐 → 旧泡碱（改由 kubejs:natron_dust 地球矿链产出）
	// 2026-12-05 移除：撞击玻璃 → 光学玻璃（光学玻璃已改纯化学合成，任何研磨旁路都不留）
	['unbound:glass_shards', 1600, 'minecraft:quartz', 2],
	['unbound:metal_frost', 1600, 'unbound:raw_galena', 1],
	['unbound:living_gold', 1600, 'minecraft:raw_gold', 3],
	['unbound:hematite_gravel', 1600, 'minecraft:raw_iron', 2],
	['unbound:moonstone', 1600, 'unbound:selenite_shard', 2],
	['unbound:soul_cinder', 1600, 'unbound:soul_briquette', 2],
	['unbound:primordial_matter', 1600, 'unbound:stardust', 4],
	['unbound:mycel_felt', 1600, 'minecraft:string', 3],
	['unbound:golden_sulfide', 1600, 'unbound:sulfur', 3],
	['unbound:io_red_sulfur', 1600, 'unbound:sulfur', 2],
	['unbound:io_sulfur', 1600, 'unbound:sulfur', 2],
	['unbound:sulfur_crust', 1600, 'unbound:sulfur', 2],
	// 2026-12-06 移除：钛铁矿原矿 → 钛铁矿粉 直磨（绕过碎块环节，玩家应走碎块→污浊粉→洗净）
	// ['unbound:raw_ilmenite', 1600, 'unbound:titanium_dust', 2],
	['unbound:raw_verdigris', 1600, 'unbound:verdigris_dust', 2],
	['unbound:raw_wraith_iron', 1600, 'unbound:wraith_iron_dust', 2],
	['unbound:turbopump', 3200, 'unbound:copper_dust', 6],
	['unbound:valve', 2400, 'unbound:copper_dust', 3]
]

ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// 1. 删除"白给"配方
	// --------------------------------------------------------
	// 关键组件的原版合成全部移除（后面用机器配方补回）
	// 2026-12-05：heat_tile 的两个怪物变体（basalt_scute / crawler_plate）也一并删除，
	//   隔热瓦现在只允许 MMCR 电弧合金炉产出，见 unbound_rocket_components.js
	;[
		'unbound:hull_plate',
		'unbound:wiring',
		'unbound:heat_tile',
		'unbound:copper_gear',
		'unbound:copper_tube',
		'unbound:turbopump',
		'unbound:avionics',
		'unbound:fusion_coil'
	].forEach(id => event.remove({ id: id }))

	// 机器核心 MK2（unbound:machine_core_mk2）配方删除（2026-12-13 用户拍板）
	//   原配方：工作台 shaped，wiring×2 + moonstone×4 + circuit_board + stardust×2
	//   产物 machine_core_mk2 是 unbound 一整条 mk2→mk3→mk4 升级链的核心材料，
	//   删除后 mk2 及以上机器/储罐不再可合成；id + output 双过滤防代码生成配方 id 漂移
	event.remove({ id: 'unbound:machine_core_mk2' })
	event.remove({ output: 'unbound:machine_core_mk2' })

	// 齿轮浇铸封禁（2026-11-29）：匠魂铸件台金/沙铸模 + 熔铜 → c:gears/copper（=航天级合金齿轮）
	//   唯一获取 = MMCR 基础冲压机，浇铸路线一并封死
	event.remove({ id: 'modernfoundry:smeltery/casting/metal/copper/gear_gold_cast' })
	event.remove({ id: 'modernfoundry:smeltery/casting/metal/copper/gear_sand_cast' })

	// 冶炼炉控制器配方改版 + 焦黑铸造盆配方删除（2026-12-15 用户要求）
	//   焦黑铸造盆 modernfoundry:seared_basin ← 工作台 shaped（# = seared_brick）：删除
	//   冶炼炉控制器 modernfoundry:smeltery_controller：
	//     删旧浇铸（熔铜 + 焦黑砖），改用【熔铸炉体系】产出 = 熔融铜 + 焦褐砖铸模
	//     焦黑盆/焦褐盆共用同一 CASTING_BASIN 配方表 → 两种盆都能接；cast 用焦褐砖决定配方匹配，
	//     retextured 按放入的砖自动上贴图。熔铸炉控制器 foundry_controller、焦褐盆 scorched_basin 不动。
	//   2026-12-15 修正：流体不能用熔融黑曜石——那会和熔铸炉控制器
	//     （foundry_controller = 熔融黑曜石 1000 + 焦褐砖铸模）完全同料同模，铸造盆里两条配方冲突。
	//   注意：不能再用 output:'...smeltery_controller' 兜底删，否则下面新加的配方会被一起删掉。
	event.remove({ id: 'modernfoundry:smeltery/casting/seared/smeltery_controller' })
	event.remove({ id: 'modernfoundry:smeltery/seared/basin' })
	event.remove({ output: 'modernfoundry:seared_basin' })

	// 冶炼炉控制器新配方：熔融铜 360mB + 焦褐砖铸模 → smeltery_controller（retextured 浇铸盆）
	//   参数沿用冶炼炉控制器原浇铸（熔铜 360、cooling 100、cast 消耗），铸模走焦褐砖体系
	// 关键：retextured_casting_basin 的解码器要求 JSON 内自带 id 字段（原版配方都带），
	//   只用 KubeJS 的 .id() 注入会导致 "Unable to fetch id from context" 解析失败、配方被丢弃。
	event.custom({
		type: 'modernfoundry:retextured_casting_basin',
		id: 'kubejs:modernfoundry/smeltery_controller_from_foundry',
		cast: { tag: 'modernfoundry:foundry_bricks' },
		cast_consumed: true,
		cooling_time: 100,
		fluid: { amount: 360, tag: 'c:molten_copper' },
		result: 'modernfoundry:smeltery_controller'
	}).id('kubejs:modernfoundry/smeltery_controller_from_foundry')

	// 星舰四大结构件：space/rift/vent 三个变体配方全部删除（按产出删，一网打尽）
	;['ship_core', 'ship_cockpit', 'ship_frame', 'ship_drive'].forEach(o =>
		event.remove({ output: 'unbound:' + o })
	)

	// ltxi 基础电路 T1/T2：【保留工作台配方！】装配机本体=T2电路+光学件+聚合锭，
	// 光学件=T2电路，T2=T1电路——这条入门梯必须全程手搓可达，删了就死锁
	// （难度提升靠外围：铜齿轮/铜管/配线/船体板机器化 + 电路板机器化 + 光学玻璃机器化）

	// unbound 电路板：删普通工作台版（铜板+配线+石英手搓太白给）
	// 保留 unbound:circuit_board_etched（酸液蚀刻版）当冒险线
	// 装配机版：需要先造出装配机（T1/T2手搓→装配机→电路板），等级自洽
	// 2026-11-23：本体配方是代码生成的，id 兜底不一定匹配 → 三重过滤全删（id + shapless + shaped）
	event.remove({ id: 'unbound:circuit_board' })
	event.remove({ type: 'minecraft:crafting_shaped', output: 'unbound:circuit_board' })
	event.remove({ type: 'minecraft:crafting_shapeless', output: 'unbound:circuit_board' })

	// 光学玻璃：熔炉/高炉配方全删（2026-11-29 用户拍板：仅限合金炉烧炼），
	// 唯一烧炼来源 = EIO 合金炉 + MMCR 电弧合金炉（glass_blend + 石英粉）；交易获得全部封禁
	event.remove({ id: 'unbound:optical_glass_from_glass_blend' })
	event.remove({ id: 'unbound:optical_glass_from_glass_blend_from_blasting' })
	event.remove({ id: 'unbound:optical_glass_from_tektite' })
	event.remove({ id: 'unbound:optical_glass_from_tektite_from_blasting' })

	// --------------------------------------------------------
	// 1.5 粉碎机统一：Unbound 自家破碎机（低效）退役
	//     全部粉碎功能迁移到 EnderIO 破碎机（SAG Mill，见迁移表 _CRUSH_MIGRATE）
	//     纯原版产物的几条（骨头粉/烈焰粉/沙/沙砾）EnderIO 已有同功能配方，直接删不迁移
	//     整段包在 hasEIO 里：万一卸载 EnderIO，Unbound 原破碎机自动恢复工作
	// --------------------------------------------------------
	if (hasEIO) {
		event.remove({ type: 'unbound:crushing' })
		event.remove({ type: 'unbound:crushing_by_tag' })
		// 机器本体配方也删：mk1 拿不到，mk2（mk1 升级而来）一并退役
		event.remove({ id: 'unbound:crusher_mk1' })
		event.remove({ id: 'unbound:crusher_mk2' })
	}

	// --------------------------------------------------------
	// 1.5b Unbound 自动装配机（Auto-Assembler Mk1-4）退役
	//     组件材料线已全部迁出：6 个基础件→EnderIO 合金炉（第 2 节），
	//       涡轮泵/航电/聚变线圈→ltxi 装配机（第 3 节）
	//     已核实：mk2-4 是 mk1+机器核心+船体板的升级链（删 mk1 即断供），
	//       且没有任何其他配方拿装配机当材料（空间站工作台的"装配台"只是装饰名词）
	//     mk2/3/4 配方一并删除，避免 JEI 里挂着做不出来的死配方
	//     ⚠ 反编译核实：自动装配机只跑 CraftingRecipe/CraftingInput = 纯自动工作台，
	//       AE2 样板供应完爆它 → 彻底退役，散件合成回手搓，自动合成等 T5 AE2
	//     ⚠ 空间站工作台模块内置的那台 assembler_mk1 已通过数据包覆盖结构模板
	//       （kubejs/data/unbound/structure/space/station_own_workshop/0_0.nbt，
	//       palette[6]: unbound:assembler_mk1 → ltxi:assembler）替换为 ltxi 装配机
	// --------------------------------------------------------
	if (hasEIO) {
		event.remove({ id: 'unbound:assembler_mk1' })
		event.remove({ id: 'unbound:assembler_mk2' })
		event.remove({ id: 'unbound:assembler_mk3' })
		event.remove({ id: 'unbound:assembler_mk4' })
	}

	// --------------------------------------------------------
	// 1.6 能量管道统一：EU 传输节点/传输管退役，能量管道只用 EnderIO 导管
	//     物品物流归 AE2，流体/能量归 EnderIO conduit
	//     EU 无线充电器（wireless_fe_battery/transmitter）保留——那是充电工具不是管道
	//     注意：Unbound 的非加工类机器（燃料库/生物反应器/气闸门等）全部原样保留
	// --------------------------------------------------------
	if (hasEU && hasEIO) {
		;[
			'energy_transfer_node', 'energy_retrieval_node',
			'fluid_transfer_node', 'fluid_retrieval_node',
			'item_transfer_node', 'item_retrieval_node',
			'flat_transfer_node_items', 'flat_transfer_node_fluids',
			'transfer_pipe', 'transfer_pipe_filter'
		].forEach(o => event.remove({ output: 'excessive_utilities:' + o }))
	}

	// ltxi 基础电路 T1：配方统一在 unbound_circuit_substrate.js 定义（v2.3 用户定稿 3×3 布局）
	//   本文件不再注册 t1_circuit 的任何配方，只做删除兜底
	event.remove({ id: 'ltxi:shaped_recipes/t1_circuit' })

	// 电浆果（ltxi:spark_fruit）去主世界获取化（2026-12-12 用户定稿：提升难度）
	//   ① 丛林自然生成：kubejs/data/ltxi/neoforge/biome_modifier/jungle_vegetation.json 已清空 features
	//   ② 园艺模拟器自繁（1果不消耗+500mB水→1果）：此处精确删除
	//   ③ 方块掉落 loot_table 保留——杂交产物种下后仍要靠它收获
	event.remove({ id: 'ltxi:garden_simulating/spark_fruit' })

	// --------------------------------------------------------
	// 2. EnderIO 合金炉：T2 粉末工序（输入走标签，任何模组同类粉尘都认）
	// --------------------------------------------------------
	if (hasEIO) {
		// 船体板（蒙皮板）：2026-11-28 用户定稿 —— 合金炉配方已删，唯一来源 = MMCR 基础冲压机
		//   航天级复合材料锭 + 板模具 → 1 板（见 unbound_plate_roller.js 特例段）
		// 配线（unbound:wiring）—— 2026-11-26 用户定稿：合金炉配方已删
		//   旧：2 铜粉 + 1 铁粉 →(EIO 合金炉 1600 FE) 4 根
		//   现：2 低压线圈 + 1 高压线圈 →(IE 工程师装配台 / LT 装配机 / 大装配厂)
		//       → 见 server_scripts/unbound_wiring.js
		// 耐热砖：2026-12-05 起 EIO 单体合金炉版已删，隔热瓦唯一来源 = MMCR 电弧合金炉
		//   （unbound_arc_alloy_full.js：黑曜石粉×1 + 铁粉×2 + 煤粉×1 → 2 块 / 3200FE）
		// 陶瓷隔热胚（2026-11-25 用户定稿）：下界砖×3 + 黏土球×3 + 岩浆膏×3 → ×3
		//   高耐火配料（下界砖耐火骨料 + 岩浆膏蓄热），普通熔炉烧不了，合金炉限定
		_eioAlloy(event, 4800, 0.5, [{ n: 3, item: 'minecraft:nether_brick' }, { n: 3, item: 'minecraft:clay_ball' }, { n: 3, item: 'minecraft:magma_cream' }], 'kubejs:ceramic_insulator_blank', 3)
		// 陶瓷隔热垫：隔热胚×1 → ×1（坯料唯一出路，二次烧结上釉开孔）
		//   隔热垫的手搓配方（砖×2+燧石）已删 —— 全链只在合金炉
		_eioAlloy(event, 1600, 0.3, [{ n: 1, item: 'kubejs:ceramic_insulator_blank' }], 'kubejs:ceramic_insulator_pad', 1)
		// 铜齿轮（航天级合金齿轮）：2026-11-29 用户定稿已删 —— 唯一来源 = MMCR 基础冲压机（2航天锭+齿轮模具→2）
		// 铜管：2026-12-06 用户定稿 —— 合金炉配方已删
		//   旧：3 铜粉 →(EIO 合金炉 1600FE) 2 根
		//   现：2 铜锭 + 弹壳模具 →(IE 金属冲压机 / MMCR 冲压机) 1 根
		//       见 unbound_plate_roller.js「铜管」段（IE 与 MMCR 双版本）
		// 光学玻璃：2026-12-05 用户定稿 —— 合金炉配方已删，改化学合成
		//   沙 → 熔融二氧化硅 → 反应釜配料 → 熔融光学玻璃 → 流体固化机 → 光学玻璃
		//   见 unbound_optical_glass.js

		// 粉碎迁移：Unbound 破碎机的全部功能搬进 SAG Mill（输入产出原样保留）
		_CRUSH_MIGRATE.forEach(r =>
			global.poolApi.regPoolRecipe(event, {
				type: 'enderio:sag_milling',
				energy: r[1],
				input: { item: r[0] },
				outputs: [{ chance: 1.0, item: { count: r[3], id: r[2] } }]
			})
		)

		// Abyssia 星球矿进 SAG Mill：矿→原矿富集，chance 结构让研磨球生效
		//   无球期望 2.0；顶配末影钢球（乘数2.4）→ 期望约 2.2~2.4
		;[
			['abyssia:cobalt_ore', 'abyssia:raw_cobalt'],
			['abyssia:vanadium_ore', 'abyssia:raw_vanadium'],
			['abyssia:manganese_ore', 'abyssia:raw_manganese'],
			['abyssia:manganese_nodules', 'abyssia:raw_manganese'],
			['abyssia:molybdenum_ore', 'abyssia:raw_molybdenum'],
			['abyssia:deep_nickel_ore', 'abyssia:raw_nickel'],
			['abyssia:platinum_ore', 'abyssia:raw_platinum'],
			['abyssia:tellurium_ore', 'abyssia:raw_tellurium'],
			['abyssia:tungsten_ore', 'abyssia:raw_tungsten'],
			['abyssia:yttrium_ore', 'abyssia:raw_yttrium']
		].forEach(r =>
			global.poolApi.regPoolRecipe(event, {
				type: 'enderio:sag_milling',
				energy: 2400,
				input: { item: r[0] },
				outputs: [
					{ item: { count: 1, id: r[1] } },
					{ chance: 1.0, item: { count: 1, id: r[1] } }
				]
			})
		)
		// 硫矿：消耗品，稍宽裕（期望 4）
		global.poolApi.regPoolRecipe(event, {
			type: 'enderio:sag_milling',
			energy: 2000,
			input: { item: 'abyssia:sulfur_ore' },
			outputs: [
				{ item: { count: 3, id: 'abyssia:sulfur' } },
				{ chance: 0.5, item: { count: 2, id: 'abyssia:sulfur' } }
			]
		})
	}

	// --------------------------------------------------------
	// 2.6 研磨机等级：SAG Mill（T1）/ IE 粉碎机（T2）/ ltxi 研磨机（T3）
	//     SAG：1 原矿 + 33%（磨珠可到 2.4x）
	//     IE ：2 粉尘 + 10% 副产粉
	//     ltxi：3 矿粒（矿粒烧结 1:1 出锭）+ 35% 概率原矿 = 3x 起步
	//
	//     ⚠ v2 修正（2026-11-23，用户实查 JEI 只剩几条后定稿）：
	//     旧版把 ltxi 的 25 条通用矿/原矿配方整批删了，理由是"和 SAG 重复"，
	//     结果 T3 研磨机只剩十来条园艺杂项（生物质/染料/深板岩），顶级机器反而不如
	//     T1 的 SAG 能干。实际 ltxi 出的是"矿粒"（pebbles，烧结 1 粒 = 1 锭），
	//     跟 SAG 出"原矿/粉"根本不是同一种产物，谈不上重复 → 恢复 21 条：
	//       矿 14 条：煤/铜/远古残骸/钻石/绿宝石/金/铁/青金石/铅/镍/石英/红石/银/铀
	//       原矿 7 条：铜/金/铁/铅/镍/银/铀
	//     仍删除的 6 条：石→圆石、圆石→沙砾（纯转换，SAG 已有）＋ 锇/锡 4 条（见下）
	//
	//     钛/铌保持加强版：3 矿粒必出 + 35% 概率原矿（原版是 3 矿粒 / 2 矿粒）
	// --------------------------------------------------------
	if (hasEIO && hasLTXI) {
		event.remove({ id: 'ltxi:grinding/cobblestone' })
		event.remove({ id: 'ltxi:grinding/gravel' })
		// LTX 粉碎机机器本体：工作台合成删除（2026-12-11 用户要求——
		// 粉碎职责已由 unbound/IE/Mek 粉碎机承担，本体不再可合成，仅存档遗留）
		event.remove({ id: 'ltxi:shaped_recipes/grinder' })
		// 锇/锡：2026-12-15 起锡矿/锡锭统一保留 MEK 且已挂 c:ingots/tin，
		// 但这两家的矿粒仍保持删除——锡链由 MEK 原生处理承担，不额外开 LT 研磨双轨。
		event.remove({ id: 'ltxi:grinding/grind_osmium_ores' })
		event.remove({ id: 'ltxi:grinding/grind_raw_osmium_materials' })
		event.remove({ id: 'ltxi:grinding/grind_tin_ores' })
		event.remove({ id: 'ltxi:grinding/grind_raw_tin_materials' })

		// 铅/镍/银/铀：ltxi 只做了 vanilla 系的矿粒烧结，这四种漏了 →
		// 补烧结（1 粒 → 1 锭），否则恢复的研磨配方出来的是死物品
		if (Platform.mods['immersiveengineering'] != null) {
			;[
				['ltxi:lead_ore_pebbles', 'mekanism:ingot_lead'],
				['ltxi:nickel_ore_pebbles', 'immersiveengineering:ingot_nickel'],
				['ltxi:silver_ore_pebbles', 'immersiveengineering:ingot_silver'],
				['ltxi:uranium_ore_pebbles', 'mekanism:ingot_uranium']
			].forEach(p => {
				event.smelting(p[1], p[0]).xp(0.5).cookingTime(200)
				event.blasting(p[1], p[0]).xp(0.5).cookingTime(100)
			})
		}

		// 钛/铌加强版（删原 3x 配方换这个；raw 原矿是 grinding 的 chance 副产物）
		event.remove({ id: 'ltxi:grinding/grind_titanium_ores' })
		event.remove({ id: 'ltxi:grinding/grind_niobium_ores' })
		event.remove({ id: 'ltxi:grinding/grind_raw_titanium_materials' })
		event.remove({ id: 'ltxi:grinding/grind_raw_niobium_materials' })
		;[
			['c:ores/titanium', 'ltxi:titanium_ore_pebbles', 'ltxi:raw_titanium'],
			['c:ores/niobium', 'ltxi:niobium_ore_pebbles', 'ltxi:raw_niobium'],
			['c:raw_materials/titanium', 'ltxi:titanium_ore_pebbles', 'ltxi:raw_titanium'],
			['c:raw_materials/niobium', 'ltxi:niobium_ore_pebbles', 'ltxi:raw_niobium']
		].forEach(r =>
			global.poolApi.regPoolRecipe(event, {
				type: 'ltxi:grinding',
				ingredients: [{ count: 1, tag: r[0] }],
				item_results: [
					{ count: 3, id: r[1] },
					{ chance: 0.35, count: 1, id: r[2], priority: 'secondary' }
				]
			})
		)
	}

	// --------------------------------------------------------
	// 2.7 机器本体分级锁（格雷式材料链）
	//     入门三件套（破碎机/合金炉/斯特林发电机）本体必须嵌入 basic 电容
	//     材料链：深挖深板岩 → 火上工艺烧无限微粒 → 电容（微粒+铜+金粒）→ 机器
	//     之后每台机器按等级消费上一级的产线产物：
	//       T1 三件套 ← basic电容（无限微粒）
	//       T2 ltxi 研磨机 ← T1电路+钛齿轮
	//       T3 ltxi 装配机 ← T2电路+光学件（要 T2 电路）
	//       T4 星舰结构件 ← 装配机（T2电路+航电+聚合锭）
	//     电容 bank 三级（basic/advanced/vibrant）仍是 EnderIO 自带升级链，机器速度随电容升档
	// --------------------------------------------------------
	if (hasEIO) {
		event.remove({ id: 'enderio:sag_mill' })
		event.remove({ id: 'enderio:alloy_smelter' })
		event.remove({ id: 'enderio:stirling_generator' })
		// 破碎机：燧石位换成电容（燧石本来就是磨盘替代物）
		// 2026-11-23：电容位放开成「任意 1 级电容」标签（basic / EVO 基岩粉 / EVO 银质）
		// 2026-11-24：两侧铁锭×2 → 铁板×2（用户定稿；本段最终被 unbound_ie_bridge.js 覆盖为同款）
		event.shaped('enderio:sag_mill', ['GCG', 'IVI', 'OPO'], {
			G: '#c:gears/iron', C: '#c:capacitors/tier_1', I: '#c:plates/iron',
			O: '#c:obsidians', P: 'minecraft:piston', V: 'enderio:void_chassis'
		})
		// 合金炉：顶行燧石位换成电容；底行黑曜石 → 基础机身外壳（2026-11-23 用户定稿）
		event.shaped('enderio:alloy_smelter', ['GCG', 'FVF', 'IOI'], {
			G: '#c:gears/iron', C: '#c:capacitors/tier_1', F: 'minecraft:furnace',
			I: '#c:ingots/iron', O: 'kubejs:plate_roller_casing', V: 'enderio:void_chassis'
		})
		// 斯特林发电机：顶行熔炉位换成电容；底行深板岩 → 基础机身外壳，
		//   两侧黑曜石 → 锅炉（2026-11-23 用户定稿：锅炉=康铜板×7+高炉，见 unbound_aircraft_boiler.js）
		//   机身外壳 = IE 钢板×4 无序合成，属 IE 阶段产物，不会造成死锁
		//   2026-11-24：两侧铁锭×2 → 铁板×2（与半自磨机同规格）
		event.shaped('enderio:stirling_generator', ['GCG', 'IVI', 'ODO'], {
			G: '#c:gears/iron', C: '#c:capacitors/tier_1', I: '#c:plates/iron',
			O: 'immersive_aircraft:boiler', D: 'kubejs:plate_roller_casing', V: 'enderio:void_chassis'
		})
	}

	// --------------------------------------------------------
	// 2.7b EVO 简易斯特林发电机：删除配方（2026-11-23 用户定稿）
	//   enderio_evolution:simple_stirling_generator = 熔炉+活塞+石砖+铁齿轮+简易机框，
	//   比 EIO 斯特林便宜一档且不过 1 级电容门槛 → 会绕过 T1 电源梯度，直接删
	//   ⚠ 副作用：EVO「基础无限发电机」的机器升级配方（basic_infinity_generator）
	//     以它为基础件，删后该升级在 JEI 里会显示为做不出来；
	//     需要保留这条线的话，可把基础件改挂 enderio:stirling_generator
	// --------------------------------------------------------
	if (Platform.mods['enderio_evolution'] != null) {
		event.remove({ id: 'enderio_evolution:simple_stirling_generator' })
		event.remove({ id: 'enderio_evolution:machine/simple_stirling_generator' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'enderio_evolution:simple_stirling_generator' })
		// 兜底：EVO 的机器配方走自定义类型 machine_upgrade，按 输出 删最稳
		event.remove({ type: 'enderio_evolution:machine_upgrade', output: 'enderio_evolution:simple_stirling_generator' })
	}

	// --------------------------------------------------------
	// 2.7c EU 电炉：删除配方（2026-11-23 用户定稿）
	//   核实：EIO 合金炉通过 RecipeManagerMixin 把全部 minecraft:smelting 配方
	//     转成 is_smelting=true 的 AlloySmeltingRecipe（模式 FURNACE/ALL 可跑），
	//     即「合金炉 = 原版熔炉全配方 + 合金」，EU 电炉功能被完全覆盖 → 冗余，删
	//   原配方：砖块×8 + machine_block；无其他配方引用它当材料，删除安全
	// --------------------------------------------------------
	if (hasEU) {
		event.remove({ id: 'excessive_utilities:furnace' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'excessive_utilities:furnace' })
		event.remove({ type: 'minecraft:crafting_shapeless', output: 'excessive_utilities:furnace' })
	}

	// --------------------------------------------------------
	// 2.7d EU 太阳能板：删除配方（2026-11-24 用户定稿）
	//   EU 的太阳能板产的是 GP（网格电力），不是 FE —— 本包 FE 电网只留
	//   EIO 光伏 / IE 热传导 / IE 柴油机三条线，GP 那套"免维护白电"不进主线，
	//   否则玩家会在屋顶点一排 GP 板绕过整个发电阶段
	//   原配方：青金石×3 + 抛光石×2 + 共振红石晶体 → 太阳能板×3
	//   只删配方不删方块：存档/结构里已存在的板子保留，变成捡到才有用的收藏品
	//   ⚠ EU 另有「月光面板」(lunar_panel) 同属 GP 体系，用户本次只点名太阳能面板，未动
	// --------------------------------------------------------
	if (hasEU) {
		event.remove({ id: 'excessive_utilities:solar_panel' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'excessive_utilities:solar_panel' })
	}

	// --------------------------------------------------------
	// 2.7e EU 风力/水力发电机：删除配方（2026-11-25 用户定稿）
	//   两台都是 GpSourceBlockEntity（纯 GP 网格电力源），不产 FE、无 GP→FE 桥，
	//   发电调平已改走 IE 风车/水车 + 动能发电机路线（dynamo_output=60），
	//   这两台 GP 白电留着只会误导玩家 → 删配方
	//   原配方均为：烧制石×5 + 红石齿轮 + 共振红石晶体（shaped）
	//   只删配方不删方块：存档里已放置的保留，变成收藏品
	// --------------------------------------------------------
	if (hasEU) {
		event.remove({ id: 'excessive_utilities:wind_mill' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'excessive_utilities:wind_mill' })
		event.remove({ id: 'excessive_utilities:water_mill' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'excessive_utilities:water_mill' })
	}

	// --------------------------------------------------------
	// 2.8 EU（Excessive Utilities）机器链上移：三模组机器树合并成一棵
	//     EU 原版 machine_block（箱子+铁+红石）太白给，16台发电机几乎零门槛
	//     改造后 EU 机器全部消费 EnderIO 电容链：
	//       生存者发电机（T0，2026-11-23 已删配方，见 2.9）→ 斯特林(T1电容链)
	//       → EU furnace系发电机(T1.5, machine_block=要电容) → 岩浆/超频/末影系(T2+)
	//     redstone_gear（EU 磨系转动件）也挂无限微粒
	//     采石场（末影眼+钻石矩阵）门槛本来就高，不动；采矿三阶分级见 2.12
	// --------------------------------------------------------
	if (hasEIO && hasEU) {
		event.remove({ id: 'excessive_utilities:machine_block' })
		// machine_block：铁×3 + 任意1级电容 + 红石中继器 + 四角圆石
		//   2026-11-23 用户定稿：电路板 → 红石中继器；电容放开成标签
		//   2026-11-24 用户定稿：四个角的铁锭 → 圆石（SIS / ICI / SRI）
		event.shaped('excessive_utilities:machine_block', ['SIS', 'ICI', 'SRI'], {
			I: '#c:ingots/iron', S: 'minecraft:cobblestone',
			C: '#c:capacitors/tier_1', R: 'minecraft:repeater'
		})
		event.remove({ id: 'excessive_utilities:redstone_gear' })
		// 红石齿轮：木板+红石火把+无限微粒（EU 磨系的转动件也要过 EnderIO 材料链）
		event.shapeless('excessive_utilities:redstone_gear', [
			'minecraft:redstone_torch', '#minecraft:planks', 'enderio:grains_of_infinity'
		])
	}

	// --------------------------------------------------------
	// 2.8b 生存者发电机：删除配方（2026-11-23 用户定稿）
	//   原为唯一不经 machine_block 的 T0 电源（圆石+熔炉+铁+红石）
	//   删掉后所有电源统一从 basic 电容链进入，EU 发电机树只剩 T1 熔炉系起步
	// --------------------------------------------------------
	if (hasEU) {
		event.remove({ id: 'excessive_utilities:survivalist_generator' })
		event.remove({ type: 'minecraft:crafting_shaped', output: 'excessive_utilities:survivalist_generator' })
		event.remove({ type: 'minecraft:crafting_shapeless', output: 'excessive_utilities:survivalist_generator' })
	}

	// --------------------------------------------------------
	// 2.9 EU 发电机梯队（格雷式：机器按运作方式+性能排级，本体吃 EnderIO 电容链）
	//
	//   2026-11-23 用户定稿：删除生存者发电机配方（原 T0 无门槛电源）
	//     → 首个电源改为 EIO 斯特林发电机 / EU 熔炉发电机（都要过 basic 电容链）
	//   能量数值（config/excessive_utilities-server.toml，重启游戏生效）：
	//     (删除) 生存者发电机 5 FE/t
	//     T1 熔炉发电机     40 FE/t，煤=16万FE（同样总能量，8倍功率 = 明确升级方向）
	//     T2.5 超频发电机   FE/燃烧刻 40→60：牺牲总能量换高功率吞吐
	//   燃料密度（本节数据包配方改写，/reload 生效）：
	//     T2 爆炸发电机：2026-12-03 起燃料表只留工业TNT（120 FE/t），原版 TNT/火药全删
	//     其余燃料（岩浆100FE/mB、末影之眼25.6万、下界之星960万）档位合理，保留
	//
	//   本体配方树（T1.5 杂主题发电机保持廉价不动，从 T2 起挂电容）：
	//     T0   生存者发电机：【2026-11-23 用户定稿 = 删除配方，不再提供】
	//     T1   熔炉发电机 = machine_block（已挂basic电容）+熔炉 —— 12个变体的基底
	//     T1.5 料理/粉红/黏液/寒冰/死亡发电机：基底熔炉发电机，杂燃料玩具机，保持廉价
	//     T2   岩浆/爆炸/药水发电机   ← basic 电容（岩浆改为挂熔炉发电机基底，成升级链）
	//     T2   岩浆/爆炸/药水发电机   ← basic 电容（岩浆改为挂熔炉发电机基底，成升级链）
	//     T2.5 末影/超频发电机       ← double_layer 电容 + T2 电路×2
	//     T3   附魔提取/口臭发电机    ← double_layer 电容 + T2 电路×2
	//     T3   炽热红石发电机         ← 基底岩浆发电机 + double_layer 电容 + T2 电路×2（岩浆→红石升级链）
	//     T4   下界之星发电机         ← octadic 电容 + T3 电路×2（4000 FE/t，顶配）
	//     彩虹发电机：双斜面彩蛋配方，不动
	// --------------------------------------------------------
	if (hasEU && hasEIO && hasLTXI) {
		// ---- T2：basic 电容档（T2 起挂电容；电路板由 machine_block 底座统一承担）----
		// 岩浆发电机：2026-12-04 用户改定 —— 不再是"熔炉发电机基底"升级链，
		// 改为整机用现代化机器外壳 + 通用零部件拼装（1 外壳 / 1 芯片 / 2 传送带 / 1 泵 / 1 活塞）
		// 摆法左右对称：上排 带-壳-带，下排 泵-芯-塞
		event.remove({ id: 'excessive_utilities:magmatic_generator' })
		event.shaped('excessive_utilities:magmatic_generator', ['BAB', 'PCT'], {
			A: 'kubejs:modern_machine_casing', C: '#c:circuits/lv',
			B: 'kubejs:basic_conveyor_belt', P: 'kubejs:basic_electric_pump',
			T: 'kubejs:basic_electric_piston'
		})
		// 爆炸发电机：2026-12-03 用户改定 —— 机器恢复，燃料表只认工业TNT（见下方燃料段）
		// 2026-12-04 用户再改定配方：1 机器外壳 / 1 芯片 / 2 传送带 / 2 活塞 / 2 复合材料板
		// 摆法左右对称：上排 板-塞-板，中排 带-芯-带，底排 空-壳-空
		event.remove({ id: 'excessive_utilities:explosive_generator' })
		event.shaped('excessive_utilities:explosive_generator', ['PTP', 'WCW', ' A '], {
			P: 'kubejs:composite_alloy_plate', T: 'kubejs:basic_electric_piston',
			W: 'kubejs:basic_conveyor_belt', C: '#c:circuits/lv',
			A: 'kubejs:modern_machine_casing'
		})
		event.remove({ id: 'excessive_utilities:potion_generator' })
		event.shaped('excessive_utilities:potion_generator', ['BCB', 'BSB', 'RMR'], {
			B: '#c:rods/blaze', C: '#c:capacitors/tier_1', S: 'minecraft:brewing_stand',
			R: '#c:dusts/redstone', M: 'excessive_utilities:furnace_generator'
		})

		// ---- T2.5 / T3：double_layer 电容档 + T2 电路×2（D = ltxi:t2_circuit）----
		event.remove({ id: 'excessive_utilities:ender_generator' })
		event.shaped('excessive_utilities:ender_generator', ['ECE', 'EOE', 'DMD'], {
			E: '#c:ender_pearls', C: 'enderio:double_layer_capacitor', O: '#c:obsidians/normal',
			D: '#c:circuits/mv', M: 'excessive_utilities:furnace_generator'
		})
		// 2026-12-06 电网平衡：超频发电机（60 FE/燃烧t，速率超模）删除配方。
		//   保留 remove 压住 jar 原配方，不再用 KubeJS shaped 重发 → 彻底无配方。
		event.remove({ id: 'excessive_utilities:overclocked_generator' })
		event.remove({ id: 'excessive_utilities:disenchantment_generator' })
		event.shaped('excessive_utilities:disenchantment_generator', ['WCW', 'WEW', 'DMD'], {
			W: 'excessive_utilities:magical_wood', C: 'enderio:double_layer_capacitor', E: 'minecraft:enchanting_table',
			D: '#c:circuits/mv', M: 'excessive_utilities:furnace_generator'
		})
		event.remove({ id: 'excessive_utilities:halitosis_generator' })
		event.shaped('excessive_utilities:halitosis_generator', ['PCP', 'PEP', 'DMD'], {
			P: 'minecraft:purpur_block', C: 'enderio:double_layer_capacitor', E: 'minecraft:end_rod',
			D: '#c:circuits/mv', M: 'excessive_utilities:furnace_generator'
		})
		// 2026-12-06 电网平衡：炽热红石发电机（3200 FE/t 超模）删除配方。
		//   保留 remove 压住 jar 原配方，不再用 KubeJS shaped 重发 → 彻底无配方。
		event.remove({ id: 'excessive_utilities:heated_redstone_generator' })
		// 机器配方已删，其专属燃料配方（红石粉+岩浆）也一并清掉，避免 JEI 残留孤立燃料条目
		event.remove({ id: 'excessive_utilities:generator_fuel/heated_redstone/redstone_and_lava' })

		// ---- T4：octadic 电容档 + T3 电路×2（顶配：3200 FE/t 炽热红石之上只有这台 4000 FE/t）----
		event.remove({ id: 'excessive_utilities:nether_star_generator' })
		event.shaped('excessive_utilities:nether_star_generator', ['WCW', 'WSW', 'DMD'], {
			W: 'minecraft:wither_skeleton_skull', C: 'enderio:octadic_capacitor', S: 'minecraft:nether_star',
			D: 'ltxi:t3_circuit', M: 'excessive_utilities:furnace_generator'
		})
	}

	// ---- 燃料数值改写（EU 数据驱动燃料，数据包 JSON 直接覆盖，/reload 生效）----
	// 爆炸发电机（2026-12-03 用户改定）：燃料表**只留工业TNT**
	//   原版火药 / TNT / TNT矿车三条全删（刷怪塔白嫖源），本机只认化工链产物：
	//     工业TNT 2400t @ 560 FE/t = 134.4 万 FE
	//     （工业TNT = 4 份固体炸药 → 折 33.6 万 FE / 份固体炸药；
	//       对比熔炉发电机煤 16 万 @40 FE/t：能量密度更高，功率为 14 倍）
	// 死亡发电机：骨头块(=9骨粉) 原本6万反而低于9骨粉的7.2万，修成8万
	if (hasEU) {
		;[
			'generator_fuel/explosive/gunpowder',
			'generator_fuel/explosive/tnt',
			'generator_fuel/explosive/tnt_minecart',
			'generator_fuel/death/bone_blocks'
		].forEach(id => event.remove({ id: 'excessive_utilities:' + id }))
		global.poolApi.regPoolRecipe(event, {
			type: 'excessive_utilities:single_item_fuel', duration: 2400, fe_per_tick: 560,
			generator_type: 'explosive', ingredient: { item: 'unbound:industrial_tnt' }
		})
		global.poolApi.regPoolRecipe(event, {
			type: 'excessive_utilities:single_item_fuel', duration: 400, fe_per_tick: 200,
			generator_type: 'death', ingredient: { tag: 'c:storage_blocks/bone_meal' }
		})
		// 岩浆发电机：2026-12-06 用户改定 100 → 380 FE/t
		event.remove({ id: 'excessive_utilities:generator_fuel/magmatic/lavas' })
		global.poolApi.regPoolRecipe(event, {
			type: 'excessive_utilities:magmatic_fuel', duration: 1, fe_per_tick: 380,
			ingredient: { amount: 1, tag: 'c:lava' }
		})
	}

	// --------------------------------------------------------
	// 2.10 矿粉统一：煤粉只有一套 —— EnderIO 标准煤粉（c:dusts/coal）
	//     盘点结果（对着 jar 实查）：
	//       · 金属矿粉只有 EnderIO 有（powdered_iron/gold/copper/tin...），
	//         ltxi 研磨机出的是"矿粒"(ore_pebbles)中间产物，不是粉 → 无冲突
	//       · 真重叠：ltxi:carbon_dust（磨煤/木炭）vs enderio:powdered_coal（SAG磨煤）
	//         碳粉是石板钢（星舰材料链）的原料 → 统一为 c:dusts/coal 标签
	//       · ltxi:deepslate_dust EnderIO 没有对应物 → 不动（研磨机专属产出，
	//         正好维持研磨机 T2 地位：石板钢必须过 T2 研磨机）
	//     改动：碳粉退役（无战利品来源，安全）
	//       1) 删 ltxi 磨煤配方（SAG 煤→煤粉已有内置配方）
	//       2) 石板钢 / 鱼饵升级4 / 鱼饵升级5 三处消费点改吃 c:dusts/coal 标签
	// --------------------------------------------------------
	if (hasLTXI && hasEIO) {
		event.remove({ id: 'ltxi:grinding/carbon_dust' })

		// 石板钢：【IE钢锭】+【煤粉标签】+ 深板岩粉×4 + 氧气 250mB（其余原样）
		//   v2.1 前期延长：铁锭 → IE 钢（焦炉烧焦→鼓风炉炼钢，两道工序的 T1 原料税）
		//   IE 鼓风炉：c:ingots/iron → c:ingots/steel（副产 c:slag，见 unbound_ie_bridge.js）
		event.remove({ id: 'ltxi:material_fusing/slatesteel_ingot' })
		global.poolApi.regPoolRecipe(event, {
			type: 'ltxi:material_fusing',
			craft_time: 400,
			fluid_ingredients: [{ amount: 250, tag: 'c:oxygen' }],
			ingredients: [
				{ count: 1, tag: 'c:ingots/steel' },
				{ count: 1, tag: 'c:dusts/coal' },
				{ count: 4, item: 'ltxi:deepslate_dust' }
			],
			item_results: [{ count: 1, id: 'ltxi:slatesteel_ingot' }]
		})

		// 鱼饵升级 rank4/rank5：原配方 JSON 原样保留，仅 carbon_dust → 煤粉标签
		// 参数：[配方名, 能量, 原rank, T3电路, 石板钢, 线, 煤粉, 染料, 聚合锭, 特殊材料]
		;[
			['epsilon_fishing_lure_4', 1000000, 3, 2, 2, 4, 12, 6, 0, { count: 2, item: 'minecraft:prismarine_crystals' }],
			['epsilon_fishing_lure_5', 2000000, 4, 4, 4, 8, 24, 12, 8, { count: 1, item: 'minecraft:heart_of_the_sea' }]
		].forEach(r => {
			event.remove({ id: 'ltxi:fabricating/equipment_upgrades/' + r[0] })
			var ing = [
				{
					type: 'neoforge:components',
					components: { 'ltxi:equipment_upgrade': { rank: r[2], upgrade: 'ltxi:epsilon_fishing_lure' } },
					count: 1, items: 'ltxi:equipment_upgrade_module', strict: true
				},
				{ count: r[3], item: 'ltxi:t3_circuit' },
				{ count: r[4], item: 'ltxi:slatesteel_ingot' }
			]
			if (r[8] > 0) ing.push({ count: r[8], item: 'ltxi:polymer_ingot' })
			ing.push({ count: r[5], item: 'minecraft:string' })
			ing.push({ count: r[6], tag: 'c:dusts/coal' })
			ing.push({ count: r[7], item: 'ltxi:ltx_lime_pigment' })
			ing.push(r[9])
			global.poolApi.regPoolRecipe(event, {
				type: 'ltxi:fabricating',
				energy_required: r[1],
				group: 'eum/tool',
				ingredients: ing,
				result: {
					components: { 'ltxi:equipment_upgrade': { rank: r[2] + 1, upgrade: 'ltxi:epsilon_fishing_lure' } },
					count: 1, id: 'ltxi:equipment_upgrade_module'
				}
			})
		})
	}

	// --------------------------------------------------------
	// 2.11 火箭/宇航服模块材料梯度（Unbound 载具等级 × 我们的科技树）
	//   等级=硬门槛是 mod 代码写死的（低级船去不了高级星球），改不动；
	//   软惩罚原版自带（没着陆腿→箭体烧毁只剩驾驶舱、过热→模块烧毁）。
	//   这里把"造得起的门槛"按任务等级拉开：
	//   宇航服线（登月装备）吃 T1电路/basic电容；火箭模块线（去行星）吃 T2电路/钛
	// --------------------------------------------------------
	if (hasLTXI && hasEIO) {
		// ---- 宇航服模块（T2：登月装备）—— 原骨架重放，关键件升级 ----
		// [配方ID, pattern, 键表]
		;[
			['unbound:suit_cooler', ['SIS', 'WKW', 'SCS'],
				{ S: 'unbound:copper_sheet', I: 'minecraft:packed_ice', W: 'unbound:wiring', K: 'unbound:compressor', C: '#c:circuits/lv' }],
			['unbound:suit_heater', ['SHS', 'WBW', 'SCS'],
				{ S: 'unbound:copper_sheet', H: 'unbound:heat_tile', W: 'unbound:wiring', B: 'unbound:battery', C: '#c:circuits/lv' }],
			['unbound:suit_recycler', ['SFS', 'FKF', 'SCS'],
				{ S: 'unbound:copper_sheet', F: 'unbound:air_filter', K: 'unbound:compressor', C: '#c:circuits/lv' }],
			['unbound:suit_solar', ['SSS', 'WCW'],
				{ S: 'unbound:solar_cell', W: 'unbound:wiring', C: '#c:circuits/lv' }],
			// 抗酸涂层（金星线）：中心件升为 T1 电路（原为空气滤芯）
			['unbound:suit_coating', ['HSH', 'SCS', 'HSH'],
				{ S: 'unbound:copper_sheet', H: 'unbound:heat_tile', C: '#c:circuits/lv' }],
			// 电池：中心换 basic 电容（原5节电池全换掉太贵，留4节+1电容）
			['unbound:suit_cell', ['WBW', 'BXB', 'WCW'],
				{ W: 'unbound:wiring', B: 'unbound:battery', X: 'enderio:basic_capacitor', C: 'unbound:circuit_board' }],
			// 反重力（木星线，后期）：电路直接上 T2
			['unbound:suit_antigrav', ['SOS', 'WKW', 'SCS'],
				{ S: 'unbound:copper_sheet', O: 'unbound:fire_opal', W: 'unbound:wiring', K: 'unbound:compressor', C: '#c:circuits/mv' }]
		].forEach(r => {
			event.remove({ id: r[0] })
			event.shaped(r[0], r[1], r[2])
		})

		// ---- 火箭模块（T3/T4：去行星装备）—— 原骨架重放，钛/电容/(T1|T2)电路挂进关键格 ----
		;[
			// 着陆腿：2026-12-05 改为基础装配机正式配方（见 unbound_module_landing_gear.js）
			//   原工作台配方 [' A ','GNG','P P'] = 航电 + 钛锭×2 + 喷管 + 船体板×2
			//   → 用户要求：删钛锭×2、删喷管，加入 航天级复合合金材料锭×2
			// 生命维持：基础电路 → T2电路
			['unbound:module_life_support', ['PFP', 'TKT', 'PCP'],
				{ P: 'unbound:hull_plate', F: 'unbound:air_filter', T: 'unbound:suit_tank', K: 'unbound:compressor', C: '#c:circuits/mv' }],
			// 电池组：中心嵌入 basic 电容
			['unbound:module_battery_pack', ['WBW', 'BEB', 'WBW'],
				{ W: 'unbound:wiring', B: 'unbound:battery', E: 'enderio:basic_capacitor' }],
			// 太阳能板：铜齿轮 → 钛锭
			['unbound:module_solar_array', ['SSS', 'WGW', ' P '],
				{ S: 'unbound:solar_cell', W: 'unbound:wiring', G: 'ltxi:titanium_ingot', P: 'unbound:hull_plate' }],
			// 表面扫描仪：航电 → T2电路
			['unbound:module_surface_scanner', [' L ', 'WAW', 'PGP'],
				{ L: 'unbound:polished_lens', W: 'unbound:wiring', A: '#c:circuits/mv', P: 'unbound:hull_plate', G: 'unbound:copper_gear' }],
			// 乘客座：光学玻璃 → 空间站舷窗；羊毛 + 皮革 → 尼龙布（2026-12-05）
			['unbound:module_passenger_seat', ['PGP', 'PWP', 'PLP'],
				{ P: 'unbound:hull_plate', G: 'unbound:station_window', W: 'kubejs:nylon_cloth', L: 'kubejs:nylon_cloth' }]
		].forEach(r => {
			event.remove({ id: r[0] })
			event.shaped(r[0], r[1], r[2])
		})

		// 着陆支架：工作台旧配方（jar 原版「 A /GNG/P P」）统一清掉，
		//   改走基础装配机（unbound:assembling/module_landing_gear，id 不同，不会被这条误删）
		event.remove({ id: 'unbound:module_landing_gear' })

		// shapeless 三件套：追加一个分级材料
		;[
			// 返回段（行星返程保命件）：+ T2 电路
			// 2026-12-05：原版 rocket_engine 配方已删，这里改用登月二级引擎（一台完整引擎总成）
			['unbound:module_return_stage', ['unbound:lunar_engine_b', 'unbound:fuel_tank', 'unbound:avionics', '#c:circuits/mv']],
			// 加副油箱：+ 船体板
			['unbound:module_extra_tank', ['unbound:fuel_tank', 'unbound:valve', 'unbound:copper_tube', 'unbound:hull_plate']],
			// 助推段（省油 20%）：+ 钛锭
			['unbound:module_booster_pack', ['unbound:booster', 'unbound:avionics', 'unbound:valve', 'ltxi:titanium_ingot']]
		].forEach(r => {
			event.remove({ id: r[0] })
			event.shapeless(r[0], r[1])
		})
		// 货舱原配方（8船体板+箱子）成本已够，不动
	}

	// --------------------------------------------------------
	// 2.12 EU 采矿三阶分级（自动采矿/虚空采矿不外挂模组，就地拉档）
	//   机械采矿机（前期自动挖）→ 末影采石场（区块级+9升级）→ 量子采石场（凭空产出的虚空采矿）
	//   末影采石场本体（末影核心+钻石蚀刻矩阵+热能泵）门槛本就到 T3，不动；
	//   9 条升级链要附魔镐当材料，天然分级，不动
	// --------------------------------------------------------
	if (hasEU && hasLTXI && hasEIO) {
		// 机械采矿机：原配方（发射器+共鸣红石晶体+铁镐）太白给，挂 basic 电容 + T1 电路
		event.remove({ id: 'excessive_utilities:mechanical_miner' })
		event.shapeless('excessive_utilities:mechanical_miner', [
			'minecraft:dropper',
			'excessive_utilities:resonating_redstone_crystal',
			'minecraft:iron_pickaxe',
			'#c:capacitors/tier_1',
			'#c:circuits/lv'
		])

		// world_hole 升级（挖穿世界/直透虚空）：石英块→double_layer 电容×2，再嵌 T2 电路，压到 T3.5
		// 原版骨架重放：垃圾桶+升级底座保留
		event.remove({ id: 'excessive_utilities:ender_quarry_world_hole_upgrade' })
		event.shaped('excessive_utilities:ender_quarry_world_hole_upgrade', [' T ', 'QCQ', ' B '], {
			T: 'excessive_utilities:trash_can',
			Q: 'enderio:double_layer_capacitor',
			C: '#c:circuits/mv',
			B: 'excessive_utilities:ender_quarry_upgrade_base'
		})

		// 量子采石场（虚空采矿顶配）：雪球机配方重放
		//   原版配方只有雪球机+4电容+末地石，比末影采石场还便宜——拉到 T5 全面超末影采石场：
		//   octadic 电容×4（T4 充能合金链）+ ltxi T3 电路×2 + machine_core_mk2（机器核心，
		//   内含月光石=必须上过月球）—— 星尘只是核心的副产物，不再是门槛
		//   配合 2.12b 的隐藏维度改造，它能虚空挖到全科技树矿物（含星球矿）
		event.remove({ id: 'excessive_utilities:snow_globe/quantum_quarry' })
		global.poolApi.regPoolRecipe(event, {
			type: 'excessive_utilities:snow_globe',
			pattern: {
				key: {
					O: { item: 'enderio:octadic_capacitor' },
					T: { item: 'ltxi:t3_circuit' },
					M: { item: 'unbound:machine_core_mk2' },
					E: { tag: 'c:end_stones' },
					G: { item: 'excessive_utilities:magical_snow_globe' }
				},
				pattern: ['OEO', 'TMT', 'OGO']
			},
			result: { count: 1, id: 'excessive_utilities:quantum_quarry' }
		})
	}

	// --------------------------------------------------------
	// 2.13 电容链迁出工作台：按科技等级进 ltxi 机器（用户定案：电容不许工作台直搓）
	//   机器原料上限经实查（各配方类型 ingredients 长度分布）：
	//     material_fusing 2-3 项 · chemical_reacting 1-2 项(+必带流体) · assembling 3-6 项
	//     energizing / electro_centrifuging 只吃 1 项 → 不适合电容这种多料件
	//   等级匹配（ltxi 全部机器本体经查不依赖电容，无死锁）：
	//     basic_capacitor        → ltxi:material_fusing    @ 材料熔合室（T2：T1电路+钛齿轮+黑曜石）
	//     double_layer_capacitor → ltxi:chemical_reacting  @ 化学实验室（T2.5：钛玻璃+石板钢齿轮）
	//     octadic_capacitor      → ltxi:assembling         @ 装配机（T3：光学件+石板钢齿轮）
	//   连锁（2026-11-23 调整）：低级机器的电容位改为 #c:capacitors/tier_1
	//     = basic + EVO 基岩粉 + EVO 银质，三者任一
	//     → 基岩粉电容（无限微粒+铁粒×2）可手搓 → SAG/合金炉/斯特林/machine_block 回到 T1
	//     → basic 电容仍留在熔合室（T2），是"量产件"而不是唯一门槛
	// --------------------------------------------------------
	if (hasLTXI && hasEIO) {
		// basic：原版材料原样（无限微粒+铜锭+金粒×4），熔合室三层压合
		//   产出 ×4：basic 电容是最基础电气件（全包铺机器都吃它），贵机器造基础件必须高产出
		event.remove({ id: 'enderio:basic_capacitor' })
		global.poolApi.regPoolRecipe(event, {
			type: 'ltxi:material_fusing',
			craft_time: 200,
			ingredients: [
				{ count: 1, tag: 'c:dusts/grains_of_infinity' },
				{ count: 1, tag: 'c:ingots/copper' },
				{ count: 4, tag: 'c:nuggets/gold' }
			],
			item_results: [{ count: 4, id: 'enderio:basic_capacitor' }]
		})
		// double_layer：basic 电容 + 充能合金锭，通氧反应（原版煤粉一步由熔合室承担）
		//   化学实验室 T2.5 门槛高（钛玻璃+石板钢齿轮+流体），产出 ×2 作为机器升级的回报
		event.remove({ id: 'enderio:double_layer_capacitor' })
		global.poolApi.regPoolRecipe(event, {
			type: 'ltxi:chemical_reacting',
			craft_time: 400,
			fluid_ingredients: [{ amount: 125, tag: 'c:oxygen' }],
			ingredients: [
				{ count: 1, item: 'enderio:basic_capacitor' },
				{ count: 2, item: 'enderio:energetic_alloy_ingot' }
			],
			item_results: [{ count: 2, id: 'enderio:double_layer_capacitor' }]
		})
		// octadic：装配机组装（vibrant 合金实名，装配机不支持标签入料）
		event.remove({ id: 'enderio:octadic_capacitor' })
		_lxAsm(event,
			[{ item: 'enderio:double_layer_capacitor' }, { item: 'enderio:vibrant_alloy_ingot', n: 2 }, { item: 'minecraft:glowstone' }],
			[{ id: 'enderio:octadic_capacitor', n: 1 }]
		)
	}

	// --------------------------------------------------------
	// 2.14 产出数量调整（用户原则：贵机器造基础件→高产出，造高级件→低产出）
	//   装配机(T3) 造 T1 电路=基础件 → ×4（原版×2）
	//   T1/T2 电路均已改为工作台配方（v2.7），装配机版只保留删除；
	//   T3 电路及以上的装配机配方、T3 组件、星舰结构件 = 高级件，保持 ×1 不动
	// --------------------------------------------------------
	if (hasLTXI) {
		// 原版配方骨架原样重放，只改 item_results 数量
		// 【阶段锭对齐】T1 阶段锭 = 石板钢（地球），T2 阶段锭 = 钛（月球）
		//   T2 电路追加 T1 电路×1 作为前置 → 芯片阶梯：高级芯片必须吃前一级芯片
		// 【v2.2】T1 电路改为工作台配方（见 unbound_circuit_substrate.js），装配机版删除
		//   —— 装配机本体要 T2+钛（月球），前期不可达，保留装配机版会死锁
		// 【v2.7】T2 强化电路同样改为工作台配方（见 unbound_circuit_components.js），
		//   装配机版不再注册；该文件的 event.remove({output:'ltxi:t2_circuit'}) 也会兜底清掉本段旧版
		// 2026-12-05：jar 侧 t1/t2 由移植脚本的 remove({type}) 统一清掉，
		// 这里不再精确删 id —— 否则会把 LT_KEEP 补回的电路配方又删一次
		// event.remove({ id: 'ltxi:assembling/t1_circuit' })
		// event.remove({ id: 'ltxi:assembling/t2_circuit' })
	}

	// --------------------------------------------------------
	// 2.15 数字花园扩展：农夫乐事作物（FD 已进包，花园没有它的配方）
	//   格式严格镜像 ltxi 原版 garden_simulating：种子不消耗（consume_chance 0）+ 水 → 产出
	//   产比参照原版：根茎类 ×2（胡萝卜/甜菜根先例），番茄按 FD 高产设定 ×3
	// --------------------------------------------------------
	if (hasLTXI && Platform.mods['farmersdelight'] != null) {
		;[
			// [输入(种子,不消耗), 产出行, 水量mB, 说明]
			['farmersdelight:rice_panicle', { id: 'farmersdelight:rice', count: 2 }, 1000, '水稻：水田作物，水量对齐原版甘蔗的翻倍'],
			['farmersdelight:tomato_seeds', { id: 'farmersdelight:tomato', count: 3 }, 250, '番茄：FD 设定高产作物'],
			['farmersdelight:onion', { id: 'farmersdelight:onion', count: 2 }, 250, '洋葱：鳞茎本体即种子，对齐胡萝卜先例'],
			['farmersdelight:cabbage_seeds', { id: 'farmersdelight:cabbage', count: 2 }, 250, '卷心菜：对齐甜菜根先例']
		].forEach(r => {
			global.poolApi.regPoolRecipe(event, {
				type: 'ltxi:garden_simulating',
				fluid_ingredients: [{ amount: r[2], fluid: 'minecraft:water' }],
				ingredients: [{ consume_chance: 0.0, count: 1, item: r[0] }],
				item_results: [r[1]],
				mode: 'ltxi:farming'
			})
		})
	}

	// --------------------------------------------------------
	// 2.15b 数字花园扩展：月露果（冷阱群系作物）
	//   需求对齐其他作物：种子不消耗（consume_chance 0）+ 250mB 水
	//   用户 2026-12-10 定：一次产 10 个果实（kubejs:moondew_seg0，即月露果本体）
	// --------------------------------------------------------
	if (hasLTXI) {
		global.poolApi.regPoolRecipe(event, {
			type: 'ltxi:garden_simulating',
			fluid_ingredients: [{ amount: 250, fluid: 'minecraft:water' }],
			ingredients: [{ consume_chance: 0.0, count: 1, item: 'kubejs:moondew_seed' }],
			item_results: [{ id: 'kubejs:moondew_seg0', count: 10 }],
			mode: 'ltxi:farming'
		}).id('kubejs:garden_simulating/moondew')
	}

	// --------------------------------------------------------
	// 3. ltxi 装配机：T3 组件工序（"进厂上班"的门槛）
	// --------------------------------------------------------
	if (hasLTXI) {
		// unbound 电路板（普通电路板）：v2.2 用料减半：铜板+配线+红石+石英 各×1 → 2块
		_lxAsm(event,
			[{ item: 'unbound:copper_sheet' }, { item: 'unbound:wiring' }, { item: 'minecraft:redstone' }, { item: 'minecraft:quartz' }],
			[{ id: 'unbound:circuit_board', n: 2 }]
		)
		// ltxi 电路底板（LT电路板）：v2.2 新增装配机配方（用料比化学反应釜版少，免绿酸）
		//   原化学反应釜版：聚合物×1+铜×2+绿酸125mB → 删除，统一走装配机
		event.remove({ id: 'ltxi:chemical_reacting/circuit_board' })
		_lxAsm(event,
			[{ item: 'ltxi:polymer_ingot' }, { item: 'minecraft:copper_ingot' }, { item: 'minecraft:redstone' }],
			[{ id: 'ltxi:circuit_board', n: 1 }]
		)
		// 电阻（kubejs:resistor）：工程师装配台【元件蓝图】配方，红石×1 + 铁粒×2 → ×1
		//   · 原工作台 shapeless 版已废：工作台只做"无技术含量"的粗加工
		//   · 需要用「工程师蓝图（元件）」放进装配台蓝图槽才会显示本配方
		event.remove({ output: 'kubejs:resistor' })
		global.poolApi.regPoolRecipe(event, {
			type: 'immersiveengineering:blueprint',
			category: 'components',
			inputs: [
				{ tag: 'c:dusts/redstone' },
				{ basePredicate: { item: 'minecraft:iron_nugget' }, count: 2 }
			],
			result: { id: 'kubejs:resistor', count: 1 }
		})
		// 涡轮泵：2026-12-05 起 LTX 装配机版（钛齿轮/铜管）已删，统一走基础装配机
		//   且用板岩钢 + 航天合金锭 + 马达重做，见 unbound_rocket_components.js
		// 航电：T1电路 + 配线 + 铜管
		_lxAsm(event,
			[{ item: '#c:circuits/lv' }, { item: 'unbound:wiring', n: 2 }, { item: 'unbound:copper_tube', n: 2 }],
			[{ id: 'unbound:avionics' }]
		)
		// 聚变线圈：T2电路 + 【铌锭×4 —— 铌只在月球，登月硬门槛】+ 配线
		_lxAsm(event,
			[{ item: '#c:circuits/mv', n: 2 }, { item: 'ltxi:niobium_ingot', n: 4 }, { item: 'unbound:wiring', n: 4 }],
			[{ id: 'unbound:fusion_coil' }]
		)
	}

	// --------------------------------------------------------
	// 4. 巨构·装配厂：T4 星舰结构件（星舰造价整体抬高一级）
	//    2026-11-24 用户定案：只允许最大号装配厂装配 → 原 LT 装配机版一并取消
	//    原版手搓已删；火箭类配方不动（其组件已被工厂卡住）
	// --------------------------------------------------------
	if (hasLTXI) {
		// ⚠ Rhino：块内不要写 const/let（/reload 会 redeclaration），用 var
		var _shipFoundry = function (items, outId) {
			var req = items.map(function (i) {
				return { type: 'minecraft:item', io: 'input', item: i.item.charAt(0) === '#' ? { tag: i.item.substring(1) } : { item: i.item }, count: i.n || 1 }
			})
			req.push({ type: 'minecraft:item', io: 'output', stack: { id: outId, count: 1 } })
			req.push({ type: 'neoforge:energy', io: 'input', fe_per_tick: 180 })
			global.poolApi.regPoolRecipe(event, {
				type: 'mmcr:machine_recipe',
				recipe_pool: 'unboundmm:assembly_foundry',
				tick_time: 300,
				parallelized: true,
				requirements: req
			})
		}
		// 舰桥核心：T2电路 + 航电×2 + 钛锭×8 + 石板钢锭×8
		_shipFoundry(
			[{ item: '#c:circuits/mv' }, { item: 'unbound:avionics', n: 2 }, { item: 'ltxi:titanium_ingot', n: 8 }, { item: 'ltxi:slatesteel_ingot', n: 8 }],
			'unbound:ship_core'
		)
		// 驾驶舱：T1电路×2 + 航电 + 船体板×6 + 钛锭×4 + 空间站舷窗×2（舷窗=船体板+光学玻璃，逼你先跑光学线）
		_shipFoundry(
			[{ item: '#c:circuits/lv', n: 2 }, { item: 'unbound:avionics' }, { item: 'unbound:hull_plate', n: 6 }, { item: 'ltxi:titanium_ingot', n: 4 }, { item: 'unbound:station_window', n: 2 }],
			'unbound:ship_cockpit'
		)
		// 舰体框架：钛锭×12 + 石板钢锭×8 + 船体板×8 + 配线×4
		_shipFoundry(
			[{ item: 'ltxi:titanium_ingot', n: 12 }, { item: 'ltxi:slatesteel_ingot', n: 8 }, { item: 'unbound:hull_plate', n: 8 }, { item: 'unbound:wiring', n: 4 }],
			'unbound:ship_frame'
		)
		// 舰载驱动：T3电路 + 聚变线圈 + 钛锭×8 + 配线×8（间接再吃一次铌=月球税）
		_shipFoundry(
			[{ item: 'ltxi:t3_circuit' }, { item: 'unbound:fusion_coil' }, { item: 'ltxi:titanium_ingot', n: 8 }, { item: 'unbound:wiring', n: 8 }],
			'unbound:ship_drive'
		)
	}

	// --------------------------------------------------------
	// scannable 扫描仪 T4 闸（用户定稿 2026-11-23：开局太超模，至少到 T4）
	//   原配方：铁×2+铁栏杆×2+金×2+石英+红石（开局可做）→ 全删
	//   2026-11-29 用户定稿新配方：
	//     顶行：传感器 + MEK能量板 + 发射器（原：钛×2+空）
	//     中行：现代复合材料板 + 力场发生器 + 现代复合材料板（原：铌×2）
	//     底行：现代复合材料板 + 精英电路芯片(t2) + 现代复合材料板（原：托林×2+T4纳米处理器）
	// --------------------------------------------------------
	if (hasLTXI && Platform.mods['scannable'] != null) {
		event.remove({ id: 'scannable:scanner' })
		event.shaped('scannable:scanner', ['sme', 'pcp', 'ptp'], {
			s: 'kubejs:signal_sensor',           // 传感器（原：钛锭）
			m: 'mekanism:energy_tablet',         // MEK 能量板（原：空位）
			e: 'kubejs:signal_emitter',          // 发射器（原：钛锭）
			p: 'kubejs:composite_alloy_plate',   // 现代复合材料板 ×4（原：铌×2+托林×2）
			c: 'kubejs:force_field_generator',   // 力场发生器（原：octadic 电容）
			t: '#c:circuits/mv'                 // 精英电路芯片（原：纳米核心处理器 t4）
		})
	}

	// --------------------------------------------------------
	// 装配机本体合成改造（2026-11-28 用户定案）
	//   原配方 pattern tot/sas/gcg：钛锭×2 + 聚合物条×2 + 石板钢齿轮×2 + 光学件 + 合成器 + T2电路
	//   新材料：钛→现代复合材料板 ×2；聚合物条→基础机械臂 ×2；石板钢齿轮→基础传送带 ×2
	//   2026-12-05 用户定案：光学模块（ltxi:optical_tech_part）→ 传感器（kubejs:signal_sensor）
	//   （合成器 / 精英电路芯片 原样保留）
	// --------------------------------------------------------
	if (hasLTXI) {
		event.remove({ id: 'ltxi:shaped_recipes/assembler' })
		event.shaped('ltxi:assembler', ['tot', 'sas', 'gcg'], {
			t: 'kubejs:composite_alloy_plate',   // 现代复合材料板 ×2（顶行两侧）
			o: 'kubejs:signal_sensor',           // 传感器（原：光学模块 ltxi:optical_tech_part）
			s: 'kubejs:basic_mechanical_arm',    // 基础机械臂 ×2（中行两侧）
			a: 'minecraft:crafter',
			g: 'kubejs:basic_conveyor_belt',     // 基础传送带 ×2（底行两侧）
			c: '#c:circuits/mv'
		})
		console.info('[装配机] 本体合成改造：复合材料板×2+机械臂×2+传送带×2+传感器（替换钛/聚合物条/石板钢齿轮/光学模块）')
	}

	// --------------------------------------------------------
	// 精英电路芯片自动装配机（ltxi:auto_fabricator）本体配方重制（2026-12-11 23:40 用户定案）
	//   原 jar 配方 pattern pop/sas/gcg：
	//     p = 聚合物条 ltxi:polymer_ingot ×2
	//     o = 光学技术元件 ltxi:optical_tech_part ×1（用户未要求替换，原样保留）
	//     s = 钛玻璃 ltxi:titanium_glass ×2
	//     a = 合成器 minecraft:crafter ×1
	//     g = 板岩钢齿轮 ltxi:slatesteel_gear ×2
	//     c = 精英电路芯片 ltxi:t3_circuit ×1
	//   本次替换：
	//     板岩钢齿轮×2 → 精英芯片处理核心 unbound:elite_chip_core ×2
	//     合成器       → 高级现代化机器外壳 kubejs:elite_machine_casing ×1
	//     聚合物条×2   → 高级机械臂 kubejs:advanced_mechanical_arm ×2
	//     钛玻璃×2     → 高级传送带 kubejs:advanced_conveyor_belt ×2
	//     精英电路芯片 → 高级力场发生器 kubejs:advanced_force_field_generator ×1
	// --------------------------------------------------------
	if (hasLTXI) {
		event.remove({ id: 'ltxi:shaped_recipes/auto_fabricator' })
		event.remove({ output: 'ltxi:auto_fabricator' })
		event.shaped('ltxi:auto_fabricator', ['pop', 'sas', 'gcg'], {
			p: 'kubejs:advanced_mechanical_arm',
			o: 'ltxi:optical_tech_part',
			s: 'kubejs:advanced_conveyor_belt',
			a: 'kubejs:elite_machine_casing',
			g: 'unbound:elite_chip_core',
			c: 'kubejs:advanced_force_field_generator'
		})
		console.info('[自动装配机] 本体配方重制：精英芯片核心×2 + 高级外壳 + 高级机械臂×2 + 高级传送带×2 + 高级力场发生器 + 光学元件')
	}

	// --------------------------------------------------------
	// LTX 组装器（ltxi:fabricator）本体配方删除（2026-12-11 23:40 用户定案）
	//   ⚠ 用户明确：叫「组装器」，不是装配机，也不是自动装配机。
	//   原 jar 配方 id = ltxi:shaped_recipes/fabricator（短 id ltxi:fabricator 删不掉）。
	// --------------------------------------------------------
	if (hasLTXI) {
		event.remove({ id: 'ltxi:shaped_recipes/fabricator' })
		event.remove({ output: 'ltxi:fabricator' })
		console.info('[组装器] 本体合成配方已删除：ltxi:fabricator（仅存档遗留）')
	}

	// --------------------------------------------------------
	// LTX 光学模块（ltxi:optical_tech_part）工作台配方删除（2026-12-12 用户定案）
	//   删除一切工作台途径：jar 原配方 + 2026-11-28 的合成改造版。
	//   ⚠ 用 type 限定为原版合成，避免误删装配机（unbound:assembling）里
	//     同一物品的配方——用户只要求删「工作台」配方，装配机保留。
	// --------------------------------------------------------
	if (hasLTXI) {
		event.remove({ id: 'ltxi:shaped_recipes/optical_tech_part' })
		event.remove({ output: 'ltxi:optical_tech_part', type: 'minecraft:crafting_shaped' })
		event.remove({ output: 'ltxi:optical_tech_part', type: 'minecraft:crafting_shapeless' })
		console.info('[光学模块] 工作台合成配方已全部删除（装配机配方保留）')
	}

	console.info('[Unbound联动] 配方改造完成：EIO=' + hasEIO + ' LTXI=' + hasLTXI)
})
