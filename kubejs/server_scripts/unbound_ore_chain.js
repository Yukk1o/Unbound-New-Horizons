// ============================================================
// unbound_ore_chain.js —— 统一矿处链 v2（2026-11-25 用户定稿 · MEK 物品标准）
//
//   粗矿 ─粉碎→ 碎块(clump) ─再粉碎→ 污浊粉(dirty_dust) ─洗净→ 干净粉(dust) → 锭
//     │                                    │
//     └── 直接烧 = 1 锭                     碎块直接烧 = 1 锭
//                                          干净粉烧 = 1 锭
//                                          ⚠ 污浊粉禁止烧炼
//
// 产出规则（2026-11-25 用户定稿 v3）：
//   1 粗矿 → 2 碎块（所有粉碎配方）；粉碎机（SAG/IE碎石机）25% 概率 +1
//   1 碎块 → 3 污浊粉；粉碎机 25% 概率 +1
//   锤子手动粉碎 = 固定产出（2 碎块 / 3 污浊粉），无概率加成
//
// 物品标准（全部以 MEK 为准）：
//   铁/金/铜/铅/铀 → mekanism:clump_* / dirty_dust_* / dust_*
//   镍/银/铝/钴/锰/钨/钒/钇/碲/钛/铌 → kubejs:clump_* / dirty_dust_*（自造，MEK 同款规格）
//                                 干净粉沿用 IE dust_* / abyssia *_powder / unbound:titanium_dust
//                                 铌没有原版粉 → 自造 kubejs:dust_niobium
//
// 覆盖 16 种金属（2026-11-25 追加钛 / 铌）；矿石/粗矿/粗矿块 一律不能直烧锭（绕道全清）
// 锭口唯一化（2026-12-15 改）：钛→unbound:titanium_ingot、铅/铀→MEK 锭、银→IE 银锭；
//   副锭（ltxi 钛锭 / unbound 铅锭 / IE 铅铀锭 / EIO 银锭）靠 1:1 兑换补
// ⚠ 自造物品在 startup（unbound_ore_items.js），需完整重启；配方 /reload
// ============================================================
ServerEvents.tags('item', event => {
	const EXTRA = ['nickel', 'silver', 'aluminum', 'cobalt', 'manganese', 'tungsten', 'vanadium', 'yttrium', 'tellurium',
		// 2026-11-25 追加：钛 / 铌 并入统一矿链
		'titanium', 'niobium']
	// 自造碎块/污浊粉挂进 MEK 同规格标签（c:clumps/* / c:dirty_dusts/*）
	EXTRA.forEach(m => {
		event.add(`c:clumps/${m}`, `kubejs:clump_${m}`)
		event.add(`c:dirty_dusts/${m}`, `kubejs:dirty_dust_${m}`)
	})
	// 2026-11-25 追加：砷化镓污浊粉（IE 碎石机 15% 副产 → 洗净 → 干净粉）
	event.add('c:dirty_dusts/gallium_arsenide', 'kubejs:dirty_gallium_arsenide_dust')

	// 2026-11-25 电路板等级统一（用户拍板）：以 ltxi 为标准
	//   电路芯片(ltxi:t1_circuit) = MEK 基础控制电路板
	//   MEK 本体机器配方全部走 c:circuits/{basic,advanced,elite,ultimate} 标签
	//   （46/21/22/32 条配方），Extras 的 absolute 起更高档走 c:circuits/absolute
	//   MEK 自家 4 档控制电路配方维持封禁（zz_unbound_circuit_ban.js），不双轨
	event.add('c:circuits/basic', 'ltxi:t1_circuit')      // 电路芯片
	// 2026-12-12 LV 电路专用标签：电路芯片与微型精英集成电路配方共用
	event.add('c:circuits/lv', 'ltxi:t1_circuit')
	event.add('c:circuits/lv', 'unbound:micro_elite_circuit')
	event.add('c:circuits/advanced', 'ltxi:t2_circuit')   // 强化电路
	// 2026-12-12 MV 电路专用标签：高级电路芯片与精英集成电路配方共用
	event.add('c:circuits/mv', 'ltxi:t2_circuit')
	event.add('c:circuits/mv', 'unbound:elite_integrated_circuit')
	event.add('c:circuits/elite', 'ltxi:t3_circuit')      // 精密电路
	event.add('c:circuits/ultimate', 'ltxi:t4_circuit')   // 纳米核心处理器
	event.add('c:circuits/absolute', 'ltxi:t5_circuit')   // 虚实处理器（顶配，对位 Extras absolute）
	// 彻底退出：MEK 自家 4 档电路板从标签里除名（配方已删 + JEI 已藏），
	//   MEK/Extras 全部机器的电路从此只认 ltxi 系列（用户定稿 2026-11-25）
	;[['basic', 'basic'], ['advanced', 'advanced'], ['elite', 'elite'], ['ultimate', 'ultimate']]
		.forEach(p => event.remove(`c:circuits/${p[0]}`, `mekanism:${p[1]}_control_circuit`))

	// 深渊粗矿进 c:raw_materials（本体未必声明，兜底）
	;[
		['cobalt', 'abyssia:raw_cobalt'], ['manganese', 'abyssia:raw_manganese'],
		['tungsten', 'abyssia:raw_tungsten'], ['vanadium', 'abyssia:raw_vanadium'],
		['yttrium', 'abyssia:raw_yttrium'], ['tellurium', 'abyssia:raw_tellurium']
	].forEach(r => event.add(`c:raw_materials/${r[0]}`, r[1]))

	// 深渊 6 金属的「干净粉」也必须挂进 c:dusts/*
	//   ⚠ abyssia 自己不声明任何 c: 标签（只有 *有粉 item*），所以 #c:dusts/cobalt 等
	//     原来是**空标签** → 第 4 节用标签写的「干净粉 → 1 锭」会变成空配方，
	//     这 6 条链最后一步直接没有（碎块→污浊粉→洗净→粉→**断**）。
	;[
		['cobalt', 'abyssia:cobalt_powder'], ['manganese', 'abyssia:manganese_powder'],
		['tungsten', 'abyssia:tungsten_powder'], ['vanadium', 'abyssia:vanadium_powder'],
		['yttrium', 'abyssia:yttrium_powder'], ['tellurium', 'abyssia:tellurium_powder'],
		// 铌：ltxi 只有锭/粒，干净粉是自造的
		['niobium', 'kubejs:dust_niobium']
	].forEach(p => event.add(`c:dusts/${p[0]}`, p[1]))

	// 2026-11-25 用户定稿「一金一粉」：unbound 自带粉退出通用粉体系
	//   iron/gold/copper/lead_dust 不再挂 c:dusts/* → 链里只认 MEK / IE 的粉。
	//   物品本身保留（unbound 自己的零件回收还在产出 copper_dust，氧气蜡烛吃 iron_dust），
	//   它们只能被 unbound 本体的「粉 → 锭」配方消耗，不再混进通用矿链。
	;['iron', 'gold', 'copper', 'lead'].forEach(k => event.remove(`c:dusts/${k}`, `unbound:${k}_dust`))
})

ServerEvents.recipes(event => {
	// 金属表：raw 一律用标签（各家粗矿都认）
	const METALS = [
		{ k: 'iron',      clump: 'mekanism:clump_iron',      dirty: 'mekanism:dirty_dust_iron',      dust: 'mekanism:dust_iron',              ingot: 'minecraft:iron_ingot',               block: 'minecraft:raw_iron_block' },
		{ k: 'gold',      clump: 'mekanism:clump_gold',      dirty: 'mekanism:dirty_dust_gold',      dust: 'mekanism:dust_gold',              ingot: 'minecraft:gold_ingot',               block: 'minecraft:raw_gold_block' },
		{ k: 'copper',    clump: 'mekanism:clump_copper',    dirty: 'mekanism:dirty_dust_copper',    dust: 'mekanism:dust_copper',            ingot: 'minecraft:copper_ingot',             block: 'minecraft:raw_copper_block' },
		{ k: 'lead',      clump: 'mekanism:clump_lead',      dirty: 'mekanism:dirty_dust_lead',      dust: 'mekanism:dust_lead',              ingot: 'mekanism:ingot_lead',             block: 'mekanism:block_raw_lead' },
		{ k: 'uranium',   clump: 'mekanism:clump_uranium',   dirty: 'mekanism:dirty_dust_uranium',   dust: 'mekanism:dust_uranium',           ingot: 'mekanism:ingot_uranium',          block: 'mekanism:block_raw_uranium' },
		{ k: 'nickel',    clump: 'kubejs:clump_nickel',      dirty: 'kubejs:dirty_dust_nickel',      dust: 'immersiveengineering:dust_nickel',    ingot: 'immersiveengineering:ingot_nickel' },
		{ k: 'silver',    clump: 'kubejs:clump_silver',      dirty: 'kubejs:dirty_dust_silver',      dust: 'immersiveengineering:dust_silver',    ingot: 'immersiveengineering:ingot_silver' },
		{ k: 'aluminum',  clump: 'kubejs:clump_aluminum',    dirty: 'kubejs:dirty_dust_aluminum',    dust: 'immersiveengineering:dust_aluminum',  ingot: 'immersiveengineering:ingot_aluminum' },
		{ k: 'cobalt',    clump: 'kubejs:clump_cobalt',      dirty: 'kubejs:dirty_dust_cobalt',      dust: 'abyssia:cobalt_powder',           ingot: 'abyssia:cobalt_ingot' },
		{ k: 'manganese', clump: 'kubejs:clump_manganese',   dirty: 'kubejs:dirty_dust_manganese',   dust: 'abyssia:manganese_powder',        ingot: 'abyssia:manganese_ingot' },
		{ k: 'tungsten',  clump: 'kubejs:clump_tungsten',    dirty: 'kubejs:dirty_dust_tungsten',    dust: 'abyssia:tungsten_powder',         ingot: 'abyssia:tungsten_ingot' },
		{ k: 'vanadium',  clump: 'kubejs:clump_vanadium',    dirty: 'kubejs:dirty_dust_vanadium',    dust: 'abyssia:vanadium_powder',         ingot: 'abyssia:vanadium_ingot' },
		{ k: 'yttrium',   clump: 'kubejs:clump_yttrium',     dirty: 'kubejs:dirty_dust_yttrium',     dust: 'abyssia:yttrium_powder',          ingot: 'abyssia:yttrium_ingot' },
		{ k: 'tellurium', clump: 'kubejs:clump_tellurium',   dirty: 'kubejs:dirty_dust_tellurium',   dust: 'abyssia:tellurium_powder',        ingot: 'abyssia:tellurium_ingot' },
		// ---- 2026-11-25 追加：钛 / 铌 ----
		// 钛：矿石 c:ores/titanium = ltxi 钛矿 + unbound 钛铁矿；粗矿 = ltxi:raw_titanium + unbound:raw_ilmenite
		//     锭口统一到 unbound:titanium_ingot（火箭主线），ltxi 的钛锭靠 1:1 转换补（见第 8 节）
		{ k: 'titanium',  clump: 'kubejs:clump_titanium',    dirty: 'kubejs:dirty_dust_titanium',    dust: 'unbound:titanium_dust',           ingot: 'unbound:titanium_ingot',             block: 'ltxi:raw_titanium_block' },
		// 铌：**只进粉碎/洗净，不出锭**（2026-12-10 三轮修正）
		//   原意是删「dust_niobium → niobium_ingot」这一条偷跑，结果整条 METALS 条目被移除，
		//   连带把「粗铌 → 碎块 → 污浊粉 → 铌粉」也删了 → S4 湿法线原料断供。
		//   现在条目回到表里，但第 4 节（碎块/粉 → 锭）显式跳过铌，
		//   所以铌粉只能进湿法线，不能一步烧成锭。
		{ k: 'niobium',   clump: 'kubejs:clump_niobium',     dirty: 'kubejs:dirty_dust_niobium',     dust: 'kubejs:dust_niobium',             ingot: 'ltxi:niobium_ingot' },
		// ---- 2026-12-10 铌退出统一矿链（替换老链，走 S4 湿法线）----
		//   铌锭 ltxi:niobium_ingot 唯一来源 = S4 湿法线终点电子束熔炼炉；
		//   矿链粉碎/洗净环节保留（dust_niobium 作 S4-1 酸浸原料），
		//   只删「dust_niobium→锭」烧炼出口（本条 METALS 表不再含 niobium）。
		// ---- 2026-11-25 追加：锇（第 17 种，用户拍板）----
		// 全链复用 MEK 自带物品+标签（clump/dirty/dust/raw/ingot 全在 c: 标签里），
		// 矿源 = MEK 锇矿重新生成（config/Mekanism/world.toml [osmium] = true，需重启）
		{ k: 'osmium',    clump: 'mekanism:clump_osmium',    dirty: 'mekanism:dirty_dust_osmium',    dust: 'mekanism:dust_osmium',            ingot: 'mekanism:ingot_osmium',              block: 'mekanism:block_raw_osmium' }
	]
	const rawTag = m => `#c:raw_materials/${m.k}`

	// ========================================================
	// 1. 绕道清理：任何一步跳过链条的配方全删
	// ========================================================
	// 2026-12-11 锰线封口：全类型删除所有输出 abyssia:manganese_ingot 的配方。
	//   锰锭唯一出口 = S3 锰线（起点 abyssia:manganese_powder）；此处按 output 兜底，
	//   覆盖 mod 原生 / 数据包 / 其它脚本追加的任何直出锰锭配方（包括非烧炼类型）。
	event.remove({ output: 'abyssia:manganese_ingot' })

	// 2026-12-11 锰精矿旁路清理：abyssia 原生「锰壳 → 锰精矿 → 锰粉」绕过 S3 矿链。
	//   源头 manganese_concentrate_from_crust 存在，删除源头 + 两条精矿直烧锰粉捷径。
	event.remove({ id: 'abyssia:manganese_concentrate_from_crust' })
	event.remove({ id: 'abyssia:manganese_powder_from_concentrate_blasting' })
	event.remove({ id: 'abyssia:manganese_powder_from_concentrate_smelting' })
	METALS.forEach(m => {
		// IE 碎石机：矿石/粗矿/粗矿块 → 粉
		event.remove({ id: `immersiveengineering:crusher/ore_${m.k}` })
		event.remove({ id: `immersiveengineering:crusher/raw_ore_${m.k}` })
		event.remove({ id: `immersiveengineering:crusher/raw_block_${m.k}` })
		// LT 研磨机：矿石 → 矿粒 / 3 粉
		event.remove({ id: `ltxi:grinding/grind_${m.k}_ores` })
		event.remove({ id: `ltxi:grinding/grind_raw_${m.k}_materials` })
		// MEK 富集室：矿石/粗矿/粗矿块/锭/污浊粉 → 粉（洗净口在第 6 节重发）
		event.remove({ id: `mekanism:processing/${m.k}/dust/from_ore` })
		event.remove({ id: `mekanism:processing/${m.k}/dust/from_raw_ore` })
		event.remove({ id: `mekanism:processing/${m.k}/dust/from_raw_block` })
		event.remove({ id: `mekanism:processing/${m.k}/dust/from_ingot` })
		event.remove({ id: `mekanism:processing/${m.k}/dust/from_dirty_dust` })
		// MEK 提纯室：矿石/粗矿 → 碎块×3（跳过第一步且三倍产出）
		event.remove({ id: `mekanism:processing/${m.k}/clump/from_ore` })
		event.remove({ id: `mekanism:processing/${m.k}/clump/from_raw_ore` })
		// MEK 粉碎机：碎块 → 污浊粉（机器已封，配方清掉避免规则双写）
		event.remove({ id: `mekanism:processing/${m.k}/dirty_dust/from_clump` })
		// MEK 化学注射室：矿石/粗矿 → 碎片×4（4x 链入口，绕道）
		event.remove({ id: `mekanism:processing/${m.k}/shard/from_ore` })
		event.remove({ id: `mekanism:processing/${m.k}/shard/from_raw_ore` })
		// EIO 半自磨机：矿石/原矿/锭 → EIO 粉（EIO 粉已退役）
		event.remove({ id: `enderio:sag_milling/${m.k}_ore` })
		event.remove({ id: `enderio:sag_milling/raw_${m.k}` })
		event.remove({ id: `enderio:sag_milling/${m.k}` })
		// 该锭的所有熔炉+高炉配方一律先清（矿石/粗矿/粗矿块/碎块/粉 全清），
		//   第 4 节只把允许的两档（碎块、干净粉）重发回来
		event.remove({ type: 'minecraft:smelting', output: m.ingot })
		event.remove({ type: 'minecraft:blasting', output: m.ingot })
	})
	// 下界金矿直砸成金粉（同样的绕道）
	event.remove({ id: 'immersiveengineering:crusher/nether_gold' })

	// ---- 钛 / 铌 额外清理（2026-11-25 并链）----
	// ltxi 自己的「钛矿/粗钛 → ltxi:钛锭」熔炉+高炉配方：另一条 1 锭绕道，
	//   且会让 ltxi 钛锭脱离统一链（链口固定为 unbound:titanium_ingot）
	;['smelting', 'blasting'].forEach(t => event.remove({ type: `minecraft:${t}`, output: 'ltxi:titanium_ingot' }))
	// unbound 自家的「粗矿 → 自家粉×2」粉碎：跳过碎块环节，绕开整条链
	;[
		'unbound:crushing/iron_dust_from_raw_iron',
		'unbound:crushing/gold_dust_from_raw_gold',
		'unbound:crushing/lead_dust_from_raw_galena',
		'unbound:crushing/titanium_dust_from_raw_ilmenite',
		'unbound:compat/create/crushing/iron_dust_from_raw_iron',
		'unbound:compat/create/crushing/gold_dust_from_raw_gold',
		'unbound:compat/create/crushing/lead_dust_from_raw_galena',
		'unbound:compat/create/crushing/titanium_dust_from_raw_ilmenite',
		'unbound:compat/create/milling/lead_dust_from_raw_galena',
		'unbound:compat/create/milling/titanium_dust_from_raw_ilmenite'
	].forEach(id => event.remove({ id }))
	//   注：unbound:crushing/*_from_nozzle|gear|tube|valve… 这些「零件回收」保留
	console.info('[矿链] 钛/铌 绕道已清：ltxi 钛锭烧炼、unbound 粗矿直砸粉')

	// ---- 副锭绕道（同一金属的第二个锭）----
	//   unbound:lead_ingot（方铅矿锭） / IE 铅铀锭 / EIO 银锭 / Forestry 锡锭
	//   这些锭被各自模组的配方写死引用，不能删物品，但**不能有独立矿源**：
	//   矿源全部收归链口（MEK 铅铀锡锭 / IE 银锭），副锭靠第 8 节 1:1 兑换。
	;['smelting', 'blasting'].forEach(t => {
		event.remove({ type: `minecraft:${t}`, output: 'unbound:lead_ingot' })
		event.remove({ type: `minecraft:${t}`, output: 'immersiveengineering:ingot_lead' })
		event.remove({ type: `minecraft:${t}`, output: 'immersiveengineering:ingot_uranium' })
		event.remove({ type: `minecraft:${t}`, output: 'enderio_evolution:silver_ingot' })
		// 2026-12-15 锡统一 MEK：Forestry 锡矿/粗矿直烧锭是逃课口，全清
		event.remove({ type: `minecraft:${t}`, output: 'forestry:tin_ingot' })
	})

	// 污浊粉禁止烧炼（兜底）
	event.remove({ type: 'minecraft:smelting', output: /^(mekanism|kubejs):dirty_dust_[a-z]+$/ })
	event.remove({ type: 'minecraft:blasting', output: /^(mekanism|kubejs):dirty_dust_[a-z]+$/ })
	event.remove({ type: 'minecraft:smoking',   output: /^(mekanism|kubejs):dirty_dust_[a-z]+$/ })
	event.remove({ type: 'minecraft:campfire_cooking', output: /^(mekanism|kubejs):dirty_dust_[a-z]+$/ })
	console.info('[矿链] 绕道已清：IE/EIO/LT/MEK 全系矿石直出粉、MEK 提纯/注射/粉碎、污浊粉烧炼')

	// ========================================================
	// 2. 第一步：1 粗矿 → 2 碎块（粉碎机 25% 概率 +1）
	// ========================================================
	METALS.forEach(m => {
		event.custom({
			type: 'enderio:sag_milling', energy: 1200,
			input: { tag: `c:raw_materials/${m.k}` },
			outputs: [
				{ item: { count: 2, id: m.clump } },
				{ item: { count: 1, id: m.clump }, chance: 0.25 }
			]
		})
		event.custom({
			type: 'immersiveengineering:crusher', energy: 3000,
			input: { tag: `c:raw_materials/${m.k}` },
			result: { basePredicate: { item: m.clump }, count: 2 },
			// 2026-11-25：粗铝土矿在 IE 碎石机（T2）碾碎时 15% 副产【污浊砷化镓粉】
			//   （镓伴生铝土矿；T1 的 SAG 不给，洗净后才能用 → 见 unbound_circuit_components.js 1 段）
			secondaries: m.k === 'aluminum'
				? [
					{ output: { item: m.clump, count: 1 }, chance: 0.25 },
					{ output: { item: 'kubejs:dirty_gallium_arsenide_dust', count: 1 }, chance: 0.15 }
				]
				: [{ output: { item: m.clump, count: 1 }, chance: 0.25 }]
		})
		// 矿石 → 粗矿（深渊矿挖了掉矿石块时的兜底；主世界矿本来就掉粗矿，1:1 不增收益）
		event.custom({
			type: 'enderio:sag_milling', energy: 1200,
			input: { tag: `c:ores/${m.k}` },
			outputs: [{ item: { count: 1, tag: `c:raw_materials/${m.k}` } }]
		})
		// 同上，IE 碎石机也补一条（否则 JEI 里「铝土矿」这类矿石在碎石机里查不到配方）
		event.custom({
			type: 'immersiveengineering:crusher', energy: 3000,
			input: { tag: `c:ores/${m.k}` },
			result: { basePredicate: { tag: `c:raw_materials/${m.k}` }, count: 1 }
		})
	})

	// ========================================================
	// 3. 第二步：1 碎块 → 3 污浊粉（粉碎机 25% 概率 +1）
	// ========================================================
	METALS.forEach(m => {
		event.custom({
			type: 'enderio:sag_milling', energy: 1600,
			input: { item: m.clump },
			outputs: [
				{ item: { count: 3, id: m.dirty } },
				{ item: { count: 1, id: m.dirty }, chance: 0.25 }
			]
		})
		event.custom({
			type: 'immersiveengineering:crusher', energy: 3200,
			input: { item: m.clump },
			result: { basePredicate: { item: m.dirty }, count: 3 },
			secondaries: [{ output: { item: m.dirty, count: 1 }, chance: 0.25 }]
		})
	})

	// ========================================================
	// 3.5 锤子 = 手动粉碎（IE hammer_crushing）
	//     粗矿+锤 → 碎块×2；碎块+锤 → 污浊粉×3（固定产出，无概率加成）
	// ========================================================
	// ⚠ 2026-11-25 修：原来只清 iron/gold/copper/lead/uranium 5 种，而 IE 自带的
	//   「手锤粉碎」对 铝/镍/银 同样存在（配方 id 一模一样，只是我们没写进名单），
	//   结果 JEI 里「粗铝矿 + 锤 → 铝粉」「粗镍矿 → 镍粉」「粗银矿 → 银粉」照旧绕过整条链。
	//   带 tag 条件的 钴/钨/锇/锡/铂/锌/砷 一并清掉，避免哪天谁挂了 c: 标签就复活。
	const IE_HAMMER_METALS = [
		'iron', 'gold', 'copper', 'lead', 'uranium',
		'nickel', 'silver', 'aluminum',
		'cobalt', 'tungsten', 'osmium', 'tin', 'platinum', 'zinc', 'ardite',
		'titanium', 'niobium'
	]
	IE_HAMMER_METALS.forEach(k => {
		event.remove({ id: `immersiveengineering:crafting/hammercrushing_${k}` })
		event.remove({ id: `immersiveengineering:crafting/raw_hammercrushing_${k}` })
	})
	METALS.forEach(m => {
		event.custom({
			type: 'immersiveengineering:hammer_crushing',
			input: { tag: `c:raw_materials/${m.k}` },
			result: { id: m.clump, count: 2 }
		})
		event.custom({
			type: 'immersiveengineering:hammer_crushing',
			input: { item: m.clump },
			result: { id: m.dirty, count: 3 }
		})
	})
	console.info('[矿链] 锤子手动粉碎：粗矿→碎块×2→污浊粉×3（14 种金属，固定产出）')

	// ========================================================
	// 3.7 MEK 粉碎机：主矿链粉碎通道（2026-11-25 用户定稿）
	//     定位 = 比 IE 碎石机更强的存在，接过矿链粉碎主力：
	//       粗矿 → 碎块 ×3（IE 是 2 + 25% 副产 ≈ 2.25）
	//       碎块 → 污浊粉 ×4（IE 是 3 + 25% 副产 ≈ 3.25）
	//     MEK crushing 无副产物栏 → 用固定产出直接压过 IE
	//     能耗 5 FE/t × 固定时长，比 IE 碎石机 3000~3200 FE/次便宜
	//
	//  ⚠ 矿石 → 粗矿 ×1 这一步【不能】放在 MEK：crushing 的 output 走 ItemStack 编解码，
	//    只认 {count, id}，写 {tag:...} 直接 "No key id in MapLike" 报错（2026-11-25 实测 17 条）。
	//    这一步继续由 IE 碎石机（outputs 支持 tag）+ EIO 半自磨机（basePredicate 支持 tag）承担，
	//    两家都能吃 c:ores/* 出 c:raw_materials/*，产出与原来一致，不需要 MEK 重复。
	// ========================================================
	METALS.forEach(m => {
		event.custom({
			type: 'mekanism:crushing',
			input: { count: 1, tag: `c:raw_materials/${m.k}` },
			output: { count: 3, id: m.clump }
		})
		event.custom({
			type: 'mekanism:crushing',
			input: { count: 1, item: m.clump },
			output: { count: 4, id: m.dirty }
		})
	})
	console.info('[矿链] MEK 粉碎机接入：粗矿→碎块×3 / 碎块→污浊粉×4（全 ' + METALS.length + ' 种；矿石→粗矿 由 IE 碎石机/SAG 承担）')

	// ========================================================
	// 4. 烧炼：碎块→1锭 / 干净粉→1锭
	//    （2026-11-25 用户定稿：**粗矿、粗矿块一律不能直烧锭**，只能粉碎进链）
	//    （清炉那段已把矿石/粗矿/粗矿块/旧配方的烧炼全部清掉，这里只补允许的两档）
	// ========================================================
	// 2026-12-06 钛例外：碎块/干净粉不再直烧成锭。
	//   钛锭出口只走机器：LTX 纯净钛粉 → 冲压坯体 → 电弧炉/HTR；
	//                     钛铁矿粉 → 四氯化钛 → 金红石 → 海绵钛 → HTR。
	//   碎块/污浊粉/干净粉仍保留，只作为两条线的上游原料。
	// 2026-12-10 铌同理：铌粉只作 S4-1 酸浸原料，锭出口只走湿法线终点（电子束熔炼）。
	// 2026-12-11 锰同理：锰碎块/锰粉只作 S3 锰线原料（起点=锰粉），
	//   锭出口后续由锰线产出 —— 碎块/粉的 smelting + blasting 四条逃课口全部移除。
	METALS.filter(m => m.k !== 'titanium' && m.k !== 'niobium' && m.k !== 'manganese').forEach(m => {
		event.smelting(m.ingot, m.clump).xp(0.7).cookingTime(200).id(`kubejs:ore_chain/${m.k}_clump_smelt`)
		event.blasting(m.ingot, m.clump).xp(0.7).cookingTime(100).id(`kubejs:ore_chain/${m.k}_clump_blast`)
		event.smelting(m.ingot, `#c:dusts/${m.k}`).xp(1.0).cookingTime(200).id(`kubejs:ore_chain/${m.k}_dust_smelt`)
		event.blasting(m.ingot, `#c:dusts/${m.k}`).xp(1.0).cookingTime(100).id(`kubejs:ore_chain/${m.k}_dust_blast`)
	})
	// 2026-12-15 用户定稿：铁/铜粗矿允许直接烧成锭（否则开局连铁镐都做不出来）。
	//   仅这两种开例外，其余金属粗矿仍禁止直烧；数值用原版默认（xp 0.7 / 200t）。
	;['iron', 'copper'].forEach(k => {
		const raw = k === 'iron' ? 'minecraft:raw_iron' : 'minecraft:raw_copper'
		const ingot = k === 'iron' ? 'minecraft:iron_ingot' : 'minecraft:copper_ingot'
		event.smelting(ingot, raw).xp(0.7).cookingTime(200).id(`kubejs:ore_chain/${k}_raw_smelt`)
		event.blasting(ingot, raw).xp(0.7).cookingTime(100).id(`kubejs:ore_chain/${k}_raw_blast`)
	})
	console.info('[矿链] 烧炼只留两档：碎块=1锭 / 干净粉=1锭（粗矿、粗矿块不可直烧；钛/铌/锰除外；铁/铜粗矿例外可直烧）')

	// ========================================================
	// 5. 洗净口 ①：IE 灌装机（水 250mB + 污浊粉 → 干净粉）
	// ========================================================
	METALS.forEach(m => {
		event.custom({
			type: 'immersiveengineering:bottling_machine',
			input: { basePredicate: { item: m.dirty }, count: 1 },
			fluid: { tag: 'minecraft:water', amount: 250 },
			results: [{ basePredicate: { item: m.dust }, count: 1 }]
		})
	})

	// ========================================================
	// 6. 洗净口 ②：MEK 富集室（污浊粉 → 干净粉）
	// ========================================================
	METALS.forEach(m => {
		event.custom({
			type: 'mekanism:enriching',
			input: { count: 1, tag: `c:dirty_dusts/${m.k}` },
			output: { count: 1, id: m.dust }
		})
	})
	console.info('[矿链] 洗净口就绪：IE灌装机(水) + MEK富集室；炼药锅见 BlockEvents')

	// ========================================================
	// 8. 钛锭口径统一（2026-12-06 用户定稿：两条独立矿物线）
	//    · LTX 纯净钛线：ltxi 钛矿 → 钛碎块 → 污浊钛粉 → unbound:titanium_dust
	//                     →(冲压) 纯净钛坯体 →(电弧炉/HTR) ltxi:titanium_ingot
	//    · 钛铁矿线    ：钛铁矿 → 钛铁矿碎块 → 污浊钛铁矿粉 → 钛铁矿粉
	//                     → 四氯化钛 → 金红石 → 海绵钛 →(HTR) ltxi:titanium_ingot
	//    两条线的碎块/粉/坯互不通用；钛锭出口统一 ltxi:titanium_ingot。
	//    单向兑换仅用于消化旧存档的 unbound:titanium_ingot（已无任何产出）。
	event.shapeless('ltxi:titanium_ingot', ['unbound:titanium_ingot'])
		.id('kubejs:ore_chain/titanium_ingot_ltxi_convert')
	// 副锭兑换：链口出 MEK 铅/铀锭、IE 银锭，各模组第二锭靠 1:1 换
	event.shapeless('unbound:lead_ingot', ['mekanism:ingot_lead'])
		.id('kubejs:ore_chain/lead_ingot_unbound_convert')
	event.shapeless('immersiveengineering:ingot_lead', ['mekanism:ingot_lead'])
		.id('kubejs:ore_chain/lead_ingot_ie_convert')
	event.shapeless('mekanism:ingot_lead', ['immersiveengineering:ingot_lead'])
		.id('kubejs:ore_chain/lead_ingot_ie_to_mek_convert')
	event.shapeless('immersiveengineering:ingot_uranium', ['mekanism:ingot_uranium'])
		.id('kubejs:ore_chain/uranium_ingot_ie_convert')
	event.shapeless('mekanism:ingot_uranium', ['immersiveengineering:ingot_uranium'])
		.id('kubejs:ore_chain/uranium_ingot_ie_to_mek_convert')
	event.shapeless('immersiveengineering:raw_lead', ['mekanism:raw_lead'])
		.id('kubejs:ore_chain/raw_lead_ie_convert')
	event.shapeless('mekanism:raw_lead', ['immersiveengineering:raw_lead'])
		.id('kubejs:ore_chain/raw_lead_ie_to_mek_convert')
	event.shapeless('immersiveengineering:raw_uranium', ['mekanism:raw_uranium'])
		.id('kubejs:ore_chain/raw_uranium_ie_convert')
	event.shapeless('mekanism:raw_uranium', ['immersiveengineering:raw_uranium'])
		.id('kubejs:ore_chain/raw_uranium_ie_to_mek_convert')
	event.shapeless('enderio_evolution:silver_ingot', ['immersiveengineering:ingot_silver'])
		.id('kubejs:ore_chain/silver_ingot_eio_convert')
	// 2026-12-15 锡统一 MEK：玩家旧存档挖到的 Forestry 锡锭/粗矿/矿石可 1:1 转 MEK，
	//    bidirectional 让 MEK 锡也能换回 Forestry 锡（Forestry 机器/蜜蜂链可能写死引用）。
	event.shapeless('mekanism:ingot_tin', ['forestry:tin_ingot'])
		.id('kubejs:ore_chain/tin_ingot_forestry_to_mek_convert')
	event.shapeless('forestry:tin_ingot', ['mekanism:ingot_tin'])
		.id('kubejs:ore_chain/tin_ingot_mek_to_forestry_convert')
	event.shapeless('mekanism:raw_tin', ['forestry:raw_tin'])
		.id('kubejs:ore_chain/raw_tin_forestry_to_mek_convert')
	event.shapeless('forestry:raw_tin', ['mekanism:raw_tin'])
		.id('kubejs:ore_chain/raw_tin_mek_to_forestry_convert')
	console.info('[矿链] 锭口径兑换：钛(unbound→ltxi) / 铅铀(MEK↔unbound,IE) / 银(IE→EIO) / 锡(MEK↔Forestry)，粗矿 MEK↔IE/Forestry，均 1:1')
})

// ============================================================
// 7. 洗净口 ③：丢水里洗（前期手动）—— 污浊粉丢进水里 → 自动变干净粉
//   2026-12-16 三次右键返工全失效（诊断日志一条未打印，RHINO 里 event.item/block
//   的 Java 对象取值静默失败）→ 改为 LevelEvents.tick 轮询落水物品实体：
//   每 10 tick 扫一次全世界 item 实体，isInWater() 且物品在洗净表里 → 原地替换。
//   不消耗水、不消耗炼药锅水位；干净粉数量 = 原堆叠数量。
// ============================================================
const CAULDRON_WASH = {
	'mekanism:dirty_dust_iron': 'mekanism:dust_iron',
	'mekanism:dirty_dust_gold': 'mekanism:dust_gold',
	'mekanism:dirty_dust_copper': 'mekanism:dust_copper',
	'mekanism:dirty_dust_lead': 'mekanism:dust_lead',
	'mekanism:dirty_dust_uranium': 'mekanism:dust_uranium',
	'kubejs:dirty_dust_nickel': 'immersiveengineering:dust_nickel',
	'kubejs:dirty_dust_silver': 'immersiveengineering:dust_silver',
	'kubejs:dirty_dust_aluminum': 'immersiveengineering:dust_aluminum',
	'kubejs:dirty_dust_cobalt': 'abyssia:cobalt_powder',
	'kubejs:dirty_dust_manganese': 'abyssia:manganese_powder',
	'kubejs:dirty_dust_tungsten': 'abyssia:tungsten_powder',
	'kubejs:dirty_dust_vanadium': 'abyssia:vanadium_powder',
	'kubejs:dirty_dust_yttrium': 'abyssia:yttrium_powder',
	'kubejs:dirty_dust_tellurium': 'abyssia:tellurium_powder',
	// 2026-11-25 并链：钛 / 铌
	'kubejs:dirty_dust_titanium': 'unbound:titanium_dust',
	// 2026-12-06 钛铁矿专属链（独立于 LTX 纯净钛链）
	'kubejs:dirty_ilmenite_dust': 'kubejs:ilmenite_dust',
	'kubejs:dirty_dust_niobium': 'kubejs:dust_niobium',
	// 2026-11-25 并链：锇（第 17 种，全用 MEK 物品）
	'mekanism:dirty_dust_osmium': 'mekanism:dust_osmium',
	// 2026-11-25：砷化镓（IE 碎石机 15% 副产 → 洗成粉）
	'kubejs:dirty_gallium_arsenide_dust': 'kubejs:gallium_arsenide_dust'
}

// 物品实体的 id：多通道取值（原生 ItemStack → Item → ResourceLocation），
//   与 moon_flora 的 mpItemId 同款写法，避免 RHINO 里裸比较静默失败。
function washStackId(stack) {
	if (stack == null) return ''
	try { var s = String(stack.id); if (s && s !== 'undefined' && s !== 'null' && s.length > 0) return s } catch (e) { }
	try { var i = stack.getItem(); if (i != null) return String(i.builtInRegistryHolder().key().location()) } catch (e1) { }
	try { return String(stack.kjs$getId()) } catch (e2) { }
	return ''
}

var _washTick = 0
var _washDiagN = 0
LevelEvents.tick(event => {
	var level = event.level
	if (level == null || level.isClientSide()) return
	// 每 10 tick（0.5 秒）扫一次，降低开销
	_washTick++
	if (_washTick % 10 !== 0) return

	// 实体列表：KubeJS 暴露为 level.entities（kjs$getEntities），兼容 kjs$getMcEntities
	var entities = null
	try { entities = level.entities } catch (e0) { }
	if (entities == null) { try { entities = level.kjs$getEntities() } catch (e0b) { } }
	if (entities == null) { try { entities = level.kjs$getMcEntities() } catch (e0c) { } }
	if (entities == null) return

	var it = null
	try { it = entities.iterator() } catch (e1) { }
	if (it == null) return

	while (it.hasNext()) {
		var ent = it.next()
		if (ent == null) continue

		// 只处理真正在水里的物品实体（isInWater 是 MC 原生 public boolean）
		var inWater = false
		try { inWater = ent.isInWater() === true } catch (e2) { }
		if (!inWater) continue

		// 只看 item 实体：能拿到 ItemStack 且有 getItem()
		var stack = null
		try {
			if (typeof ent.getItem === 'function') stack = ent.getItem()
		} catch (e3) { }
		var empty = false
		try { empty = stack.isEmpty() } catch (ee) { }
		if (stack == null || empty) continue

		var itemId = washStackId(stack)
		var out = CAULDRON_WASH[itemId]
		if (!out) continue

		var count = 1
		try { count = stack.getCount() } catch (e4) { }
		if (!(count > 0)) count = 1

		// 记录坐标（item 实体原地替换不需要，兜底生成时用）
		var x = 0, y = 0, z = 0
		try { x = ent.getX(); y = ent.getY(); z = ent.getZ() } catch (e5) { }

		var newStack = Item.of(out, count)
		var done = false
		// 首选：ItemEntity.setItem() 原位替换（不增删实体，最安全，反编译确认存在）
		try { ent.setItem(newStack); done = true } catch (e6) { }
		// 兜底：原地生成干净粉 + 丢弃原实体
		if (!done) {
			try {
				ent.spawnAtLocation(newStack, 0)
				ent.discard()
				done = true
			} catch (e7) { }
		}
		if (!done) {
			console.error('[矿链] 丢水洗净替换失败：' + itemId + ' → ' + out)
			continue
		}

		if (_washDiagN < 20) {
			_washDiagN++
			console.info('[洗矿·丢水] ' + itemId + ' ×' + count + ' → ' + out + ' @ ' + x.toFixed(1) + ',' + y.toFixed(1) + ',' + z.toFixed(1))
		}
	}
})
console.info('[矿链] 丢水洗净已挂载（LevelEvents.tick 每10t轮询）：污浊粉丢进水里 → 干净粉（按堆叠数量，不耗水）')
