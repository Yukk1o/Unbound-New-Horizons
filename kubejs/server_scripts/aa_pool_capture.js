// ============================================================
// MMCR 池配方捕获（2026-12-11）
//
//   背景：unboundmm:plate_roller / unboundmm:arc_alloy_furnace 两台 MMCR
//   多方块机器已删除 → MMCR 加载时把指向死池的 mmcr:machine_recipe 全部
//   "Skipping ... unknown recipe pool" 丢弃 → 基础/高级系列镜像读不到（0 条）。
//
//   方案：所有 mmcr:machine_recipe 注册走 global.poolApi.regPoolRecipe() ——
//   照常 event.custom（活池照常进 MMCR，死池 MMCR 跳过仅告警），
//   同时把配方 JS 对象快照存入池表。
//   基础/高级系列镜像（zz_unbound_series_mirror.js，字典序最后）从池表读，
//   与 MMCR 池存亡彻底解耦。
//
//   ⚠ 2026-12-11 修复：KubeJS 1.21.1 中 global 仅允许 startup 脚本赋值，
//   regPoolRecipe/poolStore 已迁至 startup_scripts/aa_pool_global.js。
//   本文件只负责每次 server 脚本 reload 时重置捕获表（global 跨 reload
//   存活，不重置会重复累积）。本文件字典序最先加载（aa_ 前缀）。
// ============================================================

// 防御：若 startup 未加载（未重启游戏），这里静默跳过，等重启后生效
if (global.poolApi) global.poolApi.reset()
