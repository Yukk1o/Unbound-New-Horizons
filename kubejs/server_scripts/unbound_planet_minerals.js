// ============================================================
// SpacePloitation（ModJam 模组）：行星矿物等级分配
//   · 新增行星类型「冥王星」→ 绑定 Unbound 的 unbound:pluto 维度
//     （行星类型定义：kubejs/data/spaceploitation/spaceploitation/planet_type/pluto.json）
//   · JAM 模组本体矿物（钽）专属冥王星
//   · 其余整合包矿物按阶级分配到各星球：
//       地球 = 低阶（粗方铅矿）
//       火星 = 中阶（粗钛铁矿 + 硫磺）
//       金星 = 高阶（粗钛 + 粗铌）
//       黑洞 = 终局（四钛镍铁/锇铱/虚空碎屑/虚空碎片）
//   · 配方格式照搬模组自带数据（扁平 inputs:[{item, amount}] / outputs:[{chance, item:{id,count}}]）
// ============================================================

ServerEvents.recipes(event => {
	// 通用：行星任务配方（照搬模组原生 JSON 结构）
	const mission = (planet, inputId, inputAmt, duration, fe, outputs) => {
		event.custom({
			type: 'spaceploitation:planet_simulator',
			planet_type: planet,
			duration: duration,
			energy_per_tick: fe,
			inputs: [{ item: inputId, amount: inputAmt }],
			outputs: outputs.map(o => ({
				chance: o[2],
				item: { id: o[0], count: o[1] }
			}))
		})
	}

	// ========================================================
	// 冥王星（unbound:pluto）—— JAM 模组钽矿专属产地
	//   地表 = 冥王星基岩 pluto_bedrock / 氮冰 nitrogen_ice
	// ========================================================
	mission('spaceploitation:pluto', 'unbound:pluto_bedrock', 64, 800, 120, [
		['spaceploitation:raw_tantalum', 1, 0.030],
		['spaceploitation:tantalum_nugget', 1, 0.060],
		['spaceploitation:tantalum_ingot', 1, 0.010]
	])
	mission('spaceploitation:pluto', 'unbound:nitrogen_ice', 64, 600, 100, [
		['spaceploitation:raw_tantalum', 1, 0.020],
		['spaceploitation:tantalum_nugget', 1, 0.040]
	])

	// ========================================================
	// 地球（主世界）—— 低阶矿物：粗方铅矿
	// ========================================================
	mission('spaceploitation:earth', 'minecraft:stone', 64, 800, 120, [
		['unbound:raw_galena', 1, 0.015],
		['unbound:lead_dust', 1, 0.010]
	])

	// ========================================================
	// 火星（下界）—— 中阶矿物：粗钛铁矿 + 硫磺
	// ========================================================
	mission('spaceploitation:mars', 'minecraft:basalt', 64, 800, 140, [
		['unbound:raw_ilmenite', 1, 0.014],
		['unbound:sulfur', 2, 0.020]
	])

	// ========================================================
	// 金星（末地）—— 高阶矿物：粗钛 + 粗铌
	// ========================================================
	mission('spaceploitation:venus', 'minecraft:end_stone', 64, 900, 180, [
		['ltxi:raw_titanium', 1, 0.012],
		['ltxi:raw_niobium', 1, 0.009],
		['minecraft:obsidian', 2, 0.030]
	])

	// ========================================================
	// 黑洞（深暗之域）—— 终局矿物：四钛镍铁 / 锇铱 / 虚空系
	// ========================================================
	mission('spaceploitation:blackhole', 'minecraft:deepslate', 64, 1200, 260, [
		['unbound:tetrataenite_ingot', 1, 0.006],
		['unbound:osmiridium_ingot', 1, 0.005],
		['unbound:void_pebble', 2, 0.020],
		['unbound:void_shard', 1, 0.010]
	])

	console.info('[行星矿物分配] 冥王星(钽) + 地球(铅) + 火星(钛铁矿/硫) + 金星(钛/铌) + 黑洞(四钛镍铁/锇铱/虚空) 注册完成')
})
