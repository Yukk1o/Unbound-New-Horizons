// ============================================================================
// Unbound | 电动链锯 组装配方（2026-12-13 用户定稿）
// ────────────────────────────────────────────────────────────────────────────
// 结构：链锯头(chainsaw_head) + 链锯电动单元(chainsaw_power_unit) → 完整链锯
//   · 基础电动链锯 = 基础链锯头（复合合金配色）+ 基础链锯电动单元（蓝青）
//   · 高级电动链锯 = 高级链锯头（钛原色）+ 高级链锯电动单元（灰白）
//
// 数据设计与电钻一致：钻石斧基准，锯头耐久 1717/2029、速度 8.8/9.6、
// 电量 3550/9800 次（1 次 = 1 FE）。高级款整树砍伐（只砍连通原木，不伤旁树）。
//
// 拆卸/返还：锯头耐久归零损毁时，由 COREMOD 的 ElectricDrillItemStackMixin
//           自动把对应链锯电动单元返还给玩家（见 Java 层）。
// 电量：合成出的链锯是「没电」状态（不带 Charge 标签 = 0），需先 FE 充能；
//       创造栏另放满电款供直接取用（见 NHCreativeTabs）。
// ============================================================================

ServerEvents.recipes(event => {
  // 基础电动链锯
  event.shapeless('new_horizoncore:basic_electric_chainsaw', [
    'new_horizoncore:basic_chainsaw_head',
    'new_horizoncore:basic_chainsaw_power_unit'
  ]).id('new_horizoncore:electric_chainsaw/basic_assemble')

  // 高级电动链锯
  event.shapeless('new_horizoncore:advanced_electric_chainsaw', [
    'new_horizoncore:advanced_chainsaw_head',
    'new_horizoncore:advanced_chainsaw_power_unit'
  ]).id('new_horizoncore:electric_chainsaw/advanced_assemble')
})
