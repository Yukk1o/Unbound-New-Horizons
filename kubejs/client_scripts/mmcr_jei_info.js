// ============================================================
// JEI 机器页面说明文字（KubeJS client 脚本，F3+T 或重启生效）
// 官方 API：MMCREvents.client + event.addRecipePoolInfo(poolId, langKey)
// 文案在 assets/unboundmm/lang/*.json 的 machine.unboundmm.*.info 键
// ============================================================

MMCREvents.client(event => {
	// 2026-12-11：电弧合金炉 / 通用基础冲压机 已删除，JEI 池信息行移除
	event.addRecipePoolInfo('unboundmm:assembly_foundry', 'machine.unboundmm.assembly_foundry.info')
	event.addRecipePoolInfo('unboundmm:thermal_generator', 'machine.unboundmm.thermal_generator.info')
	// 2026-12-11：聚爆压缩机已迁移 MBD2，JEI 页走 MBDRecipeUi 自带布局，旧池注册删除
})
