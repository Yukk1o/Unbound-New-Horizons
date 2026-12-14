// ============================================================
// 【临时诊断】真空燃气轮机 配方运行时 dump —— 查清空转病因后删除
//
// 触发方式（三重保险，任意一个都会执行一次）：
//   1. 脚本加载后 200 tick（约 10 秒）自动执行（/reload 或进世界均可）
//   2. 游戏内命令 /vgt_diag
//   3. 退出世界再进入
//
// 只读诊断，不修改任何配方。输出前缀 [VGT-RUNTIME]。
// 全部使用纯方法调用（getInputContents/getOutputContents/size/get），
// 不依赖 Rhino 的 Java 字段访问与 Map.forEach 适配。
// ============================================================
const $MBDRegistries = Java.loadClass('com.lowdragmc.mbd2.api.registry.MBDRegistries')
const $ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation')

// 按名字取四个配方能力对象（纯方法调用）
function vgtGetCap(vgtName) {
	try {
		var vgtC = $MBDRegistries.RECIPE_CAPABILITIES.get(vgtName)
		return vgtC
	} catch (vgtErr) {
		console.error('[VGT-RUNTIME] 取能力 ' + vgtName + ' 失败: ' + vgtErr)
		return null
	}
}

function vgtDumpList(vgtContents) {
	var vgtStrs = []
	if (vgtContents == null) return '<<<null>>>'
	for (var vgtI = 0; vgtI < vgtContents.size(); vgtI++) {
		var vgtC = vgtContents.get(vgtI)
		var vgtDesc = ''
		try { vgtDesc += 'content=' + String(vgtC.getContent()) } catch (vgtErr) { vgtDesc += '<c-err:' + vgtErr + '>' }
		try { vgtDesc += ' perTick=' + vgtC.perTick } catch (vgtErr) { vgtDesc += ' perTick=<err>' }
		try { vgtDesc += ' chance=' + vgtC.chance } catch (vgtErr) { vgtDesc += ' chance=<err>' }
		vgtStrs.push(vgtDesc)
	}
	return vgtStrs.join(' ; ')
}

function vgtDump(server) {
	try {
		var vgtReg = $MBDRegistries.RECIPE_TYPES.registry()
		var vgtType = vgtReg.get($ResourceLocation.parse('new_horizoncore:vacuum_gas_turbine'))
		if (vgtType == null) {
			console.error('[VGT-RUNTIME] !! 注册表中找不到 new_horizoncore:vacuum_gas_turbine 配方类型')
			return
		}
		var vgtCaps = {}
		var vgtCapNames = ['fluid', 'item', 'mek_chemical', 'forge_energy']
		for (var vgtN = 0; vgtN < vgtCapNames.length; vgtN++) {
			vgtCaps[vgtCapNames[vgtN]] = vgtGetCap(vgtCapNames[vgtN])
		}
		var vgtLookup = vgtType.getLookup(server.recipeManager)
		var vgtList = vgtLookup.getSorted()
		console.info('[VGT-RUNTIME] ===== 配方总数: ' + vgtList.size() + ' =====')
		for (var vgtH = 0; vgtH < vgtList.size(); vgtH++) {
			try {
				var vgtHolder = vgtList.get(vgtH)
				var vgtRecipe = vgtHolder.value()
				// Rhino 对部分 Java 对象不暴露 getClass()，直接调用会刷 ERROR 栈；
				// 类名只是诊断信息，取不到就降级占位，不影响配方遍历本身。
				var vgtCls = '<class-unavailable>'
				try { vgtCls = String(vgtRecipe.getClass().getName()) } catch (vgtErr) { }
				console.info('[VGT-RUNTIME] ---- ' + String(vgtRecipe.id)
					+ '  duration=' + vgtRecipe.duration + ' priority=' + vgtRecipe.priority
					+ '  class=' + vgtCls)
				for (var vgtN2 = 0; vgtN2 < vgtCapNames.length; vgtN2++) {
					var vgtCn = vgtCapNames[vgtN2]
					var vgtCap = vgtCaps[vgtCn]
					if (vgtCap == null) { continue }
					try {
						var vgtInL = vgtRecipe.getInputContents(vgtCap)
						var vgtInS = vgtDumpList(vgtInL)
						var vgtOutL = vgtRecipe.getOutputContents(vgtCap)
						var vgtOutS = vgtDumpList(vgtOutL)
						if (vgtInS !== '' || vgtOutS !== '') {
							console.info('[VGT-RUNTIME]   [' + vgtCn + '] IN : ' + (vgtInS || '<<<EMPTY>>>'))
							console.info('[VGT-RUNTIME]   [' + vgtCn + '] OUT: ' + (vgtOutS || '<<<EMPTY>>>'))
						}
					} catch (vgtErr) {
						console.error('[VGT-RUNTIME]   [' + vgtCn + '] 查询失败: ' + vgtErr)
					}
				}
			} catch (vgtErr) {
				console.error('[VGT-RUNTIME] 单条 dump 失败: ' + vgtErr)
			}
		}
		console.info('[VGT-RUNTIME] ===== dump 结束 =====')
	} catch (vgtErr) {
		console.error('[VGT-RUNTIME] 诊断失败: ' + vgtErr)
	}
}

ServerEvents.loaded(event => vgtDump(event.server))

// 脚本(重)加载后 200 tick 自动 dump 一次 —— /reload 也能生效
var vgtDumpTickCounter = 0
ServerEvents.tick(event => {
	if (vgtDumpTickCounter >= 0) {
		vgtDumpTickCounter++
		if (vgtDumpTickCounter >= 200) {
			vgtDumpTickCounter = -1
			vgtDump(event.server)
		}
	}
})

// 游戏内命令 /vgt_diag
ServerEvents.commandRegistry(event => {
	const { commands: $Commands } = event
	event.register(
		$Commands.literal('vgt_diag')
			.requires(src => src.hasPermission(0))
			.executes(ctx => {
				vgtDump(ctx.source.getServer())
				ctx.source.sendSuccess(() => net.minecraft.network.chat.Component.literal('[VGT-RUNTIME] dump 已写入 latest.log'), false)
				return 1
			})
	)
})
