// ============================================================
// 板材辊压机（KubeJS startup，注册新方块需重启游戏）
//   · 单配方基础机器：把各模组板材的压制集中到一台机器
//   · 材料用量减半（工作台配方材料 ÷2，产出不变）
//   · 外观：末影管道基础机器外壳配色（深灰绿机身+铆钉），
//     控制器正面开窗 + 液压活塞压板图案（贴图程序化/取自 EIO）
//   · 一次只跑一种配方；能量输入×1~4 逐口超频（2026-12-02 用户定稿：
//     接第 2 个电源接口即进入超频，每多 1 口 速度×2、功率×2）
//   · 接口：能量输入×1~4 + 物品输入×1 + 物品输出×1（位置任意）
//   · 定位：基础阶级（40 FE/t 低功耗）
// ============================================================

// 基础机身外壳（方块 id 保留 plate_roller_casing）
// 2026-11-26：辊压机外壳改用 IE 钢金属板 / 石板钢面板（与电弧炉同款），
//   本方块不再是辊压机结构件，仅作为其他机器配方的机身件（破碎机/锅炉等）继续保留。
// 贴图 = 末影管道「基础通用机器外壳」原版六面（machine_side / machine_top / machine_bottom）
// 配方 = 钢板×4 → ×4（见 server_scripts/mmcr_multiblock_recipes.js）
StartupEvents.registry('block', event => {
	event.create('plate_roller_casing')
		.texture(['north', 'south', 'east', 'west'], 'enderio:block/machine_side')
		.texture(['up'], 'enderio:block/machine_top')
		.texture(['down'], 'enderio:block/machine_bottom')
		// 破坏碎块粒子取样用（六面模型缺 particle 会变成黑紫缺失贴图）
		.texture(['particle'], 'enderio:block/machine_side')
		.hardness(4)
		.resistance(6)
})

// 2026-12-11：MMCR 多方块·通用基础冲压机（unboundmm:plate_roller）已删除，
//   功能由 MBD2 基础冲压机（new_horizoncore:basic_press）取代；
//   配方池注册保留在 server_scripts（作为 MBD2 镜像数据源）。
//   本文件仅保留 plate_roller_casing 方块注册（EIO 合成器/锅炉等配方仍在使用）。
