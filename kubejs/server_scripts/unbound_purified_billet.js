// ============================================================
// 纯净矿坯体配方 + 电弧炉闸门（2026-11-25 用户定稿 · 方案 A）
//
// 一、方案 A：清理电弧炉的「绕过矿链」配方
//     删除：arcfurnace/ore_*（矿石→2锭）、arcfurnace/raw_block_*（粗矿块→13锭）
//     删除：arcfurnace/raw_ore_*（原版 1 锭 + 50% 副产）——粗矿一条都不留（2026-11-25 改）
//     覆盖 16 种金属（含 2026-11-25 并入的钛 / 铌）
//     保留：dust_*（粉→1锭）、合金套（康铜/琥珀金/殷钢/钢…）、绝缘玻璃、下界合金碎片
//     理由：矿链规则是全矿必须走 粉碎→污浊粉→洗净→粉；电弧炉之前是唯一漏网类型
//
// 二、纯净矿坯体（物品注册见 startup/unbound_purified_billet.js）
//     通用基础冲压机（MMCR）：9 干净粉 + 立方体模具 → 纯净矿坯体 ×1（4800 FE）
//             ⚠ 配方本体在 unbound_plate_roller.js 的「冲压机特例段」里，
//               因为那个脚本有一句 remove({type:'immersiveengineering:metal_press'})
//               整类型清空，写在这里会被按文件名顺序后加载的它一并删掉
//     电弧炉：纯净矿坯体 ×1 → 锭 ×10（460800 FE / 900t，与粗矿块 230400/900 同级）
//     ⚠ 工作台 3×3 合成已删除（2026-11-25 修订）：坯体只能机器压
//     ⚠ 坯体禁止进普通熔炉/高炉（无配方；也加了 remove 兜底防联动模组补配方）
//
// 三、立方体模具：工程师装配台【模具蓝图 molds】钢板×3 + 剪线钳 → ×1
//     （与 IE 全部 8 种原生模具同配方同台子）
// ============================================================
ServerEvents.recipes(event => {
	const METALS = [
		{ k: 'iron',      ingot: 'minecraft:iron_ingot' },
		{ k: 'gold',      ingot: 'minecraft:gold_ingot' },
		{ k: 'copper',    ingot: 'minecraft:copper_ingot' },
		{ k: 'lead',      ingot: 'immersiveengineering:ingot_lead' },
		{ k: 'uranium',   ingot: 'immersiveengineering:ingot_uranium' },
		{ k: 'nickel',    ingot: 'immersiveengineering:ingot_nickel' },
		{ k: 'silver',    ingot: 'immersiveengineering:ingot_silver' },
		{ k: 'aluminum',  ingot: 'immersiveengineering:ingot_aluminum' },
		{ k: 'cobalt',    ingot: 'abyssia:cobalt_ingot' },
		// 2026-12-11：锰退出坯体体系（锰只能走 S3 锰线，不再有坯体→锭出口）
		{ k: 'tungsten',  ingot: 'abyssia:tungsten_ingot' },
		{ k: 'vanadium',  ingot: 'abyssia:vanadium_ingot' },
		{ k: 'yttrium',   ingot: 'abyssia:yttrium_ingot' },
		{ k: 'tellurium', ingot: 'abyssia:tellurium_ingot' },
		// 2026-11-25 并链：钛（ltxi 钛锭）
		// 2026-12-06 用户定稿：钛坯体的原料锁 c:dusts/titanium = LTX 纯净钛粉（unbound:titanium_dust），
		//   不吃 c:dusts/ilmenite（钛铁矿粉走金红石产线）—— 两条独立的矿物处理线。
		//   unbound:titanium_ingot 已退场，坯体出口改 ltxi:titanium_ingot。
		// 2026-12-10 铌退出坯体体系（替换老链）：ltxi:niobium_ingot 唯一来源 = S4 湿法线电子束炉，
		//   不再有 purified_billet_niobium → 电弧炉 → 铌锭 这条路径。
		{ k: 'titanium',  ingot: 'ltxi:titanium_ingot' }
	]

	// --------------------------------------------------------
	// 一、电弧炉闸门：删矿石直烧 / 粗矿块直烧（id 正则，覆盖全部 15 种金属）
	// --------------------------------------------------------
	event.remove({ id: /^immersiveengineering:arcfurnace\/ore_/ })
	event.remove({ id: /^immersiveengineering:arcfurnace\/raw_block_/ })
	// 粗矿：原版 raw_ore_* 是「1 锭 + 50% 再 +1 锭」= 期望 1.5 锭，JEI 画成「粗矿 → 2 锭」。
	//   2026-11-25 用户定稿：粗矿在电弧炉里一条都不留（不是改成 1 锭，是彻底没有）。
	//   粗矿的唯一去向 = 粉碎（EIO 半自磨 / IE 碎石机）→ 2 碎块 → 污浊粉 → 洗净 → 粉 → 烧锭。
	event.remove({ id: /^immersiveengineering:arcfurnace\/raw_ore_/ })
	// 兜底：按输入标签清（防止别的模组/数据包用别的 id 塞了同一类配方）
	METALS.forEach(m => {
		event.remove({ type: 'immersiveengineering:arc_furnace', input: { tag: `c:raw_materials/${m.k}` } })
	})
	console.info('[电弧炉] 矿石/粗矿块/粗矿 直烧配方全部清空：粗矿只能走粉碎链')

	// --------------------------------------------------------
	// 二、立方体模具：装配台 · 模具蓝图（与 IE 原生模具同规格）
	// --------------------------------------------------------
	event.custom({
		type: 'immersiveengineering:blueprint',
		category: 'molds',
		inputs: [
			{ basePredicate: { tag: 'c:plates/steel' }, count: 3 },
			{ tag: 'immersiveengineering:tools/wirecutters' }
		],
		result: { id: 'kubejs:cube_mold', count: 1 }
	})
	console.info('[纯净矿坯体] 立方体模具：装配台模具蓝图（钢板×3 + 剪线钳）')

	// --------------------------------------------------------
	// 三、纯净矿坯体：只保留电弧炉一条，工作台配方已删
	// --------------------------------------------------------
	METALS.forEach(m => {
		// 兜底：清掉可能存在的旧工作台/有序合成配方
		event.remove({ type: 'minecraft:crafting_shaped', output: `kubejs:purified_billet_${m.k}` })
		event.remove({ type: 'minecraft:crafting_shapeless', output: `kubejs:purified_billet_${m.k}` })

		// 电弧炉：坯体 → 10 锭
		event.custom({
			type: 'immersiveengineering:arc_furnace',
			additives: [],
			energy: 460800,
			time: 900,
			input: { item: `kubejs:purified_billet_${m.k}` },
			// ⚠ 必须用 basePredicate 包裹：IE 的 TagOutput 走 IngredientWithSize，
			//   写成 {item:..., count:10} 会被解析成「1 个」（count 丢失）
			results: [{ basePredicate: { item: m.ingot }, count: 10 }]
		}).id(`kubejs:purified_billet/${m.k}_arc`)

		// 兜底：坯体禁止进普通熔炉/高炉（防联动模组/标签自动补配方）
		event.remove({ type: 'minecraft:smelting', input: `kubejs:purified_billet_${m.k}` })
		event.remove({ type: 'minecraft:blasting', input: `kubejs:purified_billet_${m.k}` })
	})
	console.info('[纯净矿坯体] 16 种：9 粉 + 立方体模具 →(冲压机) 坯体 →(电弧炉) ×10 锭')
})
