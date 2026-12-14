// ============================================================
// MMCR 池捕获 API（startup 侧定义，2026-12-11 修复）
//
//   ⚠ KubeJS 1.21.1 中 global 仅允许在 startup 脚本赋值，
//   server/client 脚本赋值会报 "'global' cannot be assigned to"。
//   因此 regPoolRecipe 定义在此（startup），server 脚本照常
//   调用 global.regPoolRecipe(event, obj)，写法不变。
//
//   所有可变状态封装在 startup 闭包 poolStore 内，
//   server 脚本只能通过方法调用读写，规避赋值限制。
// ============================================================

var poolStore = {}

global.poolApi = {
	// 每次 server 脚本 reload 时由 aa_pool_capture.js 调用，防止跨 reload 重复累积
	reset: function () {
		for (var k in poolStore) delete poolStore[k]
	},
	// 注册脚本统一入口：照常 event.custom 进 datapack，同时按 recipe_pool 快照捕获
	regPoolRecipe: function (event, obj) {
		var r = event.custom(obj)
		if (obj && obj.recipe_pool) {
			var p = String(obj.recipe_pool)
			if (!poolStore[p]) poolStore[p] = []
			poolStore[p].push(obj)
		}
		return r
	},
	// 镜像脚本（zz_）读取某池全部捕获配方；不存在返回空数组
	get: function (pool) {
		return poolStore[pool] || []
	}
}

// 顶层别名：global.regPoolRecipe 也可直接调用（与 poolApi.regPoolRecipe 同一实现）
global.regPoolRecipe = global.poolApi.regPoolRecipe
