// ============================================================
// 装配机配方双注册桥（2026-12-06 用户定稿）
//
//   背景：新增「高级装配机」unbound:advanced_assembler，MBD2 独立配方类型
//   unbound:advanced_assembling。它把基础装配机 unbound:assembling 的全部配方
//   复制一份。
//
//   2026-12-06 18:10 用户改定电网功率：基础装配机 210 FE/t、高级装配机 320 FE/t；
//   高精度配方（航天/钛/铌/复材/高强度合金/T2+电路/线圈/光学件）再加 10%。
//
//   为什么用桥函数：KubeJS 在同一次 reload 里，forEachRecipe / remove 都
//   看不见其它脚本 event.custom 刚注册的配方（项目早有此坑）。所以不能
//   「遍历基础机配方再复制」，只能在每条配方注册点就地同时注册两份。
//
//   用法（server 脚本里）：
//     global.UB_ASSEMBLY(event, <基础机配方JSON>, 'unbound:assembling/xxx')
//   它会：
//     ① 原样注册基础机配方（基础 210 FE/t，高精度 ×1.1，id 不变）；
//     ② 深拷贝一份，type 改 unbound:advanced_assembling，forge_energy 设为
//        320 FE/t（高精度 ×1.1），duration ×0.9（2026-12-06 15:14 用户定稿
//        「高级装配机所有配方时间缩短 10%」），id 前缀改 unbound:advanced_assembling/；
//     ③ 例外——只注册高级机、基础机不注册（ADV_ONLY）：
//        · ltxi:impulse_tech_part（16B 氢）基础机流体槽已砍到 16000mB，装不下；
//        · 2026-12-06 15:14 用户定稿，8 条高阶部件从基础机移除、高级机保留：
//            巨构装配厂控制器 / 机械臂（装配核心件）/ 装配机械 /
//            钛线圈 / 铌线圈 / 托林线圈 / 深渊钽线圈 / 光学模块(LTX)
//
//   定义在 startup 阶段：global 对象跨 startup/server 脚本共享，且先于
//   所有 server_scripts 执行。函数名带 UB_ 专属前缀防 Rhino 撞名。
// ============================================================

// 仅高级机名单：命中这些 baseId 时，基础机版本不注册，只注册高级机版本。
// baseId 由调用方按 'unbound:assembling/' + outId（非字母数字下划线→_）生成。
var UB_ADV_ONLY = [
	'unbound:assembling/kubejs_mechanical_arm',              // 机械臂（装配机械核心件）
	'unbound:assembling/kubejs_assembly_machinery',          // 装配机械
	'unbound:assembling/mmcr_assembly_foundry_controller',   // 巨构·装配厂控制器
	'unbound:assembling/kubejs_coil_mk2',                    // 钛制线圈
	'unbound:assembling/kubejs_coil_mk3',                    // 铌制线圈
	'unbound:assembling/kubejs_coil_mk4',                    // 托林线圈
	'unbound:assembling/kubejs_coil_mk5',                    // 深渊钽线圈
	'unbound:assembling/ltxi_optical_tech_part'              // 光学技术元件（LTX 光学模块）
]

// 高精度判定：只认材料/产物的“精度标记”，不按配料个数算。
// 低精度 = 小部件/基础电路；高精度 = 航天件、钛/铌/复材/HS合金、T2+电路、线圈、光学件。
var UB_HIGH_PRECISION_MARKERS = [
	'kubejs:composite_alloy_', 'kubejs:hs_iron_alloy_', 'ltxi:titanium_', 'ltxi:niobium_',
	'ltxi:t2_circuit', 'ltxi:t3_circuit', 'ltxi:t4_circuit', 'ltxi:t5_circuit',
	'kubejs:coil_mk', 'new_horizoncore:htr_coil_mk', 'kubejs:uhv_coil', 'ltxi:optical_tech_part', 'unbound:fusion_coil',
	'unbound:module_', 'unbound:lunar_', 'unbound:spacecraft_', 'unbound:deep_space_'
]

global.UB_ASSEMBLY_IS_HIGH_PRECISION = function (recipe) {
	var text = JSON.stringify(recipe)
	for (var i = 0; i < UB_HIGH_PRECISION_MARKERS.length; i++) {
		if (text.indexOf(UB_HIGH_PRECISION_MARKERS[i]) >= 0) return true
	}
	return false
}

var UB_ASSEMBLY_SET_ENERGY = function (recipe, baseFe) {
	var fe = Math.round(global.UB_ASSEMBLY_IS_HIGH_PRECISION(recipe) ? baseFe * 1.1 : baseFe)
	if (recipe.inputs && recipe.inputs.forge_energy) {
		for (var i = 0; i < recipe.inputs.forge_energy.length; i++) {
			var e = recipe.inputs.forge_energy[i]
			if (e && typeof e.content === 'object' && e.content != null) {
				e.content = fe
			} else {
				e.content = fe
			}
		}
	}
	return fe
}

global.UB_ASSEMBLY = function (event, recipe, baseId) {
	if (recipe == null || recipe.type !== 'unbound:assembling') {
		console.error('[装配桥] 非法配方（type 必须是 unbound:assembling）: ' + baseId)
		return
	}

	// 16B 氢 + 8 条高阶部件：只留高级机
	var isImpulse = String(baseId).indexOf('impulse_tech_part') >= 0
	var skipBasic = isImpulse || UB_ADV_ONLY.indexOf(baseId) >= 0

	// ① 基础机版本：210 FE/t；高精度 ×1.1
	var baseFe = UB_ASSEMBLY_SET_ENERGY(recipe, 210)
	if (!skipBasic) {
		event.custom(recipe).id(baseId)
	}

	// ② 高级机版本：深拷贝 + 改类型 + 320 FE/t（高精度 ×1.1）+ 时长 ×0.9 + 改 id
	var adv = JSON.parse(JSON.stringify(recipe))
	adv.type = 'unbound:advanced_assembling'
	// 时长缩短 10%（向下取整但至少 1 tick）
	if (typeof adv.duration === 'number') {
		adv.duration = Math.max(1, Math.round(adv.duration * 0.9))
	}
	var advFe = UB_ASSEMBLY_SET_ENERGY(adv, 320)
	var advId = String(baseId).replace('unbound:assembling/', 'unbound:advanced_assembling/')
	event.custom(adv).id(advId)
}

console.info('[装配桥] global.UB_ASSEMBLY 已注册：基础机 210FE/t + 高级机 320FE/t、高精度×1.1、时长×0.9；' +
	'仅高级机 = 16B氢 + ' + UB_ADV_ONLY.length + ' 条高阶部件')
