// ============================================================
// unbound_mek_integration.js —— 通用机械(Mekanism)接入方案
// 2026-11-24 拍板：
//   定位：EIO 大前期 → IE 前中期 → Mek 中后期高级工业 → ltxi 中后期并轨
//   装备保留：MekaSuit / MekaTool / 传送机 / 纸箱
// 规则（沿用）：外来模组只出设备不出资源。
//   - 矿物世界生成（2026-12-15 最终定稿）：锡/铅/铀统一保留 Mekanism 自身生成
//     （IE 的铅/铀 vein_size=0 已关、Forestry 锡已关；矿辞也统一到 MEK 矿）。
//     osmium / salt / fluorite 同样按 config/Mekanism/world.toml 现状生成
//     （盐→HCl→HF→裂变燃料链，萤石是 HF 唯一原料，封了会卡死裂变堆）。
// ⚠ 保留机器（提纯/化学注射/5x链/汽轮机/裂变/聚变等）的配方下一步
//    重写为吃包内材料（钢/石板钢/ltxi芯片/1级电容），当前暂时用原版配方。
// ============================================================

// ------------------------------------------------------------
// 1. 世界生成 —— ⚠ 不在这里做
//
// KubeJS 2101.7.2（NeoForge 1.21.1）没有 WorldgenEvents API，
// 原写法会抛 ReferenceError: "WorldgenEvents" is not defined，
// 并让本文件后续所有代码整段不执行（2026-11-24 实测）。
//
// 矿脉开关只走各模组自身配置（改完需重启，且只影响新生成区块）：
//   config/Mekanism/world.toml —— 2026-12-15 定稿现状：
//     [tin] / [lead] / [uranium] / [osmium] / [fluorite] / [salt] shouldGenerate = true
//     （锡/铅/铀统一保留 MEK 生成；osmium 等维持 MEK 默认）
//   config/immersiveengineering-server.toml：
//     [ores.bauxite] vein_size = 6（铝土矿正常生成）
//     [ores.silver]  vein_size = 9（银矿唯一来源，正常生成）
//     [ores.lead]    vein_size = 0（关闭，让位给 MEK 铅）
//   config/enderio_evolution/worldgen.toml：generateSilverOre = false（让位给 IE 银）
//   config/forestry-server.toml：spawn_tin_ore = false（让位给 MEK 锡）
// ------------------------------------------------------------

// ------------------------------------------------------------
// 2. 配方封禁 + JEI 隐藏
// ------------------------------------------------------------
ServerEvents.recipes(event => {
	// --- 整台封杀的机器（2026-11-25 大放开后仅剩 4 台，见当日会话）---
	const MEK_BANNED_MACHINES = [
		// 电炉 → 位置已给 EIO 合金炉（EU 电炉先例；单方块全包最便宜，放它会跳过合金炉/电弧炉体系）
		'mekanism:energized_smelter',
		// 数字采矿机（2026-12-12 解除封禁）：改由高级装配机注册，见 unbound_machine_recipes.js
		// 组合机 → 82 条配方里 22 条「粉→矿石」倒流程，违背矿链单向原则
		'mekanism:combiner',
		// --- QIO 量子存储 → 物流主干 AE2（硬规则）---
		'mekanism:qio_drive_array', 'mekanism:qio_dashboard',
		'mekanism:qio_exporter', 'mekanism:qio_importer',
		'mekanism:qio_redstone_adapter', 'mekanism:portable_qio_dashboard',
		'mekanism:qio_drive_base', 'mekanism:qio_drive_hyper_dense',
		'mekanism:qio_drive_supermassive', 'mekanism:qio_drive_time_dilating',
		// --- 物流管道/传输器 → EIO 导管 + AE2 ---
		// 物流分类机（2026-12-12 解除封禁）：作为数字采矿机配方原料恢复
		'mekanism:basic_logistical_transporter', 'mekanism:advanced_logistical_transporter',
		'mekanism:elite_logistical_transporter', 'mekanism:ultimate_logistical_transporter',
		'mekanism:diversion_transporter', 'mekanism:restrictive_transporter',
		// --- 万能线缆（2026-11-25 用户拍板放开：能量传输 MEK 线缆回归）---
		// 'mekanism:basic_universal_cable' 等 4 条已移出封禁
	]
	// 2026-11-25 大放开：灌注机（MEK 生态前置，钢粉路径单独删）、锯木机（原木→6板自带加强）、
	//   粉碎机（主矿链粉碎通道，比 IE 碎石机强：粗矿→碎块×3 / 碎块→污浊粉×4，见 ore_chain 3.7）、
	//   电解分离器（替代已删除的自制简易电解机）、锇压缩机（锇并入矿链后连坐解除）、万能线缆×4
	//   —— 以上六类移出封禁；钢粉绕道（enriched_iron_to_dust）在下面单独补删。
	event.remove({ id: 'mekanism:processing/steel/enriched_iron_to_dust' })
	event.remove({ output: MEK_BANNED_MACHINES })
	console.info('[Mek整合] 已封杀 ' + MEK_BANNED_MACHINES.length + ' 类撞车机器/物品配方')

	// --- 资源侧：断供物品的获取配方一并清除 ---
	event.remove({ output: /^mekanism:(deepslate_)?(osmium|tin|lead|uranium)_ore$/ })
	event.remove({ output: /^mekanism:raw_(osmium|lead)$/ })
	event.remove({ output: /^mekanism:ingot_(osmium|tin|lead|uranium|steel)$/ })
	// ⚠ 2026-11-25：dust_lead 已是标准铅粉，从断供名单移除
	event.remove({ output: /^mekanism:dust_(osmium|tin|steel)$/ })
})

// ------------------------------------------------------------
// 3. JEI 隐藏（沿用包内 c:hidden_from_recipe_viewers 标签写法）
// ------------------------------------------------------------
ServerEvents.tags('item', event => {
	const MEK_HIDDEN = [
		// 封杀机器（2026-12-12 数字采矿机解除隐藏：新高级装配机配方需可见）
		'mekanism:energized_smelter',
		'mekanism:combiner',
		// MEK 自家电路板彻底退出（配方已删+标签已除名，2026-11-25 用户定稿）
		'mekanism:basic_control_circuit', 'mekanism:advanced_control_circuit',
		'mekanism:elite_control_circuit', 'mekanism:ultimate_control_circuit',
		// QIO
		'mekanism:qio_drive_array', 'mekanism:qio_dashboard',
		'mekanism:qio_exporter', 'mekanism:qio_importer',
		'mekanism:qio_redstone_adapter', 'mekanism:portable_qio_dashboard',
		'mekanism:qio_drive_base', 'mekanism:qio_drive_hyper_dense',
		'mekanism:qio_drive_supermassive', 'mekanism:qio_drive_time_dilating',
		// 物流传输器（线缆已放开；物流分类机 2026-12-12 解除隐藏，供数字采矿机配方使用）
		'mekanism:basic_logistical_transporter', 'mekanism:advanced_logistical_transporter',
		'mekanism:elite_logistical_transporter', 'mekanism:ultimate_logistical_transporter',
		'mekanism:diversion_transporter', 'mekanism:restrictive_transporter',
		// 2026-12-15 用户定稿：铅/铀/锡统一保留 MEK，相关矿石/粗矿/锭/粉/块全部解除 JEI 隐藏。
		// 钢/青铜/精炼黑曜石/萤石仍维持隐藏（非本轮统一范围）。
		'mekanism:ingot_steel',
		'mekanism:dust_steel',
		'mekanism:block_steel', 'mekanism:block_bronze',
		'mekanism:block_refined_obsidian', 'mekanism:block_refined_glowstone'
	]
	MEK_HIDDEN.forEach(id => event.add('c:hidden_from_recipe_viewers', id))
	console.info('[Mek整合] JEI 隐藏 ' + MEK_HIDDEN.length + ' 件')
})

// ------------------------------------------------------------
// 3.5 基础流体储罐：4 个铁锭 → 钢锭（2026-11-24 用户要求）
//     原版 AIA / I I / AIA（A=基础合金, I=铁锭），仅改基础档，
//     进阶/精英/终极档保持原样。
// ------------------------------------------------------------
ServerEvents.recipes(event => {
	event.remove({ id: 'mekanism:fluid_tank/basic' })
	event.shaped('mekanism:basic_fluid_tank', [
		'AIA',
		'I I',
		'AIA'
	], {
		A: '#mekanism:alloys/basic',
		I: '#c:ingots/steel'
	})
	console.info('[Mek整合] 基础流体储罐：4 铁锭 → 钢锭')
})

// ------------------------------------------------------------
// 4. 保留清单备忘（不删配方，待下一步重挂芯片闸）
//    矿处：提纯室(3x,T2闸) / 化学注射室(4x,T3闸) / 溶解→洗涤→结晶(5x,T4/T5闸)
//    化工：化学氧化室/化学灌注机/离心机/旋转冷凝机 + 加压气体管/化学储罐
//    发电：工业汽轮机(T3) / 裂变堆(T4) / 聚变堆(T5) / SPS
//         风能/太阳能各档(T3起) / 燃气发电机(烧氢，接 MEK 电解分离器副产)
//    装备：MekaSuit / MekaTool（保留）/ 自由奔跑者
//    交通：传送机 + 传送机框架（保留）
//    其他：纸箱（保留）/ 升级组件
// ------------------------------------------------------------
