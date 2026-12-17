# 接入另一份整合包

当前完整验证过的项目是 UBNH TEST-0.2.3。引擎支持的版本组合为 Minecraft 1.21.1、NeoForge 21.1.x 和 KubeJS 7。内置的 `generic` 适配器关闭包特有的规则。它已经用合成数据跑通建图、任务检查和网页导出。真实整合包的采集、安装和导出仍需分别验证。

## 配置与数据

1. 在 `profiles/<项目>/` 新建配置，参照 [UBNH 配置](../profiles/ubnh/ci_profile.json) 填写版本、发布包和 SHA-256。首次接入使用 `"adapter": "generic"`，将 `interactionProbe` 和 `scenario` 设为 `null`。不支持的平台、适配器或探针会报错。
2. 将 `projectRoot` 指向含 `kubejs/` 的项目根目录，`snapshots` 指向该项目的快照目录。两者都相对配置文件解析，省略时分别使用配置所在目录和它的 `data/`。UBNH 显式引用工具原有的 [data](../data/) 快照。新项目需自行准备对应的底表，避免把 UBNH 数据当成新包证据。
3. 配置 `graph`、`machines`、`audit`、`questRules`、`whitelist` 和可选的 `scenario`，这些路径也相对配置文件解析。机器表的 `craftingTypes.shaped` 和 `craftingTypes.shapeless` 指定会根据合成格大小判断工作台需求的类型，省略时只识别对应的原版类型。
4. 将 `exportFile` 设为服务端导出器实际生成的 JSON 文件名。采集、建图、对账和归档使用该名称。修改此字段不会修改游戏脚本。服务端必须在 `kubejs/exported/` 写出含 `meta`、`tags` 和 `recipes` 的兼容快照。现有安装器要求发布包包含 `modrinth.index.json` 和 `overrides/mods/` 下的模组。
5. `patches` 为项目根目录下的模组覆盖目录，`serverFolders` 列出额外复制的项目目录，`serverConfigs` 指定需要从发布包补充的配置文件。Docker 宿主机还需准备独立的 [host.json 与缓存](../docker-ci/README.md)。

## 验证顺序

在工具目录打开新的 PowerShell 会话。每个进程只使用一份配置。各项目使用独立的输出目录，避免沿用旧项目的报告。

```powershell
python -m unittest discover -s tests/core -t .
$env:RECIPE_CI_PROFILE = (Resolve-Path profiles/demo/ci_profile.json).Path
python ci.py run ci_profile export
python ci.py static --out out/demo
```

准备快照的方法见 [检查参考](reference.md)。离线采集要准备模组、原版和 NeoForge 配方及标签底表，任务、生成证据和名称也需要对应快照。少量手工校验的注册表和特殊来源证据仍需随包更新。最小渲染输入见 [隔离测试](../tests/core/test_profile.py)，它跳过采集，直接给出合成的配方集。

在未设置 `RECIPE_CI_PROFILE` 的会话运行 `python -m unittest discover` 检查全部回归用例。`tests/core/` 检查独立算法、入口和配置隔离，`tests/ubnh/` 保留依赖 UBNH 规则、模组或快照的用例。

## 扩展边界

- 简单物品、机器、任务与维度要求放进项目配置。需要额外的序列化、维度推断、服务端补丁或交互探针时，在 [adapters](../recipe_graph/adapters/) 下实现并在 `resolve` 显式注册。配置文件只能选择注册过的实现。
- [UBNH 适配器](../recipe_graph/adapters/ubnh/) 包含专用配方类型与默认值、镜像编号规则、结构流体口、虚空矿机、实体维度、Java 固化机、临时服务端补丁和洗矿探针。游戏脚本模板保留在项目配置目录。
- 跨整合包复用的模组行为放在 [extensions](../recipe_graph/extensions/)。例如 MMCR 扩展解析结构和耗能要求，UBNH 适配器指定哪些配方池属于虚空矿机。

### 按模组加载

采集器从 JAR 元数据或离线底表收集模组 ID，写入 `mods.json`。只有已在 [REGISTRY](../recipe_graph/extensions/__init__.py) 注册且出现在清单中的扩展才会进入建图清单。静态和运行时图都核对采集记录的 `extensions`，不一致时重新执行采集。网页检查概览列出实际加载项。旧的独立导出缺少清单时可以从配方类型推断解析器，不能据此确认版本相关的世界生成行为。

| 模组 ID | 扩展负责的行为 |
| --- | --- |
| `modernfoundry` | 匠魂移植版的工具定义、材料匹配、动态试配与数量核对。未适配 `tconstruct` |
| `new_horizoncore` | 按 JAR 摘要核对电极成型机，保留 Java 加工条件和同次服务端的储能、进度、产出对照 |
| `ae2` | 陨石、物质聚合器、浸水转化 |
| `cyber_ware_port` | 生物来源、扫描和蓝图前置 |
| `enderio` | 点火行为和炉类配方 |
| `ltxi` | 植物放置、群系覆盖、指定状态掉落，核对下界移除与月球迁移 |
| `forestry` | 野生蜂巢、杂交、养蜂产出 |
| `mbd2` | 识别机器类型和通用序列化器，统一建图、批次用量及冲突检查的资源解析 |
| `mmcr` | 结构和无原料多方块的条件 |
| `immersiveengineering` | 多方块模板、矿脉、附加掉落 |
| `mekanism` | 矿脉、双向转换、颜料加工、化学注入、多原料配方和批次用量 |
| `mekanismelements` | 海水泵和空气压缩机，核对版本、机器和海水泵的主世界海洋及水源条件，供电与摆放待实测 |
| `unbound` | 土星大白斑事件的临时云塔矿石，复用通行、采掘和掉落检查 |
| `supplementaries` | 木材变体 |
| `biomesoplenty` | 地表生成 |
| `excessive_utilities` | 缺少相邻方块与设备证据时阻止世界交互配方充当无条件来源 |

### 产出核算

`balance(typ, raw, add)` 接收已按服务端数量修正的配方。用 `add(stack)` 登记输入，用 `add(stack, out=True)` 登记产物。`repeat` 表示输入槽重复次数，`kind` 指定资源类型，`chance` 指定产出概率。处理完成返回 `True`，不支持的类型在登记前返回 `False`。数量或条件无法确定时抛出 `balance_shapes.Unsupported`，整条配方计入跳过统计。通用有序和无序布局可复用 `balance_shapes.shaped` 和 `shapeless`。

特殊原料包装由 `balance_stack(obj, kind)` 解包，返回更内层的原料和资源类型，无法识别时返回 `None`。仅按记录类型解析的 Farmer’s Delight 和 Moonlight 在 `CODECS` 登记，不改变建图扩展清单，也不据此推断世界来源。

MBD2 的机器类型可能使用整合包命名空间。`MACHINE_CODECS` 登记这类跨命名空间解析器。存在清单时仅匹配已启用的扩展，独立记录按配方结构识别。`decode` 统一读取资源通道和机器条件。`chance=0` 的输入作为可复用工具保留在前置图中。物料带 `perTick` 时，单批数量按配方声明的正整数时长计算，未模拟机器升级和并行。概率输出按期望值比较，库存试算不保证取得。能量不参与物料倍率比较。冲突检查仍跳过逐刻物料和随机消耗或产出。

Mekanism 的 `LAYOUTS` 指明输入和产出分别属于物品、流体或化学品。`per_tick_usage` 控制的配方仅在明确为 `false` 时按批次核算。

建图、产量核算和冲突匹配共用 `graph/ingredients.py` 解析 NeoForge 物品交集、差集和并集。扩展将原始物品条件传给 `add` 即可。`ingredient` 数组表示同一槽的备选项，`ingredients` 外层数组表示多个必需槽。扩展可用 `ALTERNATIVE_FIELDS` 声明其他单槽字段，用 `TOOL_FIELDS` 标记可复用工具，按配方类型分别配置。农夫乐事切割工具仅采信可展开的物品和标签。匠魂模具候选同时包含指定材料和普通物品时，仅采用明确的普通物品分支。

`extensions/kubejs.py` 将 `kubejs:shaped` 和 `kubejs:shapeless` 映射到对应的原版合成类型。沙箱把未模拟的脚本动作保存在 `craftActions`，独立于配方 JSON 和自动 ID。运行时按对账后的 ID 继承动作标记。仅凭服务端序列化数据无法恢复脚本回调。

无候选输入槽可由扩展的 `input_compatibility(row, record, recipes, tags, registered, mods)` 补充分级。默认按配方类型选择已启用扩展。使用原版序列化器的跨模组兼容配方可在 `INTEGRATIONS` 按配方 ID 的命名空间注册，仅用于诊断。返回 `(分级, 依据, 关联配方 ID 或 None)`，证据不足返回 `None`。`possible` 用于符合已知模板但缺少原料注册证据的分支。`dormant` 需要验证具体条件，例如匠魂普通熔炼覆盖该金属的全部矿石，或 Storage Drawers 的 CoFH 专用配方同时缺少对应模组、物品命名空间和锁标签。不能只凭命名空间或空标签判为休眠。

### 新增模组

1. 在 `recipe_graph/extensions/` 新增 Python 模块，用实际模组 ID 注册。扩展代码随工具发布。整合包只提供数据，不能指定 Python 导入路径。
2. 按需实现钩子。采集额外资源时登记 `RESOURCES` 并实现 `ingest`。字段转换可参考 `reshape`，世界来源可参考 Forestry 的 `world_data` 和 `world_recipes`，特殊前置可参考 MMCR 的 `zero_input`。只需拦截缺少前置的零输入配方时可声明 `BLOCKED`。
3. 在测试中覆盖有无模组、缺失条件和不匹配版本。更新注册表后重新运行 `python ci.py static`，再核对实际服务端报告。升级游戏或加载器时还要复核数据包路径、序列化、标签、安装器和沙箱语义。
