// ============================================================
// AE2 ME 控制器配方改造（2026-11-26 用户定稿）
//
// 原版（ae2:recipe/network/blocks/controller）：
//     a b a       a = ae2:smooth_sky_stone_block（陨石块）×4
//     b c b       b = ae2:fluix_crystal（福鲁伊克斯水晶）×4
//     a b a       c = ae2:engineering_processor（工程处理器芯片）
//
// 改后：
//     a b a       a = kubejs:composite_alloy_plate（现代化多层复合合金材料板）
//     b c b       c = ltxi:t1_circuit（电路芯片）
//     a b a       b 水晶原样保留
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ output: 'ae2:controller' })
	event.shaped('ae2:controller', ['aba', 'bcb', 'aba'], {
		a: 'kubejs:composite_alloy_plate',
		b: 'ae2:fluix_crystal',
		c: '#c:circuits/lv'
	})
	console.info('[AE2] ME 控制器：4 复合材料板 + 4 福鲁伊克斯水晶 + 1 电路芯片')
})

// ============================================================
// AE2 ME 驱动器配方改造（2026-12-04 用户定稿）
//   原版为 工程处理器 + 铁 + 玻璃 之类，这里换成整机拼装：
//     c a c     a = kubejs:modern_machine_casing（现代化机器外壳）
//     w   w     c = ltxi:t1_circuit（电路芯片）×2
//               w = ae2:fluix_glass_cable（福鲁伊克斯色 ME 玻璃线缆）×2
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ output: 'ae2:drive' })
	event.shaped('ae2:drive', ['cac', 'w w'], {
		a: 'kubejs:modern_machine_casing',
		c: '#c:circuits/lv',
		w: 'ae2:fluix_glass_cable'
	})
	console.info('[AE2] ME 驱动器：1 机器外壳 + 2 电路芯片 + 2 福鲁伊克斯色玻璃线缆')
})

// ============================================================
// AE2 分子装配室配方改造（2026-12-04 用户定稿）
//   原版：a=铁锭×4 / b=石英玻璃×2 / c=湮灭核心 / d=工作台 / e=成型核心
//     a b a
//     c d e
//     a b a
//   改后：a=基础机械臂×4 / b 石英玻璃保留 / c、e=电路芯片×2 / d=基础传送带
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ output: 'ae2:molecular_assembler' })
	event.shaped('ae2:molecular_assembler', ['aba', 'cde', 'aba'], {
		a: 'kubejs:basic_mechanical_arm',
		b: 'ae2:quartz_glass',
		c: '#c:circuits/lv',
		d: 'kubejs:basic_conveyor_belt',
		e: '#c:circuits/lv'
	})
	console.info('[AE2] 分子装配室：4 机械臂 + 2 石英玻璃 + 2 电路芯片 + 1 传送带')
})

// ============================================================
// AE2 合成单元配方改造（2026-12-05 用户定稿）
//
// 原版（ae2:recipe/network/crafting/cpu_crafting_unit）：
//     a b a       a = c:ingots/iron（铁锭）×4
//     c d c       b = ae2:calculation_processor（运算处理器）×2
//     a b a       c = ae2:fluix_glass_cable（福鲁伊克斯色 ME 玻璃线缆）×2
//                 d = ae2:logic_processor（逻辑处理器）×1
//
// 改后：
//     a b e       a = kubejs:signal_emitter（发射器）×2
//     c d c       b = ltxi:t1_circuit（电路芯片）×2
//     e b a       c = 玻璃线缆原样保留 ×2
//                 d = kubejs:modern_machine_casing（现代化机器外壳）×1
//                 e = kubejs:signal_sensor（传感器）×2
//
//   4 个铁锭按对角线拆成 2 发射器 + 2 传感器，左右对称、不影响摆放手感。
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ output: 'ae2:crafting_unit' })
	event.shaped('ae2:crafting_unit', ['abe', 'cdc', 'eba'], {
		a: 'kubejs:signal_emitter',
		b: '#c:circuits/lv',
		c: 'ae2:fluix_glass_cable',
		d: 'kubejs:modern_machine_casing',
		e: 'kubejs:signal_sensor'
	})
	console.info('[AE2] 合成单元：2 发射器 + 2 传感器 + 2 电路芯片 + 2 玻璃线缆 + 1 机器外壳')
})

// ============================================================
// AE2 全线「处理器 → LTX 电路芯片」改造（2026-12-05 用户定稿）
//
// 统一口径：AE2 的三种处理器（逻辑 / 运算 / 工程）全部视为「AE 电路」，
// 一律换成 ltxi:t1_circuit（电路芯片）。删除一律按配方 id 精确删，
// 不用 {output:...}——ae2omnicells 等附属也产出同名物品，按 output 删会误伤。
// ============================================================

// --- 1K ME 存储元件 -------------------------------------------------
// 元件本体 item_storage_cell_1k 的配方是 石英玻璃/红石/1k组件/铁/铜，本来就没有处理器；
// 逻辑处理器卡在它的核心件「1k 存储组件」上：
//     a b a     a = c:dusts/redstone（红石粉）
//     b c b     b = ae2:all_certus_quartz（赛特斯石英）
//     a b a     c = ae2:logic_processor（逻辑处理器）
// 改后 c = 电路芯片，元件本体配方不动（改组件等于改了整条 1K 元件链）。
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:network/cells/item_storage_components_cell_1k_part' })
	event.shaped('ae2:cell_component_1k', ['aba', 'bcb', 'aba'], {
		a: '#c:dusts/redstone',
		b: '#ae2:all_certus_quartz',
		c: '#c:circuits/lv'
	})
	console.info('[AE2] 1k 存储组件：4 红石粉 + 4 赛特斯石英 + 1 电路芯片')
})

// --- 并行处理单元（crafting_accelerator）------------------------------
// 原：合成单元 + 工程处理器 → 改：合成单元 + 电路芯片
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:network/crafting/cpu_crafting_accelerator' })
	event.shapeless('ae2:crafting_accelerator', ['ae2:crafting_unit', '#c:circuits/lv'])
	console.info('[AE2] 并行处理单元：1 合成单元 + 1 电路芯片')
})

// --- 成型核心 / 破坏核心 ---------------------------------------------
// 原：石英 + 福鲁伊克斯粉 + 逻辑处理器（一次出 2 个）→ 逻辑处理器换电路芯片
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:materials/formationcore' })
	event.shaped('2x ae2:formation_core', ['abc'], {
		a: '#ae2:all_certus_quartz',
		b: '#c:dusts/fluix',
		c: '#c:circuits/lv'
	})
	event.remove({ id: 'ae2:materials/annihilationcore' })
	event.shaped('2x ae2:annihilation_core', ['abc'], {
		a: '#ae2:all_nether_quartz',
		b: '#c:dusts/fluix',
		c: '#c:circuits/lv'
	})
	console.info('[AE2] 成型核心 / 破坏核心：石英 + 福鲁伊克斯粉 + 1 电路芯片')
})

// --- ME 全部终端（无序配方，原处理器逐个换电路芯片）--------------------
//   ME 终端            ：成型核心 + 发光板 + 逻辑处理器 + 破坏核心
//   ME 合成终端        ：ME 终端 + 工作台 + 运算处理器
//   ME 样板编码终端    ：工程处理器 + 合成终端
//   ME 样板管理终端    ：发光板 + 工程处理器 + 样板供应器
//   无线合成终端(升级) ：无线终端 + 工作台 + 运算处理器
// 无线终端本体配方里没有处理器（处理器在 ME 终端里），原样保留。
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:network/parts/terminals' })
	event.shapeless('ae2:terminal', [
		'ae2:formation_core',
		'#ae2:illuminated_panel',
		'#c:circuits/lv',
		'ae2:annihilation_core'
	])

	event.remove({ id: 'ae2:network/parts/terminals_crafting' })
	event.shapeless('ae2:crafting_terminal', [
		'ae2:terminal',
		'minecraft:crafting_table',
		'#c:circuits/lv'
	])

	event.remove({ id: 'ae2:network/parts/terminals_pattern_encoding' })
	event.shapeless('ae2:pattern_encoding_terminal', [
		'#c:circuits/lv',
		'ae2:crafting_terminal'
	])

	event.remove({ id: 'ae2:network/parts/terminals_pattern_access' })
	event.shapeless('ae2:pattern_access_terminal', [
		'#ae2:illuminated_panel',
		'#c:circuits/lv',
		'#ae2:pattern_provider'
	])

	event.remove({ id: 'ae2:network/upgrade_wireless_crafting_terminal' })
	event.shapeless('ae2:wireless_crafting_terminal', [
		'ae2:wireless_terminal',
		'minecraft:crafting_table',
		'#c:circuits/lv'
	])
	console.info('[AE2] ME 终端全线：处理器全部换为电路芯片')
})

// --- ME 样板供应器 ---------------------------------------------------
// 原：a=铁锭×4（四角）/ b=工作台×2 / c=破坏核心 / d=成型核心，正中间是空的
//     a b a
//     c   d
//     a b a
// 改后：
//     a b e     a = kubejs:basic_mechanical_arm（基础机械臂）×2
//     c f d     e = kubejs:basic_conveyor_belt（基础传送带）×2
//     e b a     b = kubejs:capacitor（电容器）×2
//               f = kubejs:modern_machine_casing（现代化机器外壳）×1
//               c、d = 破坏核心 / 成型核心，原样保留
// 4 个铁锭按对角线拆成 2 机械臂 + 2 传送带，2 个工作台换 2 个电容器，中间填机器外壳。
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:network/blocks/pattern_providers_interface' })
	event.shaped('ae2:pattern_provider', ['abe', 'cfd', 'eba'], {
		a: 'kubejs:basic_mechanical_arm',
		b: 'kubejs:capacitor',
		e: 'kubejs:basic_conveyor_belt',
		c: 'ae2:annihilation_core',
		d: 'ae2:formation_core',
		f: 'kubejs:modern_machine_casing'
	})
	console.info('[AE2] ME 样板供应器：2 机械臂 + 2 传送带 + 2 电容器 + 1 机器外壳 + 2 核心')
})

// --- 空白样板（一次出 2 个）------------------------------------------
// 原：a=石英玻璃 / b=萤石粉 / c=赛特斯石英 / d=铁锭 / e=铜锭
//     a b a
//     b c b
//     d e d
// 改后：d = kubejs:composite_alloy_plate（现代化多层复合合金材料板）
//       e = kubejs:transistor（晶体管）
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:network/crafting/patterns_blank' })
	event.shaped('2x ae2:blank_pattern', ['aba', 'bcb', 'ded'], {
		a: 'ae2:quartz_glass',
		b: '#c:dusts/glowstone',
		c: '#ae2:all_certus_quartz',
		d: 'kubejs:composite_alloy_plate',
		e: 'kubejs:transistor'
	})
	console.info('[AE2] 空白样板：复合材料板 + 晶体管替换铁锭/铜锭')
})

// ============================================================
// 模块化致密能量单元 · 运算处理器 → 高级现代化机器外壳（2026-12-13 用户定稿）
//   来自 ae2modularcells 的 dense_energy_cell_module，取「基础单元升级」那条：
//     原：AAA / ABA / AAA   A=ae2modularcells:basic_energy_cell_module×8
//                           B=ae2:calculation_processor（运算处理器）×1
//     改：B = kubejs:elite_machine_casing（高级现代化机器外壳）×1
//   按 id 精确删原配方，不碰另一条 shapeless（空白单元+致密元件）来源。
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2modularcells:dense_energy_cell_module_from_basic' })
	event.shaped('ae2modularcells:dense_energy_cell_module', ['AAA', 'ABA', 'AAA'], {
		A: 'ae2modularcells:basic_energy_cell_module',
		B: 'kubejs:elite_machine_casing'
	})
	console.info('[AE2] 模块化致密能量单元：中心运算处理器 → 高级现代化机器外壳')
})

// ============================================================
// AE2 能源元件（ae2:energy_cell）配方改造（2026-12-13 用户定稿）
//   原：aba / bcb / aba
//       a = ae2:all_certus_quartz（赛特斯石英）×4  → 现代复合材料板 kubejs:composite_alloy_plate
//       b = c:dusts/fluix（福鲁伊克斯粉）×4        → 保留
//       c = ae2:quartz_glass（石英玻璃）×1          → 电路芯片标签 #c:circuits/lv
//   按 id 精确删原配方。
// ============================================================
ServerEvents.recipes(event => {
	event.remove({ id: 'ae2:network/blocks/energy_energy_cell' })
	event.shaped('ae2:energy_cell', ['aba', 'bcb', 'aba'], {
		a: 'kubejs:composite_alloy_plate',
		b: '#c:dusts/fluix',
		c: '#c:circuits/lv'
	})
	console.info('[AE2] 能源元件：4 赛特斯石英→现代复合材料板，石英玻璃→电路芯片（标签）')
})
