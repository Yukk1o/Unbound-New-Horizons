// ============================================================================
// 月球专属音乐 —— 声音事件注册（startup 脚本）
// ----------------------------------------------------------------------------
// 背景：7 个月球群系的 worldgen/biome JSON 里写了
//         effects.music.sound = "unbound:music.moon"
//       1.21.1 加载群系注册表时，会把这个值解析成 sound_event 注册表里的条目。
//       若注册表里没有该 ID，会抛：
//         Failed to get element ResourceKey[minecraft:sound_event / unbound:music.moon]
//       导致进世界时崩溃（2026-12-14 已实际发生过一次）。
//
// 修法：在这里用 KubeJS 把它注册为 variable-range 声音事件。
//       KubeJS startup 脚本在注册表冻结前运行，建世界加载群系时已存在。
//       音频本体在 assets/unbound/sounds.json 的 "music.moon" 条目
//       + sounds/music/moon/ubnh_moon_{1,2,3}.ogg 三个文件。
//
// ⚠ 不要删这个文件，否则月球群系再次崩溃。
// ============================================================================

StartupEvents.registry('sound_event', event => {
	// namespace 显式写 unbound，ID 必须与群系 JSON 的引用完全一致：unbound:music.moon
	event.create('unbound:music.moon')
	console.info('[月球音乐] 注册声音事件 unbound:music.moon（供 7 个月球群系 effects.music 引用）')
})
