// ============================================================
// Unbound 整合包 · 矿辞统一（NeoForge 标准 c: 标签）
// 生成：WorkBuddy · 2026-11-22
// 作用：让不同模组的同类材料互相认得，JEI/机器都能用标签输入
// 改完 /reload 即生效
// ============================================================

ServerEvents.tags('item', event => {
	// --- 黑曜石（2026-12-16 修复匠魂炉无法熔炼黑曜石）---
	//   匠魂自带配方 modernfoundry:smeltery/melting/obsidian/block 用的是
	//   c:obsidian（单数），而全包从未定义该标签 → 熔炼永远匹配不到、提示"无法被熔炼"。
	//   同时补 c:obsidians（复数）：EIO 半自磨机 sag_milling/obsidian 也要它（此前同样空标签）。
	event.add('c:obsidian', 'minecraft:obsidian')
	event.add('c:obsidian', '#c:obsidians/normal')   // 彩色黑曜石一并可熔炼
	event.add('c:obsidians', 'minecraft:obsidian')

	// --- 锭 ---
	event.add('c:ingots/titanium', 'ltxi:titanium_ingot')
	event.add('c:ingots/niobium', 'ltxi:niobium_ingot')
	// 复合合金锭：钢+康铜+生动合金压合厚锭（T2+ 结构材料，后续配方统一用标签引用）
	event.add('c:ingots/composite_alloy', 'kubejs:composite_alloy_ingot')
	// 高强度铁合金板（EVO 铁合金锭压板，2026-11-24）：后续配方统一用 c:plates/construction_alloy
	event.add('c:plates/construction_alloy', 'kubejs:hs_iron_alloy_plate')
	// 钛板（2026-12-06）：辊压机 1 钛锭→2 板，精英机器外壳的主结构板材
	event.add('c:plates/titanium', 'kubejs:titanium_plate')
	// 钛棒 / 钛环（2026-12-06）：IE 冲压机 1 钛锭 + 杆/环模具 → 2 件
	event.add('c:rods/titanium', 'kubejs:titanium_rod')
	event.add('c:rings/titanium', 'kubejs:titanium_ring')
	// 深空蜂窝体合金锭：星舰级结构材料（原料只在星舰专属星球产出）
	event.add('c:ingots/deep_space_honeycomb', 'kubejs:deep_space_honeycomb_ingot')

	// --- 粉末（2026-11-25 改：矿粉以 MEK 为标准）
	//     铁/金/铜 的 MEK 粉由本模组自带 c:dusts/* 声明，不再挂 EIO 粉末，
	//     否则标签里又会出现两种铁粉（用户明确要求"统一一种物品"）。
	//     仅保留煤粉体系（EIO 煤粉是煤粉标准件）
	event.add('c:dusts/coal', 'enderio:powdered_coal')

	// --- 粗矿 ---
	event.add('c:raw_materials/titanium', 'ltxi:raw_titanium')
	event.add('c:raw_materials/niobium', 'ltxi:raw_niobium')

	// --- 硫（Abyssia 的硫挂标准标签，供将来其他模组配方引用） ---
	event.add('c:gems/sulfur', 'abyssia:sulfur')
	// MEK 化学氧化机只认 c:dusts/sulfur；IE 的 dust_sulfur 没有任何产出配方（纯消耗品），
	// 包内硫源（abyssia 硫 / unbound 硫化物破碎）挂进粉尘标签，硫酸链才通（2026-11-26）
	event.add('c:dusts/sulfur', 'abyssia:sulfur')
	event.add('c:dusts/sulfur', 'unbound:sulfur')

	// --- 硅粉（2026-11-26 硅链）：统一矿辞，后续电感/晶圆/SOC 配方走标签引用 ---
	event.add('c:dusts/silicon', 'kubejs:silicon_dust')

	// --- v2.1 IE 接入：统一三模组矿辞，前期机器配方全走标签 ---
	// IE 钢锭保险（IE 自带 c:ingots/steel，这里再挂一次防删改）；
	// EIO evo 的 crude_steel 走独立 crude_steel 标签，故意不并入——防止绕过 T1 钢税
	event.add('c:ingots/steel', 'immersiveengineering:ingot_steel')
	// IE 粉尘/焦煤 → 统一进煤粉与焦煤标签（IE 粉尘实名为 dust_coke）
	event.add('c:dusts/coal', 'immersiveengineering:dust_coke')
	// 焦炭粉：电极成型机（S2-3）的石墨电极/针状石墨锭原料（2026-12-10）
	event.add('c:dusts/coal_coke', 'immersiveengineering:dust_coke')
	event.add('c:coal_coke', 'immersiveengineering:coal_coke')
	event.add('c:coal_coke', 'immersiveengineering:coal_coke_block')
	// IE 矿物锭挂标准标签（铜/镍自动，银/铝为彩蛋消费端预留）
	event.add('c:ingots/silver', 'immersiveengineering:ingot_silver')
	event.add('c:ingots/aluminum', 'immersiveengineering:ingot_aluminum')
	// 2026-12-15 用户定稿：铅/铀/锡统一保留 MEK。
	// IE 铅/铀锭退出通用矿辞（旧存档仍可凭 1:1 兑换转成 IE 锭用老配方），
	// MEK 锭显式挂回 c:ingots/*，确保「一种金属一个锭」。
	event.remove('c:ingots/lead', 'immersiveengineering:ingot_lead')
	event.remove('c:ingots/uranium', 'immersiveengineering:ingot_uranium')
	event.add('c:ingots/lead', 'mekanism:ingot_lead')
	event.add('c:ingots/uranium', 'mekanism:ingot_uranium')
	// 2026-12-15 追加：Forestry 也产锡，且把 forestry:tin_ingot 挂进 c:ingots/tin。
	//   已关其世界生成，这里再剔除矿辞，避免旧存档的 Forestry 锡锭混进统一链。
	//   旧物品靠 1:1 兑换转 MEK（见 unbound_ore_chain.js）。
	event.remove('c:ingots/tin', 'forestry:tin_ingot')
	event.add('c:ingots/tin', 'mekanism:ingot_tin')
	// 粗矿：IE 粗铅/粗铀退出 c:raw_materials，MEK 粗矿挂回；锡只有 MEK
	;['lead', 'uranium'].forEach(m => {
		event.remove(`c:raw_materials/${m}`, `immersiveengineering:raw_${m}`)
		event.add(`c:raw_materials/${m}`, `mekanism:raw_${m}`)
	})
	// Forestry 粗锡同剔除（Forestry datapack 挂了 c:raw_materials/tin）
	event.remove('c:raw_materials/tin', 'forestry:raw_tin')
	event.add('c:raw_materials/tin', 'mekanism:raw_tin')
	// Forestry 锡矿石（item 形态的矿辞，部分模组机器按 item tag 认）
	event.remove('c:ores/tin', 'forestry:tin_ore')
	event.remove('c:ores/tin', 'forestry:deepslate_tin_ore')
	// SpacePloitation 钽挂标准标签（T5 阶段锭 JEI 统一显示）
	event.add('c:ingots/tantalum', 'spaceploitation:tantalum_ingot')

	// --- 1 级电容（2026-11-23 用户定稿）：EIO basic + EVO grainy/silver
	//     实查 EVO 的 CapacitorDef.baseLevel：capacitor_grainy=1.0、capacitor_silver=1.0
	//     （energetic_silver=2.0 起算 2 级），EIO basic_capacitor 同为 1 级 → 正好 3 种
	//     低级机器（SAG/合金炉/斯特林/EU机器方块）的电容位统一吃这个标签，三种任一即可 ---
	event.add('c:capacitors/tier_1', 'enderio:basic_capacitor')
	if (Platform.mods['enderio_evolution'] != null) {
		event.add('c:capacitors/tier_1', 'enderio_evolution:capacitor_grainy')
		event.add('c:capacitors/tier_1', 'enderio_evolution:capacitor_silver')
	}

	// --- 禁用机隐藏（2026-11-23）：装配机是"通用方块搭结构+锤击成形"的多方块，
	//     没有配方可删，JEI 隐藏防误导；结构本体仍可搭（KubeJS 管不到成形） ---
	event.add('c:hidden_from_recipe_viewers', 'immersiveengineering:assembler')
})

// ============================================================
// 方块矿辞统一（2026-12-15 用户定稿）：银矿只保留 IE 一种。
//   主世界原本同时生成 EIO 银矿(enderio_evolution:silver_ore) 与 IE 银矿
//   (immersiveengineering:ore_silver)；两家的 c:ores/silver 会被 NeoForge 合并，
//   导致矿链/JEI 认到两座矿。已在 config/enderio_evolution/worldgen.toml 关掉
//   EIO 银矿生成，这里再把它从矿辞剔除，避免旧区块里残留的 EIO 银矿进链。
//   IE 银矿为正宗（矿链 ingot 出口 = immersiveengineering:ingot_silver）。
// ============================================================
ServerEvents.tags('block', event => {
	event.remove('c:ores/silver', 'enderio_evolution:silver_ore')
	event.remove('c:ores/silver', 'enderio_evolution:deepslate_silver_ore')

	// 2026-12-15 用户定稿：铅/铀/锡在世界生成与矿辞两方面都统一保留 MEK。
	// IE 铅/铀矿已在 immersiveengineering-server.toml 关掉 vein_size=0，这里再把矿石
	// 从 c:ores/* 剔除，避免旧区块残留矿仍进同一条链/JEI；MEK 矿石显式挂回。
	;['lead', 'uranium'].forEach(m => {
		event.remove(`c:ores/${m}`, `immersiveengineering:ore_${m}`)
		event.remove(`c:ores/${m}`, `immersiveengineering:deepslate_ore_${m}`)
		event.add(`c:ores/${m}`, `mekanism:${m}_ore`)
		event.add(`c:ores/${m}`, `mekanism:deepslate_${m}_ore`)
	})
	// 锡：2026-12-15 玩家反馈同处挖到 MEK+Forestry 两种锡矿 → 统一保留 MEK。
	//   Forestry 锡矿生成已关（forestry-server.toml spawn_tin_ore=false），其
	//   datapack 把矿石挂了 c:ores/tin，这里剔除，避免旧区块残留矿进链/JEI。
	event.remove('c:ores/tin', 'forestry:tin_ore')
	event.remove('c:ores/tin', 'forestry:deepslate_tin_ore')
	event.add('c:ores/tin', 'mekanism:tin_ore')
	event.add('c:ores/tin', 'mekanism:deepslate_tin_ore')
})
