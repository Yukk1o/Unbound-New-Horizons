// ============================================================
// 粉类矿（dust）三级统一 v1（2026-11-23 用户定稿）
// ⚠ 2026-11-25 全局矿链改版（见 unbound_ore_chain.js）：
//    铁 / 铜 / 金 / 铅 / 铀 五种金属**退出本系统**，改走
//      粗矿 → 碎矿 → 污浊粉 → 干净粉 → 2 锭
//    本脚本现在只负责：银 / 铝 / 深渊 6 种（无 MEK 污浊粉的金属）
//    —— 它们的标签粉→锭(1)、三级产粉维持原样
//
//   产能阶梯（同一块矿石，越高级出粉越多）：
//     EIO 半自磨机 SAG   = 初级  矿石 → 1 粉（+33% 追加 1 粉）
//     IE  粉碎机         = 中级  矿石 → 2 粉（+10% 副产粉）
//     LT  研磨机         = 高级  矿石 → 3 粉
//   EIO 原有「原矿 → 1 粉 +80%」「锭 → 1 粉」小配方保留不动。
//
// 三件事：
//   1) 矿辞统一：把 abyssia 的粉并进 c:dusts/*，把 abyssia 的矿并进 c:ores/*
//      （IE/LT 的配方全是按标签写的，不打标签它们吃不到这些矿）
//   2) 粉 → 锭 全部改成标签配方（原来是每条写死某个模组的粉物品，
//      换成另一个模组的同类粉就烧不出锭 —— 这是最大的矿辞断层）
//   3) 三级机器覆盖同一张矿表
//
// ⚠ 银仍按「材料上限抬一档」：SAG 不处理，从 IE 起。
//   镍已于 2026-11-24 放开进 T1 SAG（配方在 unbound_grinder_unify.js 3 段）
// ============================================================


// --------------------------------------------------------
// 1) 矿辞统一
// --------------------------------------------------------
ServerEvents.tags('item', event => {

	// --- 同类粉进同一个 c:dusts/xxx ---
	// abyssia 的粉末原本只有自己的标签体系，IE/EIO 的机器和配方都认不出来
	// 注意：iron / nickel 两项已移除（2026-11-25）——
	//   铁粉标准改为 MEK，镍粉已随深渊粉碎锤退役，不再挂进 c:dusts
	const EXTRA_DUSTS = [
		['cobalt', 'abyssia:cobalt_powder'],
		['manganese', 'abyssia:manganese_powder'],
		['tungsten', 'abyssia:tungsten_powder'],
		['vanadium', 'abyssia:vanadium_powder'],
		['yttrium', 'abyssia:yttrium_powder'],
		['tellurium', 'abyssia:tellurium_powder']
	]
	if (Platform.mods['abyssia'] != null) {
		EXTRA_DUSTS.forEach(function (d) {
			event.add('c:dusts/' + d[0], d[1])
		})
	}
	if (Platform.mods['ltxi'] != null) {
		event.add('c:dusts/coal', 'ltxi:carbon_dust')
	}

	// --- abyssia 的矿进 c:ores/xxx ---
	// 这 6 种矿在 Abyssia 维度里能挖到，但没进任何矿辞 →
	// IE 粉碎机（按 c:ores/* 写）和 LT 研磨机全都吃不到，粉类成了孤儿物品
	if (Platform.mods['abyssia'] != null) {
		[
			['cobalt', 'abyssia:cobalt_ore'],
			['manganese', 'abyssia:manganese_ore'],
			['tungsten', 'abyssia:tungsten_ore'],
			['vanadium', 'abyssia:vanadium_ore'],
			['yttrium', 'abyssia:yttrium_ore'],
			['tellurium', 'abyssia:tellurium_ore']
		].forEach(function (o) {
			event.add('c:ores/' + o[0], o[1])
		})
	}
})


ServerEvents.recipes(event => {

	const hasEIO = Platform.mods['enderio'] != null
	const hasIE = Platform.mods['immersiveengineering'] != null
	const hasLT = Platform.mods['ltxi'] != null
	const hasAbyssia = Platform.mods['abyssia'] != null

	// ----------------------------------------------------
	// 2) 粉 → 锭：废掉"写死某一种粉"的旧配方，改成标签配方
	//    旧写法举例：immersiveengineering:smelting/ingot_lead_from_dust
	//      ingredient = {item: "immersiveengineering:dust_lead"}
	//      → 手里拿着 abyssia / EIO 的同种粉就烧不出锭
	//    新写法：ingredient = {tag: "c:dusts/lead"} → 三种粉通吃
	//    ⚠ 镍例外：abyssia:nickel_powder→abyssia:nickel_ingot 与
	//      IE dust_nickel→ingot_nickel 是两种不同锭，保留两条专有配方不动
	// ----------------------------------------------------
	const DUST_SMELT_REMOVE = [
		// IE（原配方 id 全在 smelting/ 目录下，高炉版以 _from_blasting 结尾）
		'immersiveengineering:smelting/copper_ingot_from_dust',
		'immersiveengineering:smelting/copper_ingot_from_dust_from_blasting',
		'immersiveengineering:smelting/gold_ingot_from_dust',
		'immersiveengineering:smelting/gold_ingot_from_dust_from_blasting',
		'immersiveengineering:smelting/ingot_lead_from_dust',
		'immersiveengineering:smelting/ingot_lead_from_dust_from_blasting',
		'immersiveengineering:smelting/ingot_silver_from_dust',
		'immersiveengineering:smelting/ingot_silver_from_dust_from_blasting',
		'immersiveengineering:smelting/ingot_aluminum_from_dust',
		'immersiveengineering:smelting/ingot_aluminum_from_dust_from_blasting',
		'immersiveengineering:smelting/ingot_uranium_from_dust',
		'immersiveengineering:smelting/ingot_uranium_from_dust_from_blasting',
		// EIO（id 形如 enderio:item.minecraft.iron_ingot_from_smelting）
		'enderio:item.minecraft.iron_ingot_from_smelting',
		'enderio:item.minecraft.iron_ingot_from_blasting',
		'enderio:item.minecraft.copper_ingot_from_smelting',
		'enderio:item.minecraft.copper_ingot_from_blasting',
		'enderio:item.minecraft.gold_ingot_from_smelting',
		'enderio:item.minecraft.gold_ingot_from_blasting',
		// Abyssia（粉末烧锭，只认自家粉）
		'abyssia:iron_ingot_from_powder_smelting',
		'abyssia:iron_ingot_from_powder_blasting',
		'abyssia:cobalt_ingot_from_powder_smelting',
		'abyssia:cobalt_ingot_from_powder_blasting',
		'abyssia:manganese_ingot_from_powder_smelting',
		'abyssia:manganese_ingot_from_powder_blasting',
		'abyssia:tungsten_ingot_from_powder_smelting',
		'abyssia:tungsten_ingot_from_powder_blasting',
		'abyssia:vanadium_ingot_from_powder_smelting',
		'abyssia:vanadium_ingot_from_powder_blasting',
		'abyssia:yttrium_ingot_from_powder_smelting',
		'abyssia:yttrium_ingot_from_powder_blasting',
		'abyssia:tellurium_ingot_from_powder_smelting',
		'abyssia:tellurium_ingot_from_powder_blasting'
	]
	DUST_SMELT_REMOVE.forEach(function (id) {
		event.remove({ id: id })
	})

	// ----------------------------------------------------
	// 3) 三级产粉 / 粉→锭：**2026-11-25 全面退役**
	//    全局矿处链 v2（unbound_ore_chain.js）接管全部 14 种金属：
	//      粗矿→碎块→污浊粉→洗净→干净粉 → 2 锭
	//    这里原先的三段全部作废：
	//      · 粉→1锭（TAG_SMELT）      → 矿链统一 2 锭
	//      · LT 矿石→3粉（3a）        → 绕过碎块/污浊粉两步
	//      · SAG 深渊矿→1粉（3b）     → 同上
	//      · IE 深渊矿→2粉（3c）      → 同上
	//    生产线配方由矿链按"粗矿→碎块"重发（SAG 1200 / IE 碎石机 3000）
	// ----------------------------------------------------
	console.info('[粉类三级] 产粉段已退役 → 全部交给 unbound_ore_chain.js 统一矿链')
})
