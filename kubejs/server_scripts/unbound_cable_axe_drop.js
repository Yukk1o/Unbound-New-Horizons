// ============================================================================
// Unbound | 线缆/管道破坏掉落规则（2026-12-13 用户设定）
// ────────────────────────────────────────────────────────────────────────────
// 需求：
//   1) 镐子破坏 AE2 线缆 → 不掉落（方块消失，回收不到线）
//   2) 镐子破坏所有 EIO 管道 → 不掉落
//   即：只有「剪线钳」破坏这些方块才正常掉落；镐子/其它工具挖掉则空手。
//
// 目标方块：
//   · AE2 19.x 全系线缆/总线共用方块 = ae2:cable_bus（blockstate 无其它线缆方块）
//   · EIO 8.x 全系导管（能量/物品/流体/红石）共用方块 = enderio:conduit
//
// 机制：BlockEvents.drops 在掉落生成后触发，直接清空掉落实体列表即可
//   （同 HTR 线圈 retired 脚本的成熟写法，/reload 生效，无需重启）。
//   工具判定用「4 把自制剪线钳 ID 白名单」——命中则保留掉落，否则清空。
//
// 【生效】server 脚本，/kubejs reload 即可。
// ============================================================================

// 只有这 4 把剪线钳破坏时才保留掉落（与 tools/wirecutters 标签内容一致）
const CUTTER_TOOL_IDS = [
    'new_horizoncore:copper_wire_cutter',
    'new_horizoncore:steel_wire_cutter',
    'new_horizoncore:composite_alloy_wire_cutter',
    'new_horizoncore:titanium_wire_cutter'
]

// 需要「仅剪线钳可掉落」的方块
const CUTTER_ONLY_DROP_BLOCKS = [
    'ae2:cable_bus',
    'enderio:conduit'
]

function isCutterTool(tool) {
    if (tool == null) return false
    var id = ''
    try { id = String(tool.id) } catch (e) { return false }
    return CUTTER_TOOL_IDS.indexOf(id) >= 0
}

CUTTER_ONLY_DROP_BLOCKS.forEach(id => {
    BlockEvents.drops(id, event => {
        // 剪线钳破坏 → 保留原掉落；其它工具（镐子等）→ 清空掉落
        var tool = null
        try { tool = event.getTool() } catch (e) { }
        if (isCutterTool(tool)) return
        try {
            event.getItemEntities().clear()
        } catch (e0) {
            // 兜底：getItems 列表也可清（不同 KubeJS 版本暴露不同）
            try { event.getItems().clear() } catch (e1) { }
        }
    })
})

console.info('[剪线钳掉落] 已注册：AE2 线缆(ae2:cable_bus) + EIO 管道(enderio:conduit) 仅剪线钳破坏掉落，镐子破坏不掉落')
