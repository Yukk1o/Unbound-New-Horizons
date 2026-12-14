// ============================================================
// 航天级复合合金材料锭（2026-11-28 定案 / 2026-12-03 改工艺）
//
//   kubejs:aerospace_composite_ingot 航天级复合合金材料锭
//   唯一来源：聚爆压缩机（原：高温加工反应炉 HTR，2026-12-03 用户改定删除）
//     工业TNT ×3
//   + 强化黑曜石锭      (mekanism:ingot_refined_obsidian)
//   + 高强度铁合金锭    (enderio_evolution:construction_alloy_ingot)
//   + 板岩钢锭          (ltxi:slatesteel_ingot)
//   → 航天级复合合金材料锭 ×1，400t（20 秒）/ 80 FE/t
//
// 为什么换机器（工艺解释，不是数值搬家）：
//   · 三种锭的熔点差极大（强化黑曜石、高强度铁合金、板岩钢），炉子里"化成一锅"
//     只会得到偏析严重的铸锭；真正让异种金属互相咬合的是**冲击焊/爆炸复合**——
//     炸药爆轰产生的瞬时高压把两层金属界面压到原子间距，形成冶金结合。
//   · 所以这一步从"烧"改成"炸"：TNT 是压力源，不是燃料。20 秒里前三秒是装药与
//     加压（这也是聚爆压缩机每 3 秒响一声爆炸的由来），之后是保压固结。
//   · 顺带把 HTR 从这条链上摘掉：HTR 的定位是"高档锭的熔炼/超频合成"，
//     而航天级合金是**固相复合**，本来就不该占炉子产能。
//
// 数值锚点：
//   · 400t = 20 秒（用户定）；80 FE/t → 单次 32000 FE
//   · 旧 HTR 版：600t / 120 FE/t → 72000 FE + 3 锭
//     新版多花 3 个工业TNT（=12 份固体炸药），但省 55% 电、快 1/3
//   · 工业TNT 单价已同步下调为 4 份固体炸药一箱（unbound_explosives.js ④）
//
//   贴图：composite_alloy_ingot 重染（tmp_dust/gen_aerospace_ingot.py）
//   server 脚本：/reload 生效
// ============================================================
ServerEvents.recipes(event => {
	// 兜底：这张锭只允许聚爆压缩机产出，别的来源一律清掉
	event.remove({ output: 'kubejs:aerospace_composite_ingot' })

	// 2026-12-11：配方本体已随聚爆压缩机迁移 MBD2 —— 见 server_scripts/unbound_implosion_mbd2.js
	//（400t / 180FE/t 原值保留；本文件只保留兜底清除与物品链说明）
	console.info('[航天合金] 配方已迁移至 MBD2 聚爆压缩机（unbound_implosion_mbd2.js），此处仅兜底清除重复来源')
})
