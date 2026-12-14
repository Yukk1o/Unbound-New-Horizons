// ============================================================================
// Unbound | IE 电网退役：前期输电只走 EIO 能量导管
//
// 【2026-11-24 用户定稿 · 方案 A】
//   问题是"电网走哪套"，用户选 A：**统一 EIO 能量导管，IE 只补发电机**。
//   → 本节的全部 remove 继续有效（接线器/继电器/变压器/刀闸/互感器不恢复）；
//     三档蓄电池已在 unbound_ie_power_restore.js 恢复配方（储能可以直连 EIO 导管，
//     不需要 IE 接线器），所以避雷针的结构料不再断供。
//   → 若将来要改走 B（恢复 IE 高压电网），把本节 event.remove 注释掉，
//     再在 restore 脚本里补接线器/变压器配方即可。
//
// 【为什么可以这么做（javap 反编译核对，不是猜的）】
//   1) IE 的「电」就是 NeoForge FE：
//        MutableEnergyStorage extends net.neoforged.neoforge.energy.EnergyStorage
//        IMutableEnergyStorage extends IEnergyStorage
//   2) IE 多方块在 CapabilityPosition（结构内某方块 + 某一面）上注册
//      Capabilities.EnergyStorage.BLOCK。举例（CrusherLogic 静态常量）：
//        能量输入 = 相对坐标 (4,1,1) 方块的【上面】，输出 = (2,0,3) 的【正面】
//      → 能力挂在机器自己身上，不需要 IE 接线器做中转
//   3) EIO 能量导管走同一套能力：
//        EnergyConduit#proxyCapability → getSidedCapability(Capabilities.EnergyStorage.BLOCK, dir)
//      → 导管贴在机器的能量接口那一面，就能给 IE 机器供电，反之也能吸走发电机的电
//   4) IE 发电机同样注册 IEnergyStorage（柴油发电机 ENERGY_OUTPUTS / 热电 / 电机 /
//      避雷针 LightningRodLogic），所以退役导线不会让 IE 发电变成死物
//
// 【所以只需要删「挂点」】
//   接线器/继电器是 IE 电网唯一的挂点，删掉 = 电线无处可接 = 电网建不起来；
//   导线线圈（wirecoil_*）必须保留 —— IE 的 coil_lv/mv/hv 是机器材料，
//   蓄电池也保留（储能方块，能量能力全向暴露，EIO 导管可直接充放；
//   2026-11-24 已恢复三档配方，见 unbound_ie_power_restore.js）。
//
// 【后期想恢复 IE 电网】
//   把本节 event.remove 注释掉即可，或者改成"用 T4 电路换配方"的门槛版。
// ============================================================================
ServerEvents.recipes(event => {
	// --------------------------------------------------------
	// 1) 接线器 / 继电器（6 种，IE 电网唯一挂点）
	// --------------------------------------------------------
	var ieGridAnchors = [
		'connector_lv', 'connector_mv', 'connector_hv',
		'connector_lv_relay', 'connector_mv_relay', 'connector_hv_relay'
	]
	ieGridAnchors.forEach(function (c) {
		event.remove({ output: 'immersiveengineering:' + c })
	})

	// --------------------------------------------------------
	// 2) 变压器（电压段中转，没有导线就毫无意义）
	// --------------------------------------------------------
	event.remove({ output: 'immersiveengineering:transformer' })
	event.remove({ output: 'immersiveengineering:transformer_hv' })

	// --------------------------------------------------------
	// 3) 电网附件（只服务于 IE 电线的量测/开断）
	//    断路刀闸、电流互感器（馈穿绝缘体/电能表在本包没有独立配方，无需处理）
	// --------------------------------------------------------
	event.remove({ output: 'immersiveengineering:breaker_switch' })
	event.remove({ output: 'immersiveengineering:current_transformer' })

	// --------------------------------------------------------
	// 4) 补救 3 条「以接线器为材料」的配方（否则变死配方）
	//    接线器删除后，这些物品会做不出来；把挂点材料换成机械零件：
	//      低压接线器 → 铁机械零件；高压接线器 → 钢机械零件
	//    （形状/其余材料原样，仅替换 c / h 一个键）
	// --------------------------------------------------------
	// 4a) 电力背包 powerpack：srs / clc / wrw（c = 低压接线器 → 铁机械零件）
	event.remove({ output: 'immersiveengineering:powerpack' })
	event.shaped('immersiveengineering:powerpack', ['SRS', 'CLC', 'WRW'], {
		S: '#c:rods/treated_wood',
		R: '#c:rods/steel',
		C: 'immersiveengineering:component_iron',
		L: '#c:leathers',
		W: 'immersiveengineering:wirecoil_copper_ins'
	})

	// 4b) 电力背包天线升级：www / rww / c（c = 低压接线器 → 铁机械零件）
	event.remove({ output: 'immersiveengineering:toolupgrade_powerpack_antenna' })
	event.shaped('immersiveengineering:toolupgrade_powerpack_antenna', ['WWW', 'RWW', 'C  '], {
		W: '#c:wires/aluminum',
		R: '#c:rods/aluminum',
		C: 'immersiveengineering:component_iron'
	})

	// 4c) 红石断路开关：hrh / ici（h = 高压接线器 → 钢机械零件）
	event.remove({ output: 'immersiveengineering:redstone_breaker' })
	event.shaped('immersiveengineering:redstone_breaker', ['HRH', 'ICI'], {
		H: 'immersiveengineering:component_steel',
		R: 'minecraft:repeater',
		I: '#c:plates/iron',
		C: 'immersiveengineering:component_electronic'
	})

	console.info('[Unbound/IE电网] 接线器6 + 变压器2 + 刀闸/互感器 已退役；导线线圈与蓄电池保留（机器材料/储能）；' +
		'powerpack / 天线升级 / 红石断路开关 改用机械零件重制')
})

// 退役件隐藏出 JEI（删配方后物品本体仍会列出，避免玩家误以为还能做）
ServerEvents.tags('item', event => {
	var ieGridHidden = [
		'immersiveengineering:connector_lv', 'immersiveengineering:connector_mv',
		'immersiveengineering:connector_hv', 'immersiveengineering:connector_lv_relay',
		'immersiveengineering:connector_mv_relay', 'immersiveengineering:connector_hv_relay',
		'immersiveengineering:transformer', 'immersiveengineering:transformer_hv',
		'immersiveengineering:breaker_switch', 'immersiveengineering:current_transformer'
	]
	ieGridHidden.forEach(function (id) {
		event.add('c:hidden_from_recipe_viewers', id)
	})
})
