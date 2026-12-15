// ============================================================================
// Unbound | 粗钢锭退役 + 导管改料（2026-12-06 用户定稿）
//
// 【用户指令】
//   1) EVO 粗钢锭 enderio_evolution:crude_steel_ingot 的所有产出配方全删；
//   2) 高强度铁合金锭 construction_alloy_ingot 里含粗钢锭的配方也删；
//   3) 镀金粗钢合金能量导管（gold_crude_energy_conduit，用户口中的"粗钢锭做的
//      那根导线"）配方里的粗钢锭 → 换成高强度铁合金锭；
//
// 【配方来源已反编译核实（EVO jar data/enderio_evolution/recipe/）】
//   粗钢锭产出共 3 条 + KubeJS 电弧合金炉 1 条（后者已从
//   unbound_arc_alloy_full.js 源码删除，KubeJS 同 reload 内 remove 看不到
//   event.custom 新增的配方，必须改源码）：
//     · alloy_smelter/crude_steel_ingot        铁锭+粘土球+圆石（EIO 合金炉）
//     · ingot/crude_steel_ingot                粗钢粒×9 → 锭
//     · ingot_from_block/crude_steel_ingot     粗钢块 → 锭×9
//   高强度铁合金锭含粗钢锭的配方：
//     · alloy_smelter/construction_alloy_ingot 铜锭+粗钢锭+砂砾（EIO 合金炉）
//       （替代配方 钢粉+铁粉+康铜粉 在 unbound_hs_iron_alloy.js，不受影响）
//     · 电弧合金炉版同料（已从源码删除）
//   镀金粗钢合金能量导管：
//     · conduit/gold_crude_energy_conduit      BBB/ICI，I=粗钢锭×2 → 改 I=高强度铁合金锭
//
// 【不动清单】（用户未要求）
//   · 粗钢粒 / 粗钢块 / 粗钢磨珠的转换与配方
//   · productivebees 粗钢蜜蜂（离心只出粗钢粒，不产锭）
//   · 劣质能量导管 crude_energy_conduit（用铜/铁锭，无粗钢锭）
//     （2026-12-15 追加：改为仅铜锭，见第 5 节——铁锭版与极速物品导管冲突）
//   · construction_alloy_energy_conduit 升级链（按导管组件判定上一档，不受影响）
//
// 【生效】server 脚本，/reload 即可。
// ============================================================================
ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// 1) 粗钢锭：所有产出配方全删
	// --------------------------------------------------------
	event.remove({ id: 'enderio_evolution:alloy_smelter/crude_steel_ingot' })
	event.remove({ id: 'enderio_evolution:ingot/crude_steel_ingot' })
	event.remove({ id: 'enderio_evolution:ingot_from_block/crude_steel_ingot' })
	// 兜底：清掉数据包/KubeJS 侧残余（电弧合金炉那条已在源码删除）
	event.remove({ output: 'enderio_evolution:crude_steel_ingot' })

	// --------------------------------------------------------
	// 2) 高强度铁合金锭：删含粗钢锭的 EIO 合金炉配方
	//    （保留 unbound_hs_iron_alloy.js 的 钢粉+铁粉+康铜粉 路线）
	// --------------------------------------------------------
	event.remove({ id: 'enderio_evolution:alloy_smelter/construction_alloy_ingot' })

	// --------------------------------------------------------
	// 3) 镀金粗钢合金能量导管：退役（2026-12-06 用户追加指令）
	//    直接删除配方（EVO jar 原配方 + 不再重建 custom）。
	//    注意：construction 导管的升档配方（EVO jar conduit/construction_alloy_energy_conduit）
	//    C 键仍要求 gold_crude 组件输入 → 该升档链会断供（见最终汇报，待用户拍板处理方式）
	// --------------------------------------------------------
	event.remove({ id: 'enderio_evolution:conduit/gold_crude_energy_conduit' })
	// 兜底：清掉此前 kubejs 侧重建的版本（若同 reload 内 remove 看不到 custom，
	// 该 custom 已从本脚本源码删除，不会注册）
	event.remove({ id: 'kubejs:conduit/gold_crude_energy_conduit' })

	// --------------------------------------------------------
	// 4) 高强度铁合金能量导管（改名后=超高压能量导管）：工作台配方退役
	//    （2026-12-06 21:03 用户指令）：两条工作台配方全删，改走装配机
	//    （装配机配方在 unbound_rubber.js：4超高压线圈+200mB液态橡胶→×8）
	// --------------------------------------------------------
	// a) EVO jar 原版升档配方（C键=镀金粗钢导管，已随镀金退役断供）
	event.remove({ id: 'enderio_evolution:conduit/construction_alloy_energy_conduit' })
	// b) 涂胶树脂替代版（unbound_conduit_binder_sub.js 生成的 32 条之一）
	event.remove({ id: 'kubejs:conduit_alt/conduit_construction_alloy_energy_conduit' })

	// --------------------------------------------------------
	// 5) 劣质能量导管（EVO jar 原配方·粘合剂版）：铜/铁二选一 → 仅铜（2026-12-15）
	//    原配方 I=[铜锭, 铁锭] + B=粘合剂，BBB/III/BBB 与 极速物品导管
	//    （speedy_item_conduit，I=铁锭）同形同料冲突（铁锭×6+粘合剂可合出两个产物）。
	//    统一只用铜：remove 原配方后重建仅铜版（涂胶树脂替代版在
	//    unbound_conduit_binder_sub.js 已同步改仅铜）。
	// --------------------------------------------------------
	event.remove({ id: 'enderio_evolution:conduit/crude_energy_conduit' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			B: { item: 'enderio:conduit_binder' },
			I: { item: 'minecraft:copper_ingot' }
		},
		pattern: ['BBB', 'III', 'BBB'],
		result: {
			components: { 'enderio:conduit': 'enderio_evolution:crude_energy_conduit' },
			count: 8,
			id: 'enderio:conduit'
		}
	}).id('kubejs:conduit/crude_energy_conduit_copper_only')

	console.info('[Unbound/粗钢锭退役] 粗钢锭产出×3+EIO合金炉含粗钢锭高强度铁合金锭配方已删；' +
		'镀金粗钢合金能量导管配方已退役删除；高强度铁合金能量导管两条工作台配方已删（改走装配机）')
})
