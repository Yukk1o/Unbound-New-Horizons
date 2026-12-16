// ============================================================
// unbound_lunar_generator_owner.js — 月球燃料发电机禁令：记录放置者
// 2026-12-12 用户定稿：
//   在 unbound:moon 维度，常规燃料发电机停机，并【只给放置者】发红字提示。
//   方块 tick 本身没有玩家上下文，所以这里在放置时把放置者 UUID 写进方块 NBT，
//   供 COREMOD 的 LunarGeneratorGuard / 各 Mixin 读取。
//
// 记录对象（禁用清单，第三方 + 我们自己的内燃机）：
//   - excessive_utilities: *_generator（全系燃料发电机）
//   - mekanism: gas_generator / heat_generator
//   - unbound: coal_generator / gravity_generator
//   - new_horizoncore: basic_combustion_engine（基础内燃机）
//   - immersiveengineering: fluid_pump（2026-12-16 新增：IE 水泵月球禁抽）
// 绝不记录：太阳能/风能/生物能/裂变聚变/汽轮机，以及
//   MBD2 太阳能阵列/再生燃料电池/蒸汽一套/真空燃烧器（这些根本不拦）。
//
// NBT 键 "NewHorizonOwner" 与 LunarGeneratorGuard.OWNER_NBT 一致。
// EU 另有原生 "OwnerUUID"，LunarGeneratorGuard 也兼容读取。
// ============================================================

var NH_OWNER_KEY = 'NewHorizonOwner'

// 需要记录放置者的方块前缀（namespace: 前缀匹配）
var PREFIXES = [
	'excessive_utilities:',
	'mekanism:',
	'unbound:',
	'new_horizoncore:',
	'immersiveengineering:'   // IE 水泵月球禁抽，需记录放置者用于提示
]

// 白名单方块：这些虽在上述 namespace 下，但不记录（放行，不受禁令影响）
var WHITELIST = {
	// MEK 特殊/太阳能发电
	'mekanism:solar_generator': true,
	'mekanism:advanced_solar_generator': true,
	'mekanism:wind_generator': true,
	'mekanism:bio_generator': true,
	// 裂变/聚变/汽轮机的多方块部件前缀
	'mekanism:fission_reactor_casing': true,
	'mekanism:fusion_reactor_block': true,
	'mekanism:industrial_turbine_casing': true,
	// 我们自己的 MBD2 白名单机器
	'new_horizoncore:solar_array': true,
	'new_horizoncore:regen_fuel_cell': true,
	'new_horizoncore:csp_tower': true,
	'new_horizoncore:csp_tank': true,
	'new_horizoncore:csp_turbine': true,
	'new_horizoncore:vacuum_combustor': true
}

// 只给这些"燃料发电机"记录。用 id 精确判断，避免误伤同 namespace 的其它机器。
function isFuelGenerator(id) {
	// EU：任何 id 以 _generator 结尾且属于 excessive_utilities（彩虹机是 slab，另说）
	if (id.indexOf('excessive_utilities:') === 0 && id.indexOf('generator') >= 0) return true
	// MEK：只禁燃气 + 热能
	if (id === 'mekanism:gas_generator' || id === 'mekanism:heat_generator') return true
	// UNBOUND：燃煤 + 重力
	if (id === 'unbound:coal_generator' || id === 'unbound:gravity_generator') return true
	// 我们自己的基础内燃机
	if (id === 'new_horizoncore:basic_combustion_engine') return true
	// IE 流体泵（月球禁抽，2026-12-16）
	if (id === 'immersiveengineering:fluid_pump') return true
	return false
}

BlockEvents.placed(e => {
	try {
		var id = String(e.block.id)
		if (!isFuelGenerator(id)) return
		var player = e.player
		if (player == null) return

		var be = e.blockEntity == null ? e.block.entity : e.blockEntity
		if (be == null) return

		var uuid = player.getUUID()
		if (uuid == null) return

		// 用原生 PersistentData 写 UUID（KubeJS BlockEntity 支持 getPersistentData 互操作）
		try {
			var data = be.getPersistentData()
			if (data != null) {
				data.putUUID(NH_OWNER_KEY, uuid)
				be.setChanged()
				return
			}
		} catch (nbtErr) { }

		// 兜底：KubeJS 包装的 NBT
		try {
			be.data.putUUID(NH_OWNER_KEY, uuid)
		} catch (kjsErr) { }
	} catch (err) {
		console.info('[月球发电机] 记录放置者失败: ' + err)
	}
})
