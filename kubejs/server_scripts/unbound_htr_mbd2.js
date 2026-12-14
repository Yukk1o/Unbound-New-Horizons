// ============================================================
// 高温加工反应炉（MBD2 版）· 配方迁移（server，/reload 生效）  2026-12-11
//
//   新配方类型 new_horizoncore:htr（Java: HtrMachine）。
//   【原值保留】—— 功率（forge_energy perTick）与工时（duration）与
//   MMCR 版完全一致，用户定稿「保留原来的工作功率」。
//
//   档位（Java HtrEvents 从配方 data.htr_tier 读取，2026-12-11 复审修正）：
//   tholin=3 / tantalum=4 / abyss=5，
//   其余（钢/晶圆/电容器/尼龙/玻纤布/双合金/钛熔炼）= 档位 1。
//   注意：不能用 recipe.id 查表——MBD2 的 MBDRecipe.id 只来自 JSON "id" 字段
//   （KubeJS .id() 只是 vanilla 文件路径，不写入），故档位必须内嵌在 data 标签里。
//   旧 htr_titanium / htr_niobium 两条 datapack 配方此前已 disabled，
//   故不迁移（MK2 目前无专属配方，与现状一致）。
//
//   来源对照：
//     steel      ← unbound_htr_framework.js   铁锭+液氧 → IE 钢
//     wafer      ← unbound_semiconductor.js   多晶硅粉 → 晶圆
//     capacitor  ← unbound_semiconductor.js   MLCC 叠层 → 电容器（烧结）
//     nylon      ← unbound_nylon.js           尼龙6 → 尼龙纤维
//     fiberglass ← unbound_circuit_components.js 石英粉 → 玻璃纤维布
//     ti_melting ← unbound_titanium_refining.js  海绵钛 → 钛锭
//     hs_heat / hs_thermal ← datapack htr_hs_*.json
//     tholin / tantalum / abyss ← datapack htr_*.json
// ============================================================

ServerEvents.recipes(event => {
	const HTR = 'new_horizoncore:htr'
	const FE = fe => ({ forge_energy: [{ content: fe, perTick: true }] })
	const IN = (item, count) => ({ content: { item: item, count: count || 1 } })
	const TAGIN = (tag, count) => ({ content: { tag: tag, count: count || 1 } })
	const OUT = (item, count) => ({ content: { item: item, count: count || 1 } })

	function htr(id, duration, inputs, outputs, fe, tier) {
		event.custom({
			type: HTR,
			priority: 0,
			duration: duration,
			data: { htr_tier: tier || 1 },
			inputs: Object.assign({ item: inputs }, FE(fe)),
			outputs: { item: outputs }
		}).id('new_horizoncore:htr/' + id)
	}

	// ---------- 档位 1：普通烧制（超档加成自动生效） ----------

	// 铁 + 液态氧 → IE 钢（100t / 256 FE/t，带流体输入）
	event.custom({
		type: HTR,
		priority: 0,
		duration: 100,
		data: { htr_tier: 1 },
		inputs: {
			item: [IN('minecraft:iron_ingot', 1)],
			fluid: [{ content: { fluid: 'mekanism:oxygen', amount: 10 } }]
		},
		outputs: { item: [OUT('immersiveengineering:ingot_steel', 1)] }
	}).id('new_horizoncore:htr/steel')

	htr('silicon_wafer', 1200, [IN('kubejs:polysilicon_dust', 4)],
		[OUT('kubejs:silicon_wafer', 1)], 256)                    // 直拉单晶切片
	htr('capacitor', 400, [IN('kubejs:mlcc_stack', 1)],
		[OUT('kubejs:capacitor', 1)], 256)                        // MLCC 烧结致密化
	htr('nylon_fiber', 200, [IN('kubejs:nylon_6', 2)],
		[OUT('kubejs:nylon_fiber', 4)], 256)                      // 尼龙高温拉丝
	htr('fiberglass_cloth', 200, [TAGIN('c:dusts/quartz', 2)],
		[OUT('kubejs:fiberglass_cloth', 1)], 256)                 // 玻璃纤维布
	htr('titanium_melting', 600, [IN('kubejs:sponge_titanium', 2)],
		[OUT('ltxi:titanium_ingot', 1)], 1024)                    // 海绵钛 → 钛锭
	htr('hs_heat_alloy', 1200, [
			IN('immersiveengineering:ingot_silver', 4), IN('minecraft:copper_ingot', 2),
			IN('immersiveengineering:ingot_nickel', 2), IN('ltxi:titanium_ingot', 2)],
		[OUT('kubejs:hs_heat_alloy_ingot', 4)], 120)              // 高强度导热合金
	htr('hs_thermal_alloy', 1200, [
			IN('minecraft:copper_ingot', 4), IN('immersiveengineering:ingot_silver', 2),
			IN('immersiveengineering:ingot_aluminum', 2), IN('immersiveengineering:ingot_nickel', 2)],
		[OUT('kubejs:hs_thermal_alloy_ingot', 4)], 120)           // 高强度隔热合金

	// ---------- 档位 3/4/5：超频合成（需 ≥2 能量接口） ----------

	htr('tholin', 2400, [
			IN('unbound:tholin_amber', 4), IN('ltxi:titanium_ingot', 4)],
		[OUT('kubejs:hot_tholin_alloy', 4)], 240, 3)              // MK3 烫托林合金
	htr('tantalum', 2400, [IN('spaceploitation:raw_tantalum', 1)],
		[OUT('kubejs:hot_tantalum_ingot', 2)], 280, 4)            // MK4 烫钽锭
	htr('abyss', 2400, [
			IN('unbound:void_shard', 4), IN('unbound:tetrataenite_ingot', 2),
			IN('unbound:osmiridium_ingot', 2)],
		[OUT('kubejs:hot_abyss_ingot', 1)], 320, 5)               // MK5 烫深渊之锭

	console.info('[HTR-MBD2] 11 条配方已注册（功率/工时原值保留；钛矿/铌两条旧配方原本已停用，未迁移）')

	// ---------- 主控合成（沿用旧版工作台配方，产出改新主控） ----------
	//   复合板   钢螺栓   复合板
	//   传送带   电路芯片 传送带
	//   复合板   钢螺栓   复合板
	//   （旧 mmcr:htr_controller 配方在删除阶段一并移除）
	event.shaped('new_horizoncore:htr', ['PBP', 'DCT', 'PBP'], {
		P: 'kubejs:composite_alloy_plate',
		B: 'kubejs:steel_bolt',
		D: 'kubejs:basic_conveyor_belt',
		C: '#c:circuits/lv',
		T: 'kubejs:basic_conveyor_belt'
	}).id('new_horizoncore:htr/controller')
	console.info('[HTR-MBD2] 主控合成：复合材料板×4 + 电路芯片 + 传送带×2 + 钢螺栓×2')
})
