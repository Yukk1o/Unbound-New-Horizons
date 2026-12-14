// ============================================================
// IE 桥接（KubeJS server，/reload 热更新）· v2.1 前期延长
//
// 定位：让 Immersive Engineering 接进阶段链，而不是平行摆着
//   1) 石板钢 T1 税入口 = IE 焦炉→鼓风炉→钢（石板钢配方在 recipes.js 已改吃 c:ingots/steel）
//   2) IE 工程方块：中心件 = 板材辊压机外壳（不再用电路闸门，2026-11-24 定稿）
//      基础/轻/重/红石四块 + 发电机单元，板位统一高强度铁合金板
//      ★ 唯一吃电路的 IE 结构件 = generator（只被柴油发电机使用）
//        → 中心位 = T1 集成电路，见下方 2) 段注释
//   3) 副产品闭环：鼓风炉炉渣 → 深板岩粉（石板钢原料），焦煤 → 煤粉
//   4) EU 前期发电机处置：熔炉发电机改吃 IE 钢（它还是岩浆机等的合成基底件，不能删），
//      爆炸发电机燃料表只留工业TNT（原版 TNT/火药燃料删除，白嫖源断根）
//
// ⚠ Rhino 注意：循环体内一律用 var
// ============================================================
ServerEvents.recipes(event => {
	if (Platform.mods['immersiveengineering'] == null) return
	var hasEIO = Platform.mods['enderio_evolution'] != null || Platform.mods['enderio'] != null

	// --------------------------------------------------------
	// 1) 炉渣闭环：鼓风炉炉渣 → 深板岩粉（石板钢税的原材料回流）
	// --------------------------------------------------------
	if (hasEIO) {
		event.custom({
			type: 'enderio:sag_milling',
			energy: 1800,
			input: { tag: 'c:slag' },
			outputs: [
				{ chance: 1.0, item: { count: 2, id: 'ltxi:deepslate_dust' } },
				{ chance: 0.3, item: { count: 1, id: 'minecraft:gravel' } }
			]
		})
		// 焦煤 → 煤粉 ×2（焦炉经济并入煤粉标签体系）
		event.custom({
			type: 'enderio:sag_milling',
			energy: 1200,
			input: { tag: 'c:coal_coke' },
			outputs: [
				{ chance: 1.0, item: { count: 2, id: 'enderio:powdered_coal' } }
			]
		})
	}

	// --------------------------------------------------------
	// 1.5) 合金粉 → 锭：删原版熔炉 + 原版高炉，保留 EIO 合金炉 / IE 电弧炉
	//   （2026-11-23 用户定稿；此前两版判断都有误，这里以反编译结果为准）
	//
	//   包内「合金粉」全 jar 双向核对只有 IE 三家：
	//     康铜粉 dust_constantan / 琥珀金粉 dust_electrum / 钢粉 dust_steel
	//   删（原版两条工艺入口）：
	//     immersiveengineering:smelting/ingot_X_from_dust              熔炉 200t
	//     immersiveengineering:smelting/ingot_X_from_dust_from_blasting 高炉 100t
	//     ⚠ 11 条 *_from_blasting 全放在 smelting/ 目录下，所以 id 前缀与熔炉版相同
	//
	//   留① EIO 合金炉：它的「熔炉模式」条目是 RecipeManagerMixin#collectRecipe
	//      在数据包加载阶段就把每条 minecraft:smelting 复制成独立的
	//      AlloySmeltingRecipe（id = enderio:<ns>_<path>，is_smelting=true，
	//      能耗取 config energy.alloySmelter.vanillaItemEnergy）。
	//      javap 确认：复制体有自己独立的 RecipeHolder id，且在 KubeJS 的
	//      RecipesKubeEvent 之前生成 → 删 IE 的 smelting id 碰不到它，机器照旧能烧。
	//      （上一轮"删源=机器那条一起消失"是误判，已纠正）
	//   留② IE 电弧炉：自带 arc_furnace/dust_constantan|electrum|steel
	//      （51200FE / 100t，c:dusts/X → c:ingots/X），与熔炉配方无关，不动
	//
	//   结果：粉只能在机器里化锭（T1 EIO 合金炉 / T2 IE 电弧炉），
	//        原版熔炉和高炉两条白嫖路全部堵死。
	// --------------------------------------------------------
	if (Platform.mods['immersiveengineering'] != null) {
		var alloyDustIngots = ['constantan', 'electrum', 'steel']
		alloyDustIngots.forEach(function (m) {
			event.remove({ id: 'immersiveengineering:smelting/ingot_' + m + '_from_dust' })
			event.remove({ id: 'immersiveengineering:smelting/ingot_' + m + '_from_dust_from_blasting' })
		})
	}

	// --------------------------------------------------------
	// 2) IE 工程方块：中心件统一 = 基础机身外壳（用户定稿 2026-11-23 22:40）
	//    轻/重/红石三块的中心位全部换成 kubejs:plate_roller_casing
	//    （外壳 = IE 钢板×4 无序合成→×4，即 1 张钢板 = 1 外壳）
	//    原中心件：轻=铜锭 / 重=琥珀金锭 / 红石=铜锭；
	//    上一版曾用 T1/T2 电路做闸门，现按用户科技树调整取消电路闸
	//    ⚠ 绝不用石板钢（板岩钢要氧气、氧气要电解机 → 死锁），一律 IE 钢
	//    2026-11-24 20:12：基础/轻/重/红石 四块 + 发电机方块，所有「铁金属板 / 钢板」位
	//      全部改成 kubejs:hs_iron_alloy_plate（高强度铁合金板）
	//      基础工程块原吃 c:ingots/iron（铁锭）→ 也一并换成板（图案/防腐木不变）
	//      共振工程块仍是 c:sheetmetals/lead（铅金属板），用户未提，未动
	//    发电机块：保持 T2 电路闸门（用户本次未要求改动）
	//    红石工程块原配方 type = immersiveengineering:turn_and_copy（8 向翻转复制），
	//    这里保留原 type 与全部字段，只改中心 key，避免掉行为
	// --------------------------------------------------------
	event.remove({ id: 'immersiveengineering:crafting/basic_engineering' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			i: { item: 'kubejs:hs_iron_alloy_plate' },
			w: { tag: 'immersiveengineering:treated_wood' }
		},
		pattern: ['iwi', 'w w', 'iwi'],
		result: { count: 4, id: 'immersiveengineering:basic_engineering' }
	})
	event.remove({ id: 'immersiveengineering:crafting/light_engineering' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			c: { item: 'kubejs:plate_roller_casing' },
			g: { item: 'immersiveengineering:component_iron' },
			i: { item: 'kubejs:hs_iron_alloy_plate' }
		},
		pattern: ['igi', 'gcg', 'igi'],
		result: { count: 4, id: 'immersiveengineering:light_engineering' }
	})
	event.remove({ id: 'immersiveengineering:crafting/heavy_engineering' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			c: { item: 'kubejs:plate_roller_casing' },
			g: { item: 'immersiveengineering:component_steel' },
			s: { item: 'kubejs:hs_iron_alloy_plate' }
		},
		pattern: ['sgs', 'gcg', 'sgs'],
		result: { count: 4, id: 'immersiveengineering:heavy_engineering' }
	})
	event.remove({ id: 'immersiveengineering:crafting/rs_engineering' })
	event.custom({
		type: 'immersiveengineering:turn_and_copy',
		category: 'misc',
		eight_turn: true,
		key: {
			c: { item: 'kubejs:plate_roller_casing' },
			i: { item: 'kubejs:hs_iron_alloy_plate' },
			r: { tag: 'c:dusts/redstone' }
		},
		pattern: ['iri', 'rcr', 'iri'],
		result: { count: 4, id: 'immersiveengineering:rs_engineering' }
	})
	// --------------------------------------------------------
	// 发电机单元（2026-11-24 用户定稿：柴油线吃电路）
	//   用户原话："柴油线能不能用上真空管…能用上集成电路更好，其中一个部件用上，
	//            也就意味着造这整套机器都需要电路"
	//   ① 部件选 generator 的依据（结构 nbt 调色板逐个核对过）：
	//      柴油机 = radiator + generator + heavy_engineering + rs_engineering + fluid_pipe + scaffold
	//      其中 light/rs/heavy_engineering 被粉碎机/锯木机/金属压机等共用，改了就全锁死；
	//      **只有 generator 仅出现在 diesel_generator.nbt**（其余 14 个结构都没有）
	//      → 改它 = 只卡柴油机，既满足"整台机器都要电路"，又不碰工程师工作台/工程块
	//   ② 电路：2026-11-25 用户改口 基础电路（ltxi:t1_circuit）→ **基础逻辑电路**
	//      （immersiveengineering:component_electronic_adv，真空管×3+树脂基板+铜线×2 装配台）
	//      原 T1 电路（含真空管×2）的说明留档：T2 = 月球钛，第一章末做柴油机直接死锁；
	//      T1 电路配方本身 = 钢螺栓×2 + 电阻×2 + 铜线 + **真空管×2** + 电路基板 + 铁板
	//      → 真空管与集成电路同时进柴油线，正好压在第一章终点「原始电路 → 集成电路」
	//   ③ 产出 4 → 1：原版给 4 个是给多方块搭建用，本包只有柴油机吃它；
	//      改 1 才能保证「一台柴油机 = 一张集成电路」，不能 1 张电路摊 4 台
	// --------------------------------------------------------
	event.remove({ id: 'immersiveengineering:crafting/generator' })
	event.remove({ output: 'immersiveengineering:generator' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			c: { item: 'immersiveengineering:coil_mv' },
			g: { item: 'immersiveengineering:component_electronic_adv' },
			i: { item: 'kubejs:hs_iron_alloy_plate' }
		},
		pattern: ['ici', 'cgc', 'ici'],
		result: { count: 1, id: 'immersiveengineering:generator' }
	})
	console.info('[IE桥接] 发电机方块：中压线圈×4 + 高强度铁合金板×4 + 基础逻辑电路×1（2026-11-25 用户改口）')

	// --------------------------------------------------------
	// 2.5) EIO SAG 研磨机闸门（2026-11-24 用户改口：两个钢锭 → 铁板）
	//      原配方 I=铁锭×2 → 曾改钢锭×2 → 现改「铁板」标签×2（c:plates/iron）
	//      骨架原样：GFG/IVI/OPO（齿轮/燧石/黑曜石/活塞/虚空底盘不变）
	//      ⚠ 本段按文件名顺序晚于 recipes.js 加载，会覆盖那边同 id 的 sag_mill 配方
	// --------------------------------------------------------
	if (hasEIO) {
		event.remove({ id: 'enderio:sag_mill' })
		event.custom({
			type: 'minecraft:crafting_shaped',
			category: 'misc',
			key: {
				F: { item: 'minecraft:flint' },
				G: { tag: 'c:gears/iron' },
				I: { tag: 'c:plates/iron' },
				O: { tag: 'c:obsidians' },
				P: { item: 'minecraft:piston' },
				V: { item: 'enderio:void_chassis' }
			},
			pattern: ['GFG', 'IVI', 'OPO'],
			result: { count: 1, id: 'enderio:sag_mill' }
		})
	}

	// --------------------------------------------------------
	// 3) EU 熔炉发电机：2026-11-24 用户改口 —— 钢锭 → 铁锭（撤掉 T1 钢闸，5 格全换）
	//    骨架原样：III / IMI / RFR
	// --------------------------------------------------------
	event.remove({ id: 'excessive_utilities:furnace_generator' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		key: {
			F: { item: 'minecraft:furnace' },
			I: { tag: 'c:ingots/iron' },
			M: { item: 'excessive_utilities:machine_block' },
			R: { tag: 'c:dusts/redstone' }
		},
		pattern: ['III', 'IMI', 'RFR'],
		result: { count: 1, id: 'excessive_utilities:furnace_generator' }
	})

	// --------------------------------------------------------
	// 4) EU 爆炸发电机：从「整台删除」改为「只烧工业TNT」  2026-12-03 用户改定
	//    原判断：TNT/火药能靠刷怪塔白嫖，数值砍到 24 万也堵不住 → 整线删
	//    现方案：燃料表只留 unbound:industrial_tnt（MEK 化工链产物，刷怪塔拿不到），
	//            白嫖源从根上没了，机器本体就可以名正言顺地回来
	//    · 三条原版爆炸燃料（火药 / TNT / TNT矿车）照样删死
	//    · 机器合成配方在 recipes.js T2 档重建（主件由 TNT 换成工业TNT）
	//    · 新燃料：工业TNT ×1 → 120 FE/t × 2400t = 28.8 万 FE（recipes.js 燃料段）
	// --------------------------------------------------------
	event.remove({ id: 'excessive_utilities:generator_fuel/explosive/tnt' })
	event.remove({ id: 'excessive_utilities:generator_fuel/explosive/tnt_minecart' })
	event.remove({ id: 'excessive_utilities:generator_fuel/explosive/gunpowder' })

	// --------------------------------------------------------
	// 5) 禁用三台撞车/低价值机器（用户拍板 2026-11-23；b 项 11-24 已撤回）
	//    a) 电路工作台：与本包 T1-T5 芯片链概念撞车（它只产 IE 红石 IC）
	//    b) ~~热电发电机~~ → **2026-11-24 撤回**：用户定"光伏 + 热传导两个都上"，
	//       配方已在 unbound_ie_power_restore.js 重建（基础逻辑电路 + 高强度铁合金板）
	//       机器狗彩蛋蓝图仍删（与发电无关，纯彩蛋）
	//    c) 合金窑：与 EIO 合金炉 + MMCR 电弧合金炉三重撞车
	//       整窑结构 = 纯窑砖（alloybrick），删窑砖配方 = 窑建不成；
	//       窑内合金配方一并清掉，JEI 不留死配方
	//       ⚠ 配方类型 id 实测（javap IERecipeTypes）：注册名 = immersiveengineering:alloy
	//         （"alloy_smelter" 只是方块/多方块名，不是 recipe type，写错等于一条没删）
	//    d) 装配机：与 ltxi 装配机/巨构装配厂撞车。它是"通用方块搭结构+锤击成形"
	//       的多方块（jar 里根本没有配方），KubeJS 删不了成形 → 只能 JEI 隐藏
	// --------------------------------------------------------
	event.remove({ id: 'immersiveengineering:crafting/circuit_table' })
	// ★ 2026-11-24 用户改口：热电发电机恢复（"光伏 + 热传导两个都上"）
	//   原删除动作已作废，改由 unbound_ie_power_restore.js 重注册（基础逻辑电路当控制件）
	//   （英文名 thermoelectric = 用户说的"热传导"）
	event.remove({ id: 'immersiveengineering:blueprint/robot_wolf' })
	event.remove({ id: 'immersiveengineering:crafting/alloybrick' })
	event.remove({ id: 'immersiveengineering:crafting/alloybrick_from_slab' })
	event.remove({ id: 'immersiveengineering:crafting/alloybrick_to_slab' })
	event.remove({ type: 'immersiveengineering:alloy' })   // 窑内 8 条合金（黄铜/青铜/康铜/琥珀金/殷钢/玫瑰金/玛玉灵/绝缘玻璃）

	// --------------------------------------------------------
	// 5c-2) 窑内合金能力迁移 → EIO 合金炉（2026-11-23 用户定稿「按后者补」）
	//   窑删掉后，实装进包的合金只有 3 条（其余 5 条被 neoforge:tag_empty 条件过滤：
	//     brass / bronze / invar / rose_gold / manyullyn 的**产物标签**在本包全空
	//     （全 jar lang+model 双扫确认：这 5 种锭的物品根本没注册；锌锭、锡锭同样不存在，
	//      青铜还需 c:ingots/bronze。钴例外：abyssia:cobalt_ingot 存在，但玛玉灵产物仍空）
	//     → 这 5 条本来就加载不进来，JEI 里也查不到）
	//   迁移这 3 条即可完整保留能力，且门槛换成 T1：合金炉本体 = 1 级电容 + 机身外壳
	//   ⚠ 琥珀金已在 unbound_circuit_components.js 1b 段登记（金+银→×2），此处不重复
	// --------------------------------------------------------
	if (hasEIO) {
		// 康铜：铜锭 + 镍锭 → ×2（窑原样，能耗对齐 EIO 自家合金 3200FE）
		event.custom({
			type: 'enderio:alloy_smelting',
			energy: 3200,
			experience: 0.3,
			inputs: [
				{ count: 1, tag: 'c:ingots/copper' },
				{ count: 1, tag: 'c:ingots/nickel' }
			],
			output: { count: 2, id: 'immersiveengineering:ingot_constantan' }
		})
		// 绝缘玻璃：玻璃块×2 + 铁粉 → ×2（窑原样）
		event.custom({
			type: 'enderio:alloy_smelting',
			energy: 3200,
			experience: 0.3,
			inputs: [
				{ count: 2, tag: 'c:glass_blocks' },
				{ count: 1, tag: 'c:dusts/iron' }
			],
			output: { count: 2, id: 'immersiveengineering:insulating_glass' }
		})
	}

	//    e) 装配机彻底禁用（双保险）：
	//       ① 结构覆盖：多方块模板从 data/immersiveengineering/structure/multiblocks/assembler.nbt
	//          读取（数据包优先于 jar），kubejs/data 里放了一个 1×1×1 基岩结构，
	//          成形校验永远对不上 → 装配机在任何情况下都搭不成
	//       ② JEI 隐藏：tags.js 挂 c:hidden_from_recipe_viewers
	//       ③ 配方转移：装配机专属配方只有 1 条 = 左轮装配（revolver_assembly 类型），
	//          原样转成工作台 shaped（3×3，零件全是普通工作台配方，链路完好）
	//          注：原配方 copyNBT 转工作台后不保留（枪械稀有度丢失，纯装饰属性）
	event.remove({ id: 'immersiveengineering:crafting/revolver' })
	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'misc',
		key: {
			b: { item: 'immersiveengineering:gunpart_barrel' },
			c: { item: 'immersiveengineering:component_steel' },
			d: { item: 'immersiveengineering:gunpart_drum' },
			g: { item: 'immersiveengineering:wooden_grip' },
			h: { item: 'immersiveengineering:gunpart_hammer' }
		},
		pattern: [' hg', ' dc', 'b  '],
		result: { count: 1, id: 'immersiveengineering:revolver' }
	})

	console.info('[IE桥接] 禁用机：电路工作台/热电发电机(含机器狗蓝图)/合金窑(窑砖+窑内合金)/装配机(结构覆盖+JEI隐藏) 已删除；窑内康铜+绝缘玻璃已迁至 EIO 合金炉；左轮装配已转移至工作台')

	console.info('[IE桥接] 工程方块闸门(T1/T2/T3) + 炉渣/焦煤闭环 + EU熔炉机钢闸 + 爆炸发电机只烧工业TNT 已注册')

	// --------------------------------------------------------
	// 园艺玻璃罩（2026-11-28 用户要求）：底排两个空格补真空管
	//   原版配方 geg / gcg / " w "（玻璃×4 + 灯泡 + 铁机械组件 + 工程机制块）
	//   → 底排改为 t w t（真空管×2），其余材料原样
	// --------------------------------------------------------
	event.remove({ id: 'immersiveengineering:crafting/cloche' })
	event.remove({ output: 'immersiveengineering:cloche' })
	event.shaped('immersiveengineering:cloche', ['geg', 'gcg', 'twt'], {
		g: '#c:glass_blocks',
		e: 'immersiveengineering:light_bulb',
		c: 'immersiveengineering:component_iron',
		t: 'immersiveengineering:electron_tube',
		w: 'immersiveengineering:basic_engineering'
	})
	console.info('[IE桥接] 园艺玻璃罩：玻璃×4 + 灯泡 + 铁机械组件 + 工程机制块 + 真空管×2（底排补满）')
})
