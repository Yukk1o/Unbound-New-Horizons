# UBNH 接入与维护

当前验证范围为 UBNH TEST-0.2.3、Minecraft 1.21.1、NeoForge 21.1.267 与 KubeJS 7。其他整合包请从独立项目的[适配指南](https://github.com/Yukk1o/ModpackScope/blob/v0.1.0-alpha.1/docs/adapters.md)开始。

## 升级引擎

1. 在 [ModpackScope 发行页](https://github.com/Yukk1o/ModpackScope/releases)选择经过审阅的版本。使用随版本发布的 `ModpackScope-版本号.zip` 和 `SHA256SUMS`，自动生成的 GitHub 源码包不具备同一摘要。
2. 一起更新 [project.json](../project.json) 的版本、完整提交、ZIP 摘要和 [Actions](../../../.github/workflows/recipe-graph.yml) 的 `uses` 固定提交。接入测试会核对两份引用。不要从待验证文件本身推导可信摘要。
3. 在宿主机的 `runtime/engines/` 预置相同发行包，旧版本可以并存。离线容器每次使用空缓存并校验挂载的 ZIP。
4. 在 `tools/recipe-graph/` 内运行 `python ci.py test` 和 `python ci.py static --mode incremental --baseline profiles/ubnh/baseline/static`。用受信任分支执行双图实测，比较覆盖率、循环成员、门禁、数量和来源证据。保留必要的阻断，不用失败报告替换已有基线。

## 升级整合包

[ci_profile.json](../profiles/ubnh/ci_profile.json) 决定发布包和摘要、平台、导出名、项目根目录与快照目录。按[检查参考](reference.md)更新需要重采的输入。升级模组后核对探针版本、JAR 摘要、[快照](../profiles/ubnh/data/)和 Docker 缓存。真实服务端流程仅对受信任代码运行，需部署者明确同意 Minecraft EULA。

## 扩展边界

- [本包适配器](../profiles/ubnh/adapter/) 提供镜像编号规则、虚空矿机与装配铸造厂的附加条件、专属维度、固化机、临时服补丁和洗矿实测。`unbound` 与 `new_horizoncore` 两个扩展在此维护。
- [独立引擎的模组扩展](https://github.com/Yukk1o/ModpackScope/tree/v0.1.0-alpha.1/recipe_graph/extensions) 解释通用模组语义。例如 MMCR 读取结构、端口和机器池，沉浸工程读取自己的结构模板。共用图算法只根据扩展提供的槽位计算建造前置。
- 采集阶段将实际模组与扩展写入 `mods.json`。缺少清单的旧导出可以根据配方类型推测解析器，但不足以证明世界来源。新增扩展时参考[开发者指南](https://github.com/Yukk1o/ModpackScope/blob/v0.1.0-alpha.1/docs/development.md)，为启用、未安装和版本不匹配分别编写用例。
- [物品别名](../profiles/ubnh/aliases.json) 和[工艺说明](../profiles/ubnh/display.json) 用于本包显示覆盖。林业木材、Ender IO 玻璃等变体由各自扩展补全。更改显示配置不会改变可达性和门禁。

### 按模组加载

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
