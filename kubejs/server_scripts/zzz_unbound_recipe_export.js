// 服务器加载或 /reload 后延迟 40 tick 导出一次，管理员也可用 /ubnh_export_recipes。
// 输出 kubejs/exported/ubnh_recipes.json，供离线工具对账。只读取 RecipeManager 与标签。
// 编码失败的条目标为 fallback，不参与完整内容比较。
var UB_EXPORT_AUTO = true
var $UB_JsonObject = Java.loadClass('com.google.gson.JsonObject')
var $UB_JsonArray = Java.loadClass('com.google.gson.JsonArray')
var $UB_JsonOps = Java.loadClass('com.mojang.serialization.JsonOps')
var $UB_RegistryOps = Java.loadClass('net.minecraft.resources.RegistryOps')
var $UB_Registries = Java.loadClass('net.minecraft.core.registries.Registries')
var $UB_BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')

// ---------- 取 holder 里的配方对象 / 配方 id（兼容 1.21.1 与旧映射）----------
function ubExpRecipeOf(holder) {
	try {
		var r = holder.value()
		if (r != null) return r
	} catch (e1) { }
	try {
		var r2 = holder.getRecipe()
		if (r2 != null) return r2
	} catch (e2) { }
	return null
}

function ubExpIdOf(holder) {
	try {
		var id = holder.id()
		if (id != null) return String(id)
	} catch (e1) { }
	try {
		var id2 = holder.getId()
		if (id2 != null) return String(id2)
	} catch (e2) { }
	return null
}

function ubExpTypeOf(recipe) {
	try {
		var t = recipe.getSerializer()
		if (t == null) return 'unknown'
		var key = $UB_BuiltInRegistries.RECIPE_SERIALIZER.getKey(t)
		if (key != null) return String(key)
		return String(t)
	} catch (e) {
		return 'unknown'
	}
}

// ---------- 配方对象 → JSON（codec 编码）----------
function ubExpEncode(recipe, ops) {
	if (ops == null) return null
	try {
		var ser = recipe.getSerializer()
		if (ser == null) return null
		var mc = ser.codec().codec()
		if (mc == null) return null
		var res = mc.encodeStart(ops, recipe)
		if (res == null) return null
		var r = res.result()
		if (r != null && r.isPresent()) return r.get()
	} catch (e) {
		// 失败交给上层降级
	}
	return null
}

// ---------- 降级：用通用接口拼一个最小 JSON ----------
function ubExpItemStack(stack) {
	var o = new $UB_JsonObject()
	try {
		if (stack == null || stack.isEmpty()) return null
		var id = $UB_BuiltInRegistries.ITEM.getKey(stack.getItem())
		if (id == null) return null
		o.addProperty('item', String(id))
		o.addProperty('count', stack.getCount())
		return o
	} catch (e) {
		return null
	}
}

function ubExpFallback(recipe, server) {
	var o = new $UB_JsonObject()
	var arr = new $UB_JsonArray()
	try {
		var ings = recipe.getIngredients()
		if (ings != null) {
			for (var i = 0; i < ings.size(); i++) {
				try {
					var ing = ings.get(i)
					var stacks = ing.getItems()
					var ids = new $UB_JsonArray()
					for (var j = 0; j < stacks.length; j++) {
						try {
							var st = stacks[j]
							if (st != null && !st.isEmpty()) {
								var id = $UB_BuiltInRegistries.ITEM.getKey(st.getItem())
								if (id != null) ids.add(String(id))
							}
						} catch (e1) { }
					}
					var io = new $UB_JsonObject()
					io.add('items', ids)
					arr.add(io)
				} catch (e2) { }
			}
		}
	} catch (e3) { }
	o.add('ingredients', arr)
	try {
		var result = recipe.getResultItem(server.registryAccess())
		var ro = ubExpItemStack(result)
		if (ro != null) o.add('result', ro)
	} catch (e4) { }
	return o
}

// ---------- 标签（物品、流体和化学品）----------
function ubExpCollectTagMap(server, registryKey) {
	var out = new $UB_JsonObject()
	var count = 0
	var complete = true
	try {
		var reg = server.registryAccess().registryOrThrow(registryKey)
		var names = reg.getTagNames()
		var it = names.iterator()
		while (it.hasNext()) {
			var tk = it.next()
			var key = ''
			try { key = String(tk.location()) } catch (e0) { key = String(tk) }
			var arr = new $UB_JsonArray()
			try {
				var opt = reg.getTag(tk)
				if (opt != null && opt.isPresent()) {
					var named = opt.get()
					var holders = null
					try { holders = named.stream().iterator() } catch (e1) { holders = null }
					if (holders == null) { holders = named.iterator() }
					while (holders.hasNext()) {
						try {
							var h = holders.next()
							// Read the registered key without reflecting on client-only methods of mod items.
							var ref = h.unwrapKey()
							if (ref.isPresent()) arr.add(String(ref.get().location()))
							else complete = false
						} catch (e3) { complete = false }
					}
				} else complete = false
			} catch (e4) { complete = false }
			out.add(key, arr)
			count++
		}
	} catch (e) {
		complete = false
		console.error('[UB-EXPORT] 标签导出失败（可忽略，图分析会标注缺失标签）: ' + e)
	}
	return { json: out, count: count, complete: complete }
}

function ubExpCollectTags(server) {
	var itemRes = ubExpCollectTagMap(server, $UB_Registries.ITEM)
	var fluidRes = ubExpCollectTagMap(server, $UB_Registries.FLUID)
	var out = new $UB_JsonObject()
	var count = 0
	function include(kind, result) {
		if (result.complete) {
			out.add(kind, result.json)
			count += result.count
		} else console.warn('[UB-EXPORT] 跳过不完整的标签表 ' + kind)
	}
	include('item', itemRes)
	include('fluid', fluidRes)
	try {
		var mek = Java.loadClass('mekanism.api.MekanismAPI')
		include('chemical', ubExpCollectTagMap(server, mek.CHEMICAL_REGISTRY_NAME))
	} catch (err) { console.warn('[UB-EXPORT] 无法读取化学品标签 ' + err) }
	return { json: out, count: count }
}

// ---------- 主导出 ----------
function ubExpRun(server) {
	var t0 = Date.now()
	try {
		var rm = server.recipeManager
		if (rm == null) rm = server.getRecipeManager()
		var ops = null
		try {
			ops = $UB_RegistryOps.create($UB_JsonOps.INSTANCE, server.registryAccess())
		} catch (eOps) {
			console.error('[UB-EXPORT] 创建 RegistryOps 失败，将全部走 fallback 解析: ' + eOps)
		}

		var list = []
		var entries = null
		try { entries = rm.kjs$getRecipeIdMap().entrySet() } catch (e1) { entries = null }
		if (entries == null) {
			try {
				var col = rm.getRecipes()
				var it = col.iterator()
				while (it.hasNext()) {
					var h = it.next()
					var hid = ubExpIdOf(h)
					if (hid != null) list.push({ id: hid, holder: h })
				}
			} catch (e2) {
				console.error('[UB-EXPORT] 无法遍历 RecipeManager: ' + e2)
				return false
			}
		} else {
			var eit = entries.iterator()
			while (eit.hasNext()) {
				var entry = eit.next()
				list.push({ id: String(entry.getKey()), holder: entry.getValue() })
			}
		}

		var root = new $UB_JsonObject()
		var meta = new $UB_JsonObject()
		var recipes = new $UB_JsonArray()
		var typeCounts = new $UB_JsonObject()
		var typeMap = {}
		var errors = []
		var encoded = 0
		var fallback = 0

		for (var i = 0; i < list.length; i++) {
			var recId = list[i].id
			var recipe = ubExpRecipeOf(list[i].holder)
			if (recipe == null) {
				errors.push({ id: recId, error: 'recipe object is null' })
				continue
			}
			var typeId = ubExpTypeOf(recipe)
			typeMap[typeId] = (typeMap[typeId] || 0) + 1
			var item = new $UB_JsonObject()
			item.addProperty('id', recId)
			item.addProperty('type', typeId)
			var jsonEl = ubExpEncode(recipe, ops)
			if (jsonEl != null) {
				try {
					item.add('json', jsonEl)
					encoded++
				} catch (eAdd) {
					item.addProperty('error', 'add json failed: ' + eAdd)
					fallback++
				}
			} else {
				fallback++
				if (errors.length < 40) errors.push({ id: recId, type: typeId, error: 'codec encode failed, used fallback' })
				try {
					item.add('fallback', ubExpFallback(recipe, server))
				} catch (eFb) {
					item.addProperty('error', 'fallback failed: ' + eFb)
				}
			}
			recipes.add(item)
			if ((i + 1) % 2000 === 0) console.info('[UB-EXPORT] 已处理 ' + (i + 1) + ' / ' + list.length)
		}

		// 类型统计按次数排序写入
		var typeKeys = Object.keys(typeMap).sort(function (a, b) { return typeMap[b] - typeMap[a] })
		for (var ti = 0; ti < typeKeys.length; ti++) {
			typeCounts.addProperty(typeKeys[ti], typeMap[typeKeys[ti]])
		}

		var tagRes = ubExpCollectTags(server)
		var errArr = new $UB_JsonArray()
		for (var ei = 0; ei < errors.length && ei < 40; ei++) {
			var eo = new $UB_JsonObject()
			var eItem = errors[ei]
			if (typeof eItem === 'string') {
				eo.addProperty('error', eItem)
			} else {
				if (eItem.id != null) eo.addProperty('id', eItem.id)
				if (eItem.type != null) eo.addProperty('type', eItem.type)
				if (eItem.error != null) eo.addProperty('error', String(eItem.error))
			}
			errArr.add(eo)
		}

		meta.addProperty('format', 2)
		meta.addProperty('source', 'runtime')
		meta.addProperty('holderCount', list.length)
		meta.addProperty('exportedAt', new Date().toISOString())
		meta.addProperty('recipeCount', recipes.size())
		meta.addProperty('encodedCount', encoded)
		meta.addProperty('fallbackCount', fallback)
		meta.addProperty('tagCount', tagRes.count)
		meta.addProperty('errorCount', errors.length)
		meta.add('typeCounts', typeCounts)
		meta.add('errors', errArr)
		root.add('meta', meta)
		root.add('tags', tagRes.json)
		// Optional tag members and item_exists conditions need actual registry membership.
		try {
			var itemRegistry = server.registryAccess().registryOrThrow($UB_Registries.ITEM)
			var itemKeys = itemRegistry.keySet().iterator()
			var itemIds = new $UB_JsonArray()
			while (itemKeys.hasNext()) itemIds.add(String(itemKeys.next()))
			if (itemIds.size() === itemRegistry.size()) root.add('registeredItems', itemIds)
		} catch (eKeys) {
			console.warn('[UB-EXPORT] 无法核对物品注册表: ' + eKeys)
		}
		root.add('recipes', recipes)

		if (recipes.size() === 0 || recipes.size() !== list.length) throw Error('配方列表不完整')
		var file = 'kubejs/exported/ubnh_recipes.json'
		JsonIO.write(file, root)
		var ms = Date.now() - t0
		console.info('[UB-EXPORT] 导出完成：' + recipes.size() + ' 条配方（codec ' + encoded + ' / fallback ' + fallback + '），标签 ' + tagRes.count + ' 个，耗时 ' + ms + 'ms → ' + String(file))
		return { ok: true, file: String(file), recipes: recipes.size(), encoded: encoded, fallback: fallback, tags: tagRes.count, ms: ms }
	} catch (e) {
		console.error('[UB-EXPORT] 导出失败: ' + e)
		return { ok: false, error: String(e) }
	}
}

// Each server-script load creates a fresh counter. Wait until the live manager is installed.
if (UB_EXPORT_AUTO) {
	var ubExpTicks = 40
	ServerEvents.tick(function (event) {
		if (ubExpTicks > 0 && --ubExpTicks === 0) ubExpRun(event.server)
	})
}

// ---------- 命令：/ubnh_export_recipes ----------
ServerEvents.commandRegistry(function (event) {
	const { commands: $Commands } = event
	event.register(
		$Commands.literal('ubnh_export_recipes')
			.requires(function (src) { return src.hasPermission(2) })
			.executes(function (ctx) {
				var res = ubExpRun(ctx.source.getServer())
				if (res != null && res.ok) {
					ctx.source.sendSuccess(function () {
						return Text.of('[UB-EXPORT] 已导出 ' + res.recipes + ' 条配方（fallback ' + res.fallback + '）→ ' + res.file)
					}, false)
				} else {
					ctx.source.sendSuccess(function () {
						return Text.of('[UB-EXPORT] 导出失败：' + (res == null ? 'unknown' : res.error))
					}, false)
				}
				return res && res.ok ? 1 : 0
			})
	)
})
