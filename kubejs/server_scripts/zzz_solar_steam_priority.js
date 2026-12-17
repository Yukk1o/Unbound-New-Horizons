// ============================================================
// 太阳能蒸汽 · 防串方 priority 定序（server，/reload 生效）2026-12-16
//
//   背景（CL #31）：两条 solar_steam 配方输入都是 水512mB，
//     · daylight           → 蒸汽 512（白天被动，无能耗）
//     · tracking_powered   → 蒸汽 768（通电跟踪，多耗 32 FE/t）
//   设备按 priority 升序取首个匹配；原两条 priority 都是 0 → 选方不定。
//   这里用 KubeJS 覆盖同 id 重新注册，让「通电升级版」priority=-1 优先命中：
//     机器通电(≥32FE/t) → tracking_powered（768 蒸汽，产出更高）
//     机器无电           → daylight（512 蒸汽，被动兜底）
//   ⚠ 与 coremod 内 data/new_horizoncore/recipe/solar_steam/*.json 同 id，
//     KubeJS 后加载覆盖；改那些 JSON 不必动，这里即最终生效版本。
// ============================================================
ServerEvents.recipes(event => {
	// 先移除 coremod 原始两条（同 id），再由 KubeJS 重建带 priority 的版本
	event.remove({ id: 'new_horizoncore:solar_steam/daylight' })
	event.remove({ id: 'new_horizoncore:solar_steam/tracking_powered' })

	// ① 白天被动版：水512 → 蒸汽512，priority 0（无电兜底）
	event.custom({
		type: 'new_horizoncore:solar_steam',
		priority: 0,
		duration: 1,
		isXEIHidden: false,
		inputs: {
			fluid: [{ content: { fluid: 'minecraft:water', amount: 512 } }]
		},
		outputs: {
			fluid: [{ content: { fluid: 'mekanism:steam', amount: 512 } }]
		}
	}).id('new_horizoncore:solar_steam/daylight')

	// ② 通电跟踪版：水512 + 32FE/t → 蒸汽768，priority -1（通电时优先命中）
	event.custom({
		type: 'new_horizoncore:solar_steam',
		priority: -1,
		duration: 1,
		isXEIHidden: false,
		inputs: {
			fluid: [{ content: { fluid: 'minecraft:water', amount: 512 } }],
			forge_energy: [{ content: 32, perTick: true }]
		},
		outputs: {
			fluid: [{ content: { fluid: 'mekanism:steam', amount: 768 } }]
		}
	}).id('new_horizoncore:solar_steam/tracking_powered')

	console.info('[太阳能蒸汽] priority 定序：通电→跟踪版(768蒸汽, -1优先) / 无电→白天版(512蒸汽, 0兜底)')
})
