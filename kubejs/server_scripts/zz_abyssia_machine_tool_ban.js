// 删除 Abyssia 的机器与手持工具配方（仅配方，不动物品注册/材质/掉落）
// 保留：能量单元/核心、潜水装备、信标灯、机器框架、指南书等
// 范围经确认 = 标准档：7 台加工/发电机器 + 18 件手持工具/钻头
// zz_ 前缀确保最后加载，避免被其他脚本重新注册

ServerEvents.recipes(event => {
    if (!Platform.mods['abyssia']) return

    // 加工 / 发电机器
    const machines = [
        'alloy_furnace',
        'auxiliary_generator',
        'crusher',
        'high_temp_furnace',
        'hydrothermal_generator',
        'refinery_furnace',
        'selective_leaching_separator'
    ]

    // 手持工具 / 钻头
    const tools = [
        'abyssal_alloy_axe', 'abyssal_alloy_hoe', 'abyssal_alloy_pickaxe',
        'abyssal_alloy_shovel', 'abyssal_alloy_sword',
        'abyssal_cutter', 'abyssal_drill',
        'electric_abyssal_cutter', 'electric_abyssal_drill',
        'drill_head',
        'cobalt_pickaxe', 'cobalt_shovel', 'crystal_pickaxe',
        'manganese_axe', 'manganese_sword', 'molybdenum_pickaxe',
        'tungsten_axe', 'tungsten_pickaxe'
    ]

    for (const id of machines.concat(tools)) {
        event.remove({ id: `abyssia:${id}` })
    }
})
