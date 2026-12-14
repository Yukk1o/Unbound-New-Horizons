// ============================================================
// 高级系列单方块机器 · 配方镜像（server，/reload 生效）  2026-12-11
//
//   ⚠ 2026-12-11 改版：高级激光切割/冲压/电弧炉的配方镜像迁移到
//   zz_unbound_series_mirror.js（global 捕获版，与 MMCR 池解耦）——
//   删除 MMCR 电弧炉/冲压机后，MMCR 把指向死池的 machine_recipe 全部
//   "unknown recipe pool" 丢弃，旧 forEachRecipe 镜像断粮归零。
//
//   高级车床造棒配方在 unbound_basic_singleblock.js ⑤ 段（与基础棒同表）。
//   高级标准（工时×0.85 / 功率 280·320·360 分档 / 高精度 ×1.1）
//   已随镜像逻辑一并移入 zz_unbound_series_mirror.js。
// ============================================================

console.info('[高级系列] 镜像已迁移 zz_unbound_series_mirror.js（本文件仅为占位说明）')
