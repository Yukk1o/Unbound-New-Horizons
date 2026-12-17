# UBNH 配方检查参考

本页记录 UBNH 的采集、证据和判定口径。引擎源代码与通用工作流见 [ModpackScope](https://github.com/Yukk1o/ModpackScope/tree/v0.1.0-alpha.1)。本包的本地命令通过 `ci.py` 调用相同版本。

独立部署可参考 [Docker CI](../docker-ci/README.md)，并行运行静态采集和真实服务端，生成两份可离线查看的配方图。

## 统一检查入口

[返回项目首页](../README.md)。下文的模块名用于定位源码，所有独立步骤均由 `python ci.py run 模块名` 调用，省略扩展名。短命令在 `tools/recipe-graph/` 内执行，含完整路径的命令从仓库根目录执行。整合包规则文件均位于 `profiles/ubnh/`。

从仓库根目录运行 `python tools/recipe-graph/ci.py static`。这一步完成静态采集、建图、场景模拟、任务审计、HTML 导出和循环检查。使用 `--out` 设置独立的报告目录。退出码 5 表示仍有待核实循环或洗矿实测失败，报告保留供排查。

GitHub Actions 和 Docker 共用 `ci.py collect --server <实例目录>` 和 `ci.py render --out <数据目录>`。服务端已导出时可给 collect 加 `--compare`。并行启动的 Docker 先采集，再等服务端导出后对账。用 `runtime_graph.py` 准备运行时数据后再 render。单独执行 render 只生成报告及检查掉落物依赖，最后需执行 `cycle_gate.py` 检查循环。

`ci_profile.json` 统一指定发布包 URL、哈希、Minecraft 和 NeoForge 版本、客户端模组排除表、服务端配置文件、交互探针和规则文件。可用环境变量 `RECIPE_CI_PROFILE` 指向另一份配置，规则路径相对配置文件解析。scenario 为 null 时不生成模拟场景，interactionProbe 为 null 时不安装 UBNH 实测脚本。当前仅验证 UBNH TEST-0.2.3 的底表、脚本、安装兼容处理及导出器。升级版本仍需更新对应底表和 Docker 缓存。

## 特殊获取途径

- Mekanism Elements 3.0.19 海水泵每次产出 200 mB 液态海水。检查主世界通行、海洋群系标签、水和海水泵，化学品仍须旋转式气液转换机。未模拟实际摆放和供电，归入条件来源。旧离线快照只匹配文件名，运行时分析要求采集时的 JAR 摘要也一致。
- 空气压缩机要求正前方为空气并持续供电，每次生成 200 单位化学品压缩空气。液体形态仍要经过转换。与海水泵一样，只计入条件来源。
- Unbound 0.17.0 的 `GasGiantsEvents` 将 `great_white_spot` 注册在土星，`GasGiantsHooks.grow` 和 `towerLayer` 生成含托林琥珀矿和氦珍珠矿的临时云塔。扩展通过 `world_blocks` 将事件方块交给采掘分析，保留通行条件、工具、掉落和事件时限提示。没有实测事件发生率。运行时要求 JAR 摘要匹配。
- 若维度通行要求的单一物品配方已移除，且没有其他生产者、已知掉落或可达路径，HTML 和 AI 诊断会显示移除脚本。诊断字段 `missingTravelItems` 列出该维度受影响的物品，查询物品的 `removedRecipes` 可定位删除处。
- 世界生成从群系引用的放置特征出发，解析沉积层、植被覆盖、树冠、成熟甜浆果丛。海带、甘蔗、下界菌类和菌索逐层比对 `profiles/ubnh/data/vanilla_plants.json` 中核对过的 1.21.1 放置与生成配置，并要求匹配群系、维度及掉落表。配置变化后检查 `mining_report.json` 中的未解析项，人工核实再更新参考配置。树苗按未附魔徒手破坏树叶时的基础概率计算。黑沙另有 Biomes O’ Plenty 21.1.0.14 的火山平原地表规则。未模拟具体种子、区块内落点和生长时间。
- `config.json` 的 specialSources 控制版本相关来源。静态检查采用 `profiles/ubnh/data/special_sources.json` 的同名 JAR 样本，动态材料还要核对模板哈希。运行时检查只使用本次临时实例的 special 记录。同名 JAR 被替换或配置修改后，静态样本可能过期，需再次运行服务端验证。
- Cyberware 1.7.0 将原有怪物随机替换成改造生物。按包内 `cyberware/mobs` 记录继承原生物的生成维度。对四种实体各调用 4096 次模组掉落事件处理器，固定种子，仅记录实际观察到的物品。采样未模拟自然刷怪、其他事件取消、抢夺或特殊武器加成。拆解及装配都需要义体工作台，拆解按配方概率产出专属蓝图，装配匹配目标物品。扫描仪需要原义体和纸，默认蓝图概率 50%。改造凋灵单独采样 512 次，掉落路径要求 3 个改造凋灵骷髅头和 4 个召唤基座方块。按非和平难度估计，未模拟战斗和蓝图消耗。
- AE2 19.2.20 从陨石结构追踪石英块和母岩晶簇，后者需要生长空间和随机刻，沿用结构探索口径及采掘工具检查。仅生成无瑕母岩时不再计入石英块。默认转化需要水，显式爆炸等其他条件不套用水转化规则。读取奇点模式的实际阈值，组件容量按字节数乘 8 计算。用圆石作为可投入物示例。可达性只验证来源存在，不保证已经积累足够的物品。
- 匠魂旅者装备在工作台配方管理器试配，读取实际匹配 ID 及组装结果。只开放已验证的具体材料组合。未匹配的试配和未覆盖的模板保持待核实。报告列出材料模板中缺失的普通输入标签。TEST-0.2.2 的旅者靴子和胸甲引用空标签 `c:string`，临时服只给此标签加入原版线后两项试配通过。测试用标签没有加入整合包或常规检查。详情见「检查报告 → 世界与交互 → 特殊来源」及 `interaction_probe.json`。

## 机器配方、动态材料和无原料来源

- MMCR 省略 `io` 时按输入处理，倍率检查与多方块流体输入仓使用同一规则。流体数量取外层 `amount`。只发电或只消耗能量的配方不能计算物品往返倍率。
- 匠魂工具组装读取 `tinkering/tool_definitions` 的 `part_stats`，再应用 `parts_override` 和 `extra_requirements`。相同部件占多个槽，属性权重不改变用量。内置旧快照使用 TEST-0.2.2 的 `profiles/ubnh/data/tool_parts.json`。设备按槽位估计，三槽以内且非板甲可用工匠站或砧，其余要求砧。材料品质和设备限制仍需游戏内核实。
- 匠魂材料合成的服务端记录仅有空对象时，运行时图只补充同 ID、同类型的静态有序或无序模板。原始快照和对账差异保留。模板 ID 列在 `graphSource.materialTemplates`。尚不能证明材料属性匹配的配方保留在图中，排除在路径和旁路推导之外。
- 在「检查报告 → 解析覆盖 → 无原料配方」查看分类。分类在添加机器和多方块条件后排除设备槽，只统计没有原料槽的配方。虚空采矿要求已建造结构且配方仅消耗能量，尚未模拟供电能力。矿脉、杂交、世界交互和未解析的浇铸条件均保留待核对。详见 `normalization_coverage.json` 中的 `zeroInputDecisions`。
- Unbound 电解的 `items` 作为同一槽的候选物品，按四档电解机任选其一估计。只评估物品产出，未把设备内部水量和氧气当作可提取流体。

### Ender IO 火焰合成

`config.json` 中的 `fireSurfaces` 记录能够找到的原地底块。只有配方的维度与底块同时匹配才创建对应的 `@surface/` 节点。玩家需先抵达该维度，再取得打火石、火焰弹或火水桶之一。基岩无需采集。图中显示每种产物的数量范围、独立概率和底块变化。烧完后生成的圆石仍是世界方块，不直接计入背包。

当前版本按 Ender IO 8.2.14 的普通火焰和火水随机刻两种触发方式建模，未推算自然引燃、实际燃烧时长或单位时间产量。普通火焰的最低时长由 `fireMinAge` 配置决定，默认 260 tick。

## 数量告警

在配方图的「检查报告 → 配方对账 → 数量告警」查看声明值、计算值和核对状态。原始导出和内容差异保留声明值。静态图和倍率检查按 Minecraft 1.21.1 的切石结果栈、沉浸工程粉碎机的普通物品副产、Mekanism 灌注物品输入规则取值。原版无序合成中的 `neoforge:components` 谓词按每个数组元素一格计算，重复的原料槽仍分别保留。带 `basePredicate` 的有数量副产仍按原数量计算。逐刻消耗的灌注配方不推断整次用量。

在 `machines.json` 的 `firstMachineProbes` 中将首件物品 ID 映射到要比较的 MBD2 配方类型列表，并把物品加入 `config.json` 的 `startupProbes`。每种类型须在 `machinesByType` 中对应一台单方块机器。探针从给定类型的确定性单产物配方构造输入，每条最多取 8 个组合，按机器与输入去重。仅支持普通物品、单流体槽及每刻能耗。在隔离机器中运行最多 1200 tick，不注入上次配方缓存。实测只供诊断，不自动新增图边或豁免门禁。

UBNH 临时服务端使用 `--conflicts` 指定静态采集目录时，同时按静态模板生成配方实测用例。`interaction_probe.json` 的 `codecSnapshot` 是同次运行导出文件原始字节的 SHA-256。重放时将两份文件放在同一目录，保留原始编码和换行。对账忽略摘要不符或 ID 重复的实测数据并记录 `probeWarning`。运行时建图遇到快照与报告或交互文件摘要不一致会停止，以免混用不同运行的数据。旧文件缺少摘要时保留旧版交互流程，不补认配方试配结果。状态含义见 [AI 排查指南](ai.md#核对服务端差异)。

`runtime_diff.json` 中的 `quantityWarnings[].verified` 为 true 表示按计算值归一化后整条配方与同 ID 快照一致，false 表示仍有差异，null 表示没有可核对的快照。服务端图始终使用快照本身。野葱的品红色染料保底 1 个，另有 20% 概率再产 1 个，倍率检查按期望值 1.2 计算。

## 检查流程

1. `collect.py` 依次合并 jar、数据包与脚本，输出带来源信息的配方集。采集器按 `META-INF/jarjar/metadata.json` 的声明向下读取最多四层内嵌 JAR，保留完整来源路径。同 ID 配方优先使用外层定义。多版本依赖的最终选择仍需服务端对账。
2. `mobdrops.py` 归一化配方并展开标签。覆盖率按具有可解析产出的原始配方 ID 统计。双向配方拆分后单独统计变体数。无法识别的记录、没有产出的记录及空产出标签均列在覆盖报告中。识别产出不保证所有输入均已识别。
3. 建立资源到生产配方、消费槽位的双向索引。槽内候选满足一个即可，配方的所有槽都满足才能生成产出。实体加工的产出单列为生物来源。
4. 前向传播时，每个新可达资源仅通知消费它的槽位，每个槽只计一次。每阶段队列清空后再加入下一批来源。`excludeSources` 可排除自动推定的普通无配方根。
5. 输出可达性、缺口及待确认来源。待确认清单只统计选定可行路线实际使用的外部根节点，排除显式来源和已全部忽略的掉落物。不可达目标的候选缺口单独列出。

Ender IO 8.2.14-beta 会把脚本处理后剩余的熔炉配方派生为合金炉配方。静态图使用 `generated` 标识这层数据，通过 `derivedFrom` 追溯熔炉配方。更换模组版本后需重新核对派生规则。

常规图和掉落模拟会检查有维度证据的生物来源。Unbound 的生物归属由内嵌 `assets/unbound/creatures.json` 和维度定义核对，火箭舱室需求按 `unbound_multiblock_jei_info.js` 配置。舱室是已建模的必要条件，完整火箭结构、燃料、特殊召唤条件仍需核实。缺少维度证据的来源仍按宽松假设处理。

## 分层模型（低 → 高，高优先级覆盖低优先级）

| 层 | 来源 | 说明 |
| --- | --- | --- |
| 原版 | Minecraft 1.21.1 客户端 data/minecraft/recipe | profiles/ubnh/data/vanilla_recipes.json.gz，先于模组加载，同样接受脚本删除与替换 |
| NeoForge | 21.1.267 universal.jar 中的原版配方覆盖 | 离线使用 `profiles/ubnh/data/neoforge_recipes.json.gz`。服务端 CI 直接读取已安装的 JAR |
| L0 | mod jar `data/<ns>/recipe/**.json`、`tags/{item,fluid}/**`、`tags/mekanism/chemical/**`、实体战利品表 `loot_table/{entities,entity}/**` | 第三方模组数据包；平时发布包不带 mod，故以快照 `profiles/ubnh/data/l0_jar_corpus.json.gz` 入库 |
| L1 | `kubejs/data/<ns>/recipe/**.json` + `tags/**` + `loot_table/**` | 数据包层：同 id 覆盖 L0 |
| L2 | `kubejs/startup_scripts`（定义 `global.*` 的桥脚本）+ `kubejs/server_scripts/**.js` | 在 Node vm 沙箱里按 KubeJS 7 语义执行，应用 remove / 新增 / replaceInput / forEachRecipe / 标签操作 |

Supplementaries 4.1.4 与 Moonlight 3.8.3 的路牌和炮艇在 L0 后按橡木模板派生。木种依据木板、告示牌和船的产出 ID 推断，遇到同名木种按命名空间排序，后者覆盖前者。数据包和脚本可以继续覆盖或删除这些配方。图谱和产出倍率检查会把模板里的橡木原料换成对应木种。

不同平台的 JAR 文件名按相同规则排序。压板机的编号由遍历顺序决定，对账只在同一机型、同一批编号的配方内容能完整一一对应时，才将编号互换单列到 `runtime_diff.json` 的 `renumbered`。原始 ID 仍保留在图里。

`profiles/ubnh/data/tag_order.json` 记录已核实的服务器银锭、青铜锭和钢锭标签顺序，供脚本 `Ingredient.getFirst()` 选择产物。仅当来源 JAR 文件名、成员集合均匹配且没有同名 KubeJS 数据包覆盖时使用，后续标签事件仍生效。升级模组时应复核首项。

可选标签成员（`required: false`）在扫描完全部模组后按命名空间过滤，显式必需项和对其他标签的引用保留。加载条件支持嵌套的 AND、OR、NOT，未知条件保留待核对。Supplementaries 4.1.4 的 `flax`、`lumisene`、`rich_soil_planter` 按当前发布包启用的配置处理，修改模组配置后需重新核对。

MekanismElements 的无限矿石再处理配方支持按 ID 或类型删除。服务端的 KubeJS 产物过滤器没有匹配到这种自定义配方，静态沙盒按相同行为处理。图中同时要求脏粉、海水化学品和再处理机器。

更新 NeoForge 快照可运行 `python ci.py run collect --neoforge 你的universal.jar --write-neoforge profiles/ubnh/data/neoforge_recipes.json.gz`。

L2 沙箱语义对齐 KubeJS `2101.7.2`（已用 `javap` 核对 `RecipesKubeEvent` / `KubeRecipe`）：

- 原始配方（原版+L0+L1）先进入 `original` 表；`event.remove` / `forEachRecipe` **只作用于 original 表**，看不到本次新增的配方（与 KubeJS 的 `recipeStream` 一致）；
- `event.custom(...).id(x)` / `shaped` / `shapeless` / `smelting` / `blasting` 新增进 `added` 表，同 id 覆盖；未写 `.id()` 的按 JSON 哈希生成稳定自动 id（`kubejs:custom/auto_<sha1>`，标记 `auto_id: true`）；
- `ServerEvents.tags` 先于 `ServerEvents.recipes` 执行，标签表实时更新（`Ingredient.of('#tag').getFirst()` 能读到）；
- 最终生效 = `original`（未删、含 replaceInput 修改）+ `added`（同 id 覆盖）。

原版配方底表和模组快照分别保存。刷新原版配方可运行 python tools/recipe-graph/ci.py run collect --client <1.21.1客户端.jar> --write-vanilla tools/recipe-graph/profiles/ubnh/data/vanilla_recipes.json.gz。常规运行直接读取底表。工作台使用四块木板，图中数量按有序合成图案的符号出现次数计算。逆向拆解的概率产出单独显示，存在产出不代表每次都能获得。

## 标签（矿辞）处理

优先级从低到高：`profiles/ubnh/data/vanilla_tags.json`（原版底表，从 Minecraft 1.21.1 服务端原始数据提取）→ L0 jar（同标签多来源**取并集**，`replace` 清空重来、`remove` 剔除）→ L1 kubejs/data → L2 `ServerEvents.tags('item'/'fluid')` 的 add/remove。
`profiles/ubnh/data/registry_facts.json` 记录服务端 `registeredItems` 核实的缺失物品及锦致装饰动态木制品。仅当模组 ID 和 JAR 文件名清单的 SHA-256 匹配时，才用于过滤物品存在条件、排除无效标签成员和展开路牌、炮艇标签。换包或改注册配置后应重新核实，同名 JAR 的内容变动无法仅靠清单识别。脚本添加的未注册成员可在 `out/harness_result.json` 的 `tagOps[].skipped` 查看。

1.21.1 忽略旧的 `tags/items` 和 `tags/fluids` 目录。标签的 `remove` 在展开嵌套引用后按层执行，高优先级可以重新添加成员。旧版内置快照缺失的九组移除操作从发布包提取，保存在 `profiles/ubnh/data/l0_tag_removals.json`。新版快照直接保留操作。

最终展开（嵌套 `#tag` 递归、防环）写入 `out/tags_final.json`（`{item, fluid, chemical}`）并嵌入 `out/ubnh_recipes.json` 的 `tags`。

- 槽位语义：标签 = 候选集合（OR），**任一成员可达即算满足**；标签产出展开成全部成员；解析不到/为空的标签进报告「未解析标签」（这类配方在游戏里也拿不到该原料，是矿辞缺口）。
- 化学品标签：Mekanism 等放在 `data/<ns>/tags/mekanism/chemical/<name>.json`，标签 id 为 `<ns>:<name>`（如 `mekanism:water_vapor`），单独作为 `chemical` 类展开。

## 生物掉落物依赖表

- `collect.py` 扫实体战利品表（jar 151 张 + kubejs/data 2 张）并叠加内置原版表 `profiles/ubnh/data/vanilla_mob_drops.json`（从本机 1.21.4 客户端 jar 的 `loot_table/entities` 提取、剔除 1.21.4 新增的 creaking，另补 wither 的代码掉落），产出 `out/mob_drops.json`（`{entities: 生物→[掉落物], items: 掉落物→[生物]}`）。
- `mobdrops.py` 读配方集 + 掉落物表 + `config.json`：
  - 依次加入显式来源、无配方的普通资源、所有生物均已忽略的掉落物、其余生物掉落物。每阶段推导到没有新产物为止，保留首次可达的配方和原料。掉落物也可以启动循环配方。
  - 每个可达目标只列一条可行路线。若有多种掉落物可选，报告中的具体物品可能替换，不能据此断言每种都必需。严格可达只使用第一阶段，宽松可达允许全部阶段。
  - 不可达目标单列缺失标签、循环和截断信息，JSON 的 blockers[].path 按目标到原料列出配方 ID。诊断受候选数量、深度和节点预算限制，不影响可达性计算。
  - 掉落表优先使用 --mob-drops 指定文件，其次使用导出内嵌表，最后查找输入文件同目录的 mob_drops.json。
  - `modernfoundry:entity_melting`（按实体熔炼，`entity: {type|tag}`）与 `modernfoundry:severing`（从生物身上取部件）按**生物来源**计入（产出不再当作零输入白给，叶子会指向对应生物）；
  - `mekanism:rotary` 同时写正逆两向，拆成「化学→流体」「流体→化学」两条单向配方，避免把液体和化学品互锁成自环。
- 忽略规则在 `config.json` 的 `ignoreMobDrops`：

```json
"ignoreMobDrops": [
  { "mob": "minecraft:zombie", "item": "minecraft:rotten_flesh", "reason": "已确认可接受" },
  { "mob": "minecraft:blaze" },
  { "item": "modernfoundry:*-head", "mob": "minecraft:*" }
]
```

  `mob` / `item` 缺省表示任意；值可为精确 id、`*`、`ns:*` 或数组；被忽略的 (生物, 掉落物) 从「待确认」表移除、列入「已忽略」。
- `python ci.py run mobdrops --strict`：只要还有未忽略的生物掉落物依赖就退出码 2（CI 用它卡口，强制逐条确认/忽略）。

## 用法

```bash
# 日常 / CI：用已入库的 L0 快照 + 仓库 kubejs/（需要 Python 3.11 或 3.12、Node.js 22）
python tools/recipe-graph/ci.py run collect
python tools/recipe-graph/ci.py run mobdrops

# 本地更新 L0 快照（换了 mod 版本时）：--mods 可给 mods 目录，也可直接给整合包 zip
python tools/recipe-graph/ci.py run collect --mods <整合包.zip 或 mods目录> --write-l0 tools/recipe-graph/profiles/ubnh/data/l0_jar_corpus.json.gz

# 回归测试及可选的不可达检查（退出码 3，若同时触发 --strict 则优先返回 2）
python tools/recipe-graph/ci.py test -p test_mobdrops.py
python tools/recipe-graph/ci.py run mobdrops --fail-unreachable

# 其它入口
python tools/recipe-graph/ci.py run mobdrops --targets "minecraft:ender_pearl,modernfoundry:blaze_head" --strict
node tools/recipe-graph/legacy/analyze.mjs --input tools/recipe-graph/out/ubnh_recipes.json   # 通用链路分析（并行版，见下）
```

> 不给 `--mods` 时读取 `profiles/ubnh/data/l0_jar_corpus.json.gz`。

## 禁用掉落与机器前置模拟

先运行 collect.py 和 mobdrops.py 生成当前的 out/recipe_graph.json。模拟独立读取该图，不改游戏脚本和常规检查结果。

    python tools/recipe-graph/ci.py run simulate
    python tools/recipe-graph/ci.py run simulate --no-salvage --out tools/recipe-graph/out/no_salvage
    python tools/recipe-graph/ci.py run simulate --disable "*=minecraft:iron_ingot" --out tools/recipe-graph/out/no_iron_drops

默认配置 iron_scenario.json 可用 --scenario 替换。--disable 可重复使用，覆盖配置中的 disableDrops，按生物和物品同时匹配，支持 *。ignoreMobDrops 只影响常规报告的确认状态。模拟按实际来源重算，禁用后不会把缺少来源的物品自动补回。

- earlySources 是开局假设，默认从主世界空手开始，粗铁和熔炉都需推导。earlyMobs 和 earlyTypes 限制开局生物与配方。全部阶段加入 lateSources、所有生物和其余配方。模拟独立于 config.json 的来源设置。
- machinesByType 与 machinesByRecipe 的前置条件累加。每项必须满足，内层数组任选一个，通配符只在有生产配方的资源中展开。前置只检查能否建造，不扣除材料。未配置机器的非零输入配方仍按原料判断。未配置前置的零输入配方默认跳过，allowZeroInputTypes 可放行。
- simulation.md 和 simulation.json 列出两阶段对照、失去可达性的资源 lost、仅失去开局路线的 delayed、目标路径和机器槽。withoutMobs 额外禁用所有已登记的生物来源。零损失只表示仍有途径，无法衡量产量和难度。按静态生成配置与原版工具等级判断，未模拟燃料、供电和具体种子的实际区块。

## FTB Quests 与工艺旁路

先运行 collect.py 和 mobdrops.py。有 config/ftbquests/quests/chapters 时直接读取仓库任务，否则使用 profiles/ubnh/data/quests.json（TEST-0.2.3 快照）。以下命令检查任务并导出带任务的页面。已有掉落模拟结果时，可以在第二行追加 --simulation tools/recipe-graph/out/simulation.json。

    python tools/recipe-graph/ci.py run quest_check
    python tools/recipe-graph/ci.py run visualize --quests tools/recipe-graph/out/quest_report.json

传入 --quests 指定 quests 目录、整合包 zip 或快照 JSON。更新快照用 python tools/recipe-graph/ci.py run quests <整合包.zip>。支持本包的 SNBT 章节、中文标题、依赖、物品任务、简单 item_tag 过滤器和物品奖励。复杂过滤器、任务依赖的逻辑组合和非物品任务未做求解，物品奖励只展示。

点击目录里的「任务图」打开任务依赖图，或在页面地址末尾加 `#quests`。任务图保留 FTB Quests 章节顺序和坐标。箭头从前置指向后续，蓝色表示前置，绿色表示后续，橙点表示旁路线索。点击任务查看要求和奖励，点击物品原地展开来源。标签可先筛选成员，选择「在图中定位」才会切换到配方图。任务物品的可达性来自常规图，不代表玩家已经完成任务。

「全章」缩放到整个章节，「居中」返回当前任务，「只看关联」将直接前置和后续排在当前任务两边，也可显示跨章依赖。支持拖动、滚轮缩放、桌面小地图定位和键入物品名或任务 ID 搜索。使用旧版快照时若坐标缺失，请重新运行 quests.py。右上角的「旁路检查」可打开任务规则和配方路径。

out/quest_report.md 和 .json 记录检查结果。全部任务检查依赖环、缺失前置和配方覆盖。采集物、原版物品也可能没有配方。

在 quest_rules.json 添加场景。quest 指向目标任务，before 指定其前置任务 ID（默认直接前置），禁止获得这些任务要求的物品。sources 列出假定已经取得的资源，types 允许的配方类型支持 *。可使用 machinesByType、machinesByRecipe 附加设备条件，blockedItems 和 excludeRecipes 追加禁止物品与排除配方。alsoCheck 支持 #标签，用于查找可替代主线材料的其他物品。求解不自动补充无配方来源。每个场景也会扫描其他任务，列出能制作物品但缺少直接前置物品的线索。

钢的两种场景假设已取得钢碎片。TEST-0.2.2 匠魂 jar 的 blocks/steel_cluster 战利品表中有钢碎片，entities/sky_slime 表中有带 metal 标记的条件掉落。实际生成与开局可采性需另行验证。浇铸场景另假定已有设备和铸模。标签产出按所有候选展开，具体得到哪种钢锭需要游戏验证。检查仅判断资源存在，不验证数量、温度、组件、任务是否可提交。--strict 在规则命中或任务关系异常时返回 4，CI 默认仅报告。

采集器仅从 mods 声明读取模组 ID，out/inactive_recipes.json 记录顶层 neoforge:mod_loaded 条件不满足的配方。嵌套条件和其他加载条件未完整模拟。

## 配方冲突

打开「任务图 → 异常检查 → 配方冲突」。可搜索双方产物、配方 ID、示例输入 ID 或机器类型。展开后显示能同时匹配的输入和两个产物。点击任一产物查看对应配方。空位用 — 标记。无序配方的重复输入按槽位保留。

- 扫描最终有效配方。工作台有序合成裁掉外围空白，允许水平镜像，保留内部空格。无序配方与有序配方交叉比较，通过一对一槽位匹配处理重叠标签和重复原料。
- 熔炉、高炉、烟熏炉、营火、锻造升级分别检查。Mekanism 粉碎、富集和冶炼各自比较，投入达到双方要求的最大数量时才可能同时匹配。切石机允许玩家选产物，未计入。
- 同域、同输入规则和数量但结果不同，归入完全相同。其余能构造共同输入且结果或消耗量不同的配方归入部分重叠。相同消耗及产物的重复配方不计。检测不预测优先级、自动化选取和配方切换模组的行为。
- `audit_report.json` 的 `conflicts` 保存覆盖数、已支持类型中无法解析的数量、白名单过滤后统计和阻断 ID。未支持的配方类型、空标签、动态产物、组件结果和未知谓词不参与匹配。通过 `active` 或 `ignored` 中的 `kind=conflict` 查看明细。AI 可用 `diagnose item` 查任一产物，再用 `diagnose audit` 查检查 ID。
- 在 `audit_config.json` 设置 `conflicts.failOn`。默认 `none` 不附加阻断策略，统一基线仍检查服务端新确认的冲突。`exact` 阻断完全相同，`all` 也阻断部分重叠。由 CI 的 `cycle_gate` 步骤统一执行。使用现有白名单的检查 ID 仅忽略一对冲突，配方 ID 通配规则可能同时忽略多对。白名单不改变图上的可达性。

配方绕行的 `questCoverage` 按任务和被排除的前置分别汇总。标签任一成员可满足一项要求。来源待核实的路线不能为其他目标作证。`missing` 列出未找到路线的要求，`uncertain` 列出有路线但证据不足的要求，`components` 和 `quantities` 分别列出待核实的组件和多件需求。存在这些缺口的路线归入待核对。

### 整项库存试算

展开路线的「整项库存试算」查看各目标共用的库存。`questCoverage.inventory` 和直接交易的 `afterPurchases.inventory` 保存试算结果。按需求向上取整制作批次，扣除原料，保留余料和确定返还的模具。设备与标记为工具的物品只预留一次。采集按需取得的资源数计，不估算破坏方块数。

- `initial` 为同一交易样本付款后仍持有的购买物。`shortage` 为当前样本库存缺口，`missing` 为连来源都没有的目标及数量。
- `external` 为需另备的材料，`retained` 为预留的工具和设备，`batches` 为制作批次。`remaining` 假定缺口已补齐。`unknown` 中的步骤没有可靠用量，其投入未计入合计。
- 试算按选中的路线和标签成员为任务目标同时备货，不搜索最优材料组合，不计耐久、能耗或世界储量。库存不足仅适用于该样本和路线。试算不改变 CI 阻断规则。

### 生物掉落、遗迹与动态材料用量

- `inventory.drops` 保留单次选中掉落条目时的基础数量区间及原始条件。排除抢夺、时运和爆炸，不把掉落上限换算成必需击杀数。多次抽取、嵌套战利品表和不支持的函数不推断总产量。KubeJS 数据覆盖同名表时同时替换数量证据。使用 `python -m recipe_graph.sources.loot_counts <客户端.jar>` 刷新原版快照。
- `inventory.salvage` 按无时运时已确认的每方块产量向上取整，保留维度和工具前置。生成频率、可拆数量与等待生长时间仍需核实。
- 匠魂部件按选中材料分别折算。物品按 `ceil(cost × needed / value)` 估算单批用量，流体按 `item_cost × amount` 计算 mB。多次使用的铸模只预留一次。材料折余没有计入库存，标签结果只试算选择的一个成员。相同物品命中冲突用量时保留未知。AI 的 `recipe` 查询通过 `countByInput` 返回分页用量，`item` 查询的 `dropCounts` 返回掉落条目。

### 任务交易检查

`stats.indirectTrades` 和 AI 查询 `indirectTrades` 列出交易后新增的后续任务物品与设备。每次只试算一名村民的一组实购记录，排除相同的前置，对照交易前后可达集。工作站、村庄和起始库存必须在购买前有来源。页面可按「间接路线」筛选。种类可达的路线保留供复核，请结合库存缺口判断。任务实际解锁仍需验证。

在「任务图 → 异常检查 → 交易」按商人、物品或职业工作站筛选。任务详情中的「核对交易前置」只看本任务。在运行时报告 `audit_report.json` 的 `stats.tradeChecks` 查看明细。AI 查询 `quest` 或 `item` 时，`tradeChecks` 返回对应的分页结果。

检查逐条匹配交易产物与任务目标（含标签成员）。从已配置的基础来源出发，同时排除目标和直接前置的物品及维度，重新求解工作站与两种付款物品。更早的任务记录不能直接证明持有某件物品。村民工作站取自服务端职业兴趣点。村庄需要在可进入维度中有连接到无业村民模板的结构池。流浪商人检查主世界入口和两项生成规则，交易池编号不参与等级计算。

升级试算只用同一职业、同一村民类型、当前等级已解锁且能支付的报价，按单次经验较高的交易逐级累计。总投入包含升级和购买一次的基础费用，假设可补货，不扣减升级时收到的物品。不会把其他交易的出售物当成免费资源。随机报价能否同时出现、实际职业分配、库存量、折扣、物品组件和村庄实际生成仍需游戏内核实。

- **可能绕行**表示放回直接前置后可按常规路线取得目标，排除前置后只推导出交易所需条件，未找到独立的非交易路线。
- **单项可买够**表示临时村民连续交易取得任务要求数量，但把这些购买结果加入独立试算后，仍有其他任务要求缺少来源。查看 `afterPurchases.missing`。本次试算持续排除直接前置物品，不能据此排除其他任务顺序或未采集来源。
- **前置关联未证实**表示交易条件可推导，但没有证据说明常规路线需要该前置。例如标签中还有可取得的替代品时，`alternative` 记录排除前置后仍可用的途径。
- **条件未满足**表示当前图缺少工作站、商人、升级或付款证据。不能据此断言游戏里无法交易。

检查仅覆盖直接出售任务物品的样本。不会把能买到单个物品当作完成整个任务，也不改变主图可达性、白名单或 CI 门禁。

#### 同一村民连续购买

UBNH 在临时服务端为机械师测试两条升级路径，各取样 128 名沙漠村民。测试设置初始职业和类型，调用实际交易扣款、经验和升级计时逻辑，升级后保留同一村民的随机报价和剩余次数。不会强制添加指定报价或补货。测试使用合成的付款栈，未执行玩家界面操作、职业分配或背包采集。报价组合与运行有关，命中数不代表游戏概率。

在 `stats.tradeTrials` 查看各批次到达各等级的人数和一次连续购齐整组物品的记录。在 `stats.tradeChecks[].proofs` 查看单项目标实购明细。起始库存按收支顺序累计每种物品的最大缺口，只抵扣先前已经收到的物品。该值只适用于记录的路径。单项试算可引用不同村民，整组实购单独记录于 `interaction_probe.json` 的 `trades.trials[].bundle`。

`stats.tradeMaterials` 是铁镐调用指定矿石掉落表的样本。铜锭按实际匹配的单份熔炼产量折算。未测试破坏事件、燃料消耗、矿脉密度、实际探索距离或采集用时。钢锭标签可能对应多种实际产物，因此另测试以绿宝石购买钢制零件来升级的路径。

### 首件风险检查

判定方块掉落能否提供第一件物品时，服务端会记录战利品表绑定的方块、对应物品和引用它的其他表（`loot.owners`）。只有方块和物品 ID 都与目标一致、独占该表且没有父表时，才进一步检查世界生成。若采掘图没有生成位置，结构模板和已扫描的生成配置也没有引用该方块，就从候选战利品中排除该表。玩家先放下方块再挖回，无法解释第一件从哪里来。

在 `conflictImpact.firstSource.items` 下查看各物品的 `evidence.selfDrops`。其中 `excluded` 只针对单张表，`placement.locations` 记录已建模的位置，`placement.references` 记录仍需核实的引用。其他箱子、共用表和任务奖励仍独立参与判断。旧快照缺少绑定或生成扫描时保留掉落线索。代码动态放置、交易等来源可能未覆盖，高风险仍需游戏内复核。

在「任务图 → 异常检查 → 配方冲突」按首件风险展开物品，点击名称进入配方图，点击「查看关联冲突」筛选相关配方。报告只计入未被白名单忽略、输入完全重叠且有运行时选方或加工证据的配方。产物按资源 ID 去重。未取样、部分重叠和下游连带损失仍在原有报告中查看。

服务端读取当前交易规则下村民和流浪商人的注册表，包含模组通过同一接口注入的职业和报价。临时村民按职业、等级和村民类型取样，流浪商人按交易池使用三个固定种子。记录基础价格、第二种付款物品、产物及数量。为避免触发世界结构搜索，跳过原版探险地图工厂。随机产物、独立商店、后续事件改价及组件差异未穷举。

首件检查只考虑出售目标且付款不含目标的报价。命中后保留为待核实线索，仍需确认能否找到商人、解锁等级并取得付款物品。旧快照缺少交易数据、工厂调用失败或任一类商人没有有效报价时，失去来源的产物保留为待核实。交易不会自动增加可达资源。查看 `interaction_probe.json` 的 `trades` 获取完整取样，查看 `firstSource.tradeCoverage` 获取覆盖统计。AI 的 `item` 查询通过 `tradeOffers` 分页展示所有出售该物品的报价，包含需要预先持有该物品的交易。

服务端从静态候选自动收集物品产物，检查战利品、标签与任务直接物品奖励。流体、化学品及无法确定具体 ID 的标签产物不能据此确认为高风险。独立试算移除实测未选中的配方，保留在其他有效样本中胜出的配方。模拟缓存或直接向输出仓写入产物不能证明能获得第一件。

- **高风险**要求产物原本可达，试算后失去来源，全部有效生产配方均已覆盖，且没有未穷举的替代原料或机器。奖励、战利品和已测试的交互也不能提供来源线索。工作台需要原版合成器选择同一配方。MBD2 需要空仓和反序投料复现实物产出，界面与六面接口均不接受目标物品，且不依赖临时多方块接口。
- **待核实**表示存在其他生产配方、替代原料、奖励或掉落线索，或证据不足。仅有 MMCR 收支计划、Mekanism 匹配记录时不升级为高风险。
- **试算仍可达**表示排除未选中配方后，现有图仍能推出该物品。路线可能包含探索假设。

`audit_report.json` 中的 `conflictImpact.firstSource` 提供分组计数、排除的配方、关联冲突 ID、任务和判定依据。AI 的 `item` 与摘要查询通过 `firstSourceRisk` 返回详情或计数。旧快照没有自动采集的战利品证据时需重新启动临时服务端。该检查仅报告风险，不改变主图、白名单、既有冲突门禁或基线。未覆盖的交易、动态脚本和玩家自定义操作仍需核实。

### 多方块和匠魂冲突检查

在「任务图 → 异常检查 → 配方冲突」按加工类型筛选。A 和 B 两列表示各自所需数量。流体以 mB 显示，物品和化学品区分资源 ID。产物列表包含副产物。模组扩展随模组清单加载，升级后要重新采集，旧图不包含新增扩展。

- MMCR 按 `recipe_pool` 分组，缺省 `io` 视作输入。流体量读取外层 `amount`，配置中退役的配方池不参与比较。
- MBD2 按序列化内容中的机器类型分组。识别物品、流体、化学品及不消耗的催化剂，记录优先级和每刻耗电。不同 HTR 等级分开检查。未知条件、逐刻消耗的物质、概率消耗、概率产物和纯发电配方跳过。
- Modern Foundry 的浇铸盆与浇铸台分别检查，区分消耗模具和保留模具。普通熔炼与矿石熔炼共享匹配域，记录温度和基础产量。合金配方保留流体催化剂。标签有多个候选的产物保留标签。未展开工具材料组件、耐久度和动态浇铸结果。
- 相同条件和相同输入集合记为完全重叠。数量、候选材料或设备参数不同时，只提示部分重叠。只比较合并同类需求后可一一匹配的输入，未模拟多余输入、总线分仓、装置容量或配方锁定。旧快照没有机器实测数据时显示 `UNVERIFIED`。
- 对完全重叠的普通物品输入，MMCR 按独立控制器单次加工取样，跳过指定宿主的配方，使用临时物品总线、空输出仓和充足供电，调用 `CraftingContext.planStartResult()` 逐条检查配方池，再用 `RecipeSearchTask.forPlanningValues()` 搜索通过的配方。MBD2 还支持流体，调用 `RecipeLookup.candidates()` 后按索引顺序测试服务端原料、数量和供电。输入匹配阶段不模拟机器脚本、缓存、升级、布局和最终产出。部分重叠、保留催化剂、化学品、HTR 等级和匠魂暂不取样。
- 同一机器、原料、数量和耗电组合只取样一次。两条配方都匹配时标记 `MATCHED`，在 `probe.matches` 记录全部匹配 ID，在 `probe.first` 记录整池搜索结果或索引中首个匹配项，可能是第三条配方。该状态不触发默认匹配冲突门禁，不影响原有的默认匹配试算。缺失、重复、异常和未同时匹配的样本保留 `UNVERIFIED`。
- 服务端额外在 `probe.execution` 记录加工实验。MMCR 在临时总线上提交单次输入和输出计划，不运行整机时钟。MBD2 按 `machinesByType` 中唯一的设备创建独立方块实体，使用模组自身的选方和加工逻辑，最多运行 1200 tick。化学反应器按 `probePorts` 接入临时能源和流体接口，未验证结构成型。单样本匹配超过 32 条时跳过加工。
- `cold` 表示空仓结果。`cache` 是人为设定上次配方的对照实验，不能证明玩家可锁定。另用全新机器直接向内部库存写入每槽一份目标物品或向输出罐写入 1 mB，扣除预放量后核对产物和数量。成功切换记入 `seeded`，在同一台 MBD2 机器清空输出后重新投料仍成功记入 `repeat`。能否手动放入、首件如何取得和重启后是否保留均需另查。
- `conflictImpact.coldStart` 单独试算所有已测机器只使用空仓选中配方时失去来源的资源。保留在其他空仓样本中胜出的配方。该假设不覆盖其他投入组合、样板和外部自动化，不改变主图、默认冲突判定或 CI 基线。
- 在「配方冲突 → 机器空仓试算」展开首件证据。MBD2 多原料样本额外反序装入空机器，物品输出槽读取界面输入权限，并对六面配置分别调用物品接口模拟插入。界面权限来自服务端机器定义，未模拟客户端点击。内部写入成功不能证明玩家可预放。
- UBNH 对四种 LV 输入口检查直接任务奖励、战利品表物品及标签。在临时世界对相应输出口测试复合扳手、钛扳手和默认状态配置器的站立与潜行右键，再用复合扳手拆除并记录掉落。缺失和失败样本不当成阴性结果。交易、自定义脚本和其他工具模式仍可能提供额外来源。
- `conflictImpact.coldStart.firstSources` 保存按物品 ID 分组的记录。AI 查询 `item` 可读 `coldStartLoss` 和 `firstSourceEvidence`。缺少记录时为 null，`reachable` 仍表示常规图的可达性。
- `audit_report.json` 的 `conflicts.extensions` 记录各扩展解析条数，`conflicts.skipped` 按类型记录已识别但跳过的条数。每条候选的 `process` 保存两侧数量、角色、全部产物和设备条件。检查 ID 也包含这些信息。

### 服务端默认匹配与独立试算

Docker 和 GitHub Actions 先用同批模组静态采集，再启动临时服务端。手动执行时给 `ci_server` 启动命令加 `--conflicts <静态导出目录>`。工具只在临时实例的交互探针中嵌入最多 512 组不同的输入，不注册、删除或替换游戏配方，不调整顺序。相同摆法可验证多个冲突对。工作台调用原版匹配和组装方法。Mekanism 粉碎使用输入缓存查询和结果栈，不模拟工厂运行、已有缓存或输出槽限制。

在运行时图谱的「任务图 → 异常检查 → 配方冲突」查看默认选择。原版合成器额外调用 `CrafterBlock.getPotentialResults`。若检测到 Polymorph，工作台样本降为待核实，不推断玩家一定能切换。未验证其他模组的自动化机器。原始样本见 `interaction_probe.json` 的 `conflicts`。只在两条配方均匹配、默认结果属于其中一条且产物及数量一致时采信。完全重叠的样本标为 `CONFIRMED`，部分重叠标为 `PARTIAL`。缺失、第三条被选中、未支持类型和异常为 `UNVERIFIED`。默认选择只描述当前样本，不证明玩家无法切换配方，也不代表所有标签成员都已实测。

`audit_report.json` 中的 `conflictImpact` 是单独的假设分析。它先复算并核对原图，再假设完全重叠中从未在样本里被选中的配方均不可使用，重算资源、任务物品条件、机器、维度和依赖循环组。白名单仅影响告警，试算保留实际观测。循环按成员集合比较，组拆分可能同时显示新增与移出。`channels.manual`、`channels.machine` 和 `channels.crafter` 分别模拟工作台、机器加工和原版合成器的独立影响。原版合成器未计入综合试算，三组损失不能相加。原图、配方、任务和 CI 阻断规则不受试算影响。AI 可查看 `diagnose summary` 的 `simulatedConflictLosses`，再用 `diagnose item` 的 `simulatedConflictLoss` 追溯原路线涉及的配方 ID，通过 `diagnose audit` 对照默认结果。

## 自动检查任务旁路和产量

按上面的顺序生成配方图，再运行 quest_check.py 和带 --quests 的 visualize.py。任务图右上角的「旁路检查」按类别列出候选。展开记录可定位被绕过的任务、查看路径或打开配方。out/audit_report.md 和 out/audit_report.json 可独立阅读，JSON 还包含未参与产量计算的配方类型计数。

### 任务线

检查器逐条读取直接依赖。检查 B 能否提前到 A 之前时，从 audit_config.json 的 progression.sources 出发，禁止取得 A 的物品或进入 A 对应的维度，禁止用 B 的目标自举。第一轮只从基础来源正向推导，第二轮允许借用祖先任务物品寻找线索，但无法从基础来源推导的物品标记为「前置来源未证实」。每个末端配方只保留一条见证路径。

默认从主世界和水开始。原木与沙从地形采集，工作台等还可以来自遗迹。有序配方超过 2×2 或无序配方超过 4 格需要工作台。progression.sourcesAfter 仅用于手动补充工具来源，默认由生成规则和方块掉落表推导。

### 维度和生物掉落

任务自动检查使用 progression.dimensions。每项用 start 表示起始维度，requires 列出进入所需的物品，mobs 列出允许生成的生物。另从 FTB 的 dimension 任务合并直接前置任务中的物品和维度条件。各项都要满足，单个标签内任选一个成员。多维度生成的生物只需能进入其中之一。未知生成地和没有入口的非起始维度不供料。先推导合成和采集，再使用战利品表中的掉落，防止用尚未进入的维度掉落物反向解锁该维度。

默认按主世界、下界、末地、月球建模。下界假定需要黑曜石和打火石，末地假定需要末影之眼，月球假定需要月球火箭并合并任务要求的发射台和着陆支架。这些入口是假设，未模拟浇筑传送门、实际数量、结构、事件和刷新概率。常规图、独立的铁傀儡模拟和专项场景仍按各自来源口径计算。

自动扫描使用 profiles/ubnh/data/spawns.json.gz 快照，运行 quest_check.py 时再覆盖仓库的 kubejs/data。切换整合包版本或更新模组后，在工具目录重建快照并重新运行任务检查和网页导出。

```powershell
python ci.py run spawns --client "1.21.1 客户端.jar" --mods "整合包.zip"
python ci.py run quest_check
python ci.py run visualize --simulation out/simulation.json --quests out/quest_report.json
```

支持原版群系标签、固定群系、多噪声群系列表、月球 radial_rings、群系 spawners 以及 NeoForge 的 add_spawns 和 remove_spawns。维度的 mobs 补充手动来源，excludeMobs 可排除该维度中误匹配的生物。out/spawn_report.json 的 evidence 给出群系和规则来源，unknownMobs 列出没有匹配到配置维度的战利品来源，unresolved 保留未识别规则。未解析结构专属刷新、实体代码、条件加载和全部战利品谓词。lootHints 只提取直接战利品条目共有的玩家击杀和史莱姆尺寸要求。

自动任务检查用 lootSources 区分普通掉落与生物加工。匠魂碧空史莱姆的主世界来源来自 spawn_overworld_slime.json，钢碎片掉落要求尺寸 1。涉及生物掉落的路线进入待核对。

「疑似绕行」要求恢复前置后找到使用该前置的常规路线（首条可达路径或直接依赖该前置的可行末端配方），排除前置后仍有设备已建模、产物明确的路径覆盖目标任务全部物品种类。仅有任务先后关系、部分零件可做、设备未知、概率或标签产物等证据不足的路径会列入 audit_report.json 的 review 和网页「待核对」，不标橙点，也不触发 --strict。多级常规路线未被首条路径选中时，真实绕行仍可能留在待核对中。

第一轮按 types 和 machinesByType 检查，includeOtherTypes 开启后再扩展到其他配方类型。同一末端配方优先展示第一轮路径。零输入配方不会直接供料。更早祖先任务的普通物品奖励仅进入待核对路径，不能使用当前、被绕过或后续任务的奖励。不推断库存、工具耐久或实际领奖状态。专项检查沿用 quest_rules.json 的独立假设。

### 配方设备前置

默认开启 config.json 的 checkMachines。mobdrops.py 在建图前把 machines.json 中的设备作为可重复使用的前置加入配方。按类型和配方 ID 通配符匹配的要求同时生效，数组中嵌套的候选设备任选一种。工作台按占用范围判断，超过 2×2 的有序配方或超过四格的无序配方需要工作台。机器参与常规图、任务检查和模拟，产量比较不消耗机器。专项场景仍须明确提供或推导工作台等设备。钢碎片直接烧炼场景假定有橡木原木、熔炉和钢碎片，由原木推导工作台。

- MEK 的粉碎、富集和灌注等使用实际工厂档位。disabledPools 中的已退役 MMCR 池不参与可达性和倍率检查，保留其对应的实际机器配方。
- out/machine_report.json 列出设备覆盖、无配方设备、设备阻塞的配方、退役记录和未确认类型。没有生产配方的设备不能直接充当宽松根。未建模类型保留在宽松图中，网页标记「设备待核对」，自动任务扫描将相关路线放入待核对。
- 在常规图右侧点击「疑似设备循环」进入列表。每台不可达设备最多展示一条循环，沿缺失槽位回溯。存在循环不代表所有替代路线都锁死。未模拟供电、燃料、环境和库存。只有控制器映射的多方块仍需核对完整结构。

### 多方块建造

在网页顶部选择「多方块」，或在加工配方详情中选择「查看建造」。展开「查看分层建造图」可自下向上切换俯视图，点击格子或下方材料可查看来源。结构列表按常规图标注可达情况。

仓库 config.json 开启 multiblocks 后，mobdrops.py 将建造步骤写入图，普通加工配方要先满足对应的整机前置。机器以 `@built/` 开头，建造步骤以 `@build/` 开头。专项场景若限制 types，需包含 `recipe_graph:build` 才能推导建造步骤。材料清单统计模板中的方块数，求解检查每种材料是否可取得，不扣库存、不模拟朝向、实际施工、动力或重复使用。

- IE 从 profiles/ubnh/data/structures.json 读取模组模板，再应用 kubejs/data 中同名 NBT。建造需要工程师锤，普通高炉和改良高炉可任选。装配机模板包含基岩，按禁用处理。模板本身不能说明哪些方块可被其他方块替换。
- MMCR 解析仓库脚本中的字面量 pattern、set、controller 和 portRequirements。展示满足最低接口数的一种摆法，接口占用机身格。巨构装配厂的流体配方另需流体输入仓。未解析的配方池列在 out/structure_report.json 的 unmappedPools，不能据此推断已建成对应的 MBD2 机器。
- 更新 IE 版本后，在工具目录执行 `python ci.py run structures --mods "整合包.zip"`，然后依次运行 mobdrops.py、simulate.py、quest_check.py 和 visualize.py。MMCR 脚本与仓库覆盖模板由 mobdrops.py 每次直接读取。
- profiles/ubnh/data/neoforge_tags.json 补入 NeoForge 21.1.267 的 c 命名空间物品和流体标签，包含砂岩、皮革等建材。采集时该层位于原版底表之后，模组与 KubeJS 数据之前。

### 杂酚油与流体合成

IE 的 fluid_stack 在合成格中按流体注册表展开。网页搜索 `#c:creosote` 可定位杂酚油，防腐木配方需要 8 块木板和 1000 mB 杂酚油。焦炉的 creosote 字段作为独立副产物计量，任务检查要求先建成焦炉。静态检查未模拟流体装桶与容器归还，流体可达不代表已取得杂酚油桶。

### 产量

林业嵌套配方计入外层流体与包装箱。支持合金炉、锻造转化、砧板切割及等用量的多选原料。切割工具按可重复使用处理。动态耐久、矿石倍率等未支持格式按配方类型列在 audit_report.json 的 coverage.skipped。

- 同原料同产物的配方按输入数量约分，同一组内对比最低单位产出，默认达到 2 倍时列出，可改 yield.minMultiplier（大于 1）。工作台按图案中实际出现次数计数。单种原料的标签按可选成员匹配，多种原料按相同候选集合与数量比例匹配。
- 往返检查使用单种消耗原料的直接自循环和 A → B → A，按每个方向最高单位产出计算，乘积大于 1 时报告。额外消耗其他材料的配方不视为免费往返。多步循环不在此检查范围内。
- 同一物品的概率产出按数量乘概率后求和。只比较指定产物，不折算能源、耐久、概率返还的额外原料及其他副产物。流体与物品分开处理。支持的格式见 yield_check.py，未知或复杂形状跳过，标签产物需游戏验证。

### 白名单

在异常记录里可备注原因并加入本地白名单。浏览器只保存本地偏好，切换到「白名单」可撤销或导出。将下载的 whitelist.json 替换到 tools/recipe-graph/profiles/ubnh/whitelist.json 后再运行检查，或用 python ci.py run quest_check --whitelist <文件>。配置白名单由文件管理，修改文件再重新导出页面即可取消。白名单不移除配方，不改变其他路线的可达性。

白名单为 JSON 数组。建议使用页面导出的精确 id。也可以按 kind（bypass、ratio、cycle、scenario）、quest、parent、item、recipe 组合匹配，字段间取交集，数组取并集，支持 *。recipe 匹配路径中任一配方，至少要指定 id、quest、item、recipe 之一。例如只认可特定任务中的某个配方：

    [{"kind":"bypass","quest":"30044D893C36D0F2","recipe":"example:known_recipe","reason":"设计允许"}]

python ci.py run quest_check --strict 会对未忽略的任一类别或任务关系异常返回 4。CI 默认生成报告，不强制失败。执行 python tools/recipe-graph/ci.py test 运行全部测试。

## 离线 HTML 图谱

运行 mobdrops.py 后可执行以下任一命令。第二条使用 simulate.py 输出中的配置重新计算对照。

    python tools/recipe-graph/ci.py run visualize
    python tools/recipe-graph/ci.py run visualize --simulation tools/recipe-graph/out/simulation.json

双击 out/index.html 即可离线使用。页面嵌入生成时的配方图，修改配方后需重新采集、分析并导出。可用 --graph 和 --out 指定输入图与输出文件。CI 产物包含该页面。

目录最上方可以在「检查概览」「配方图」「任务图」之间切换。桌面用左上角按钮收起目录，窄屏在顶部横向滚动。切换视图保留配方分支、任务选择和报告筛选，支持浏览器前进和后退。`#recipes` 直接进入配方图，`#quests` 进入任务图。未导入任务时隐藏任务图入口。刷新或重开文件时只按地址恢复视图。

可用中文名、英文名、常用别名、资源或配方 ID 搜索。标题栏可切换中文名、English 和原始 ID，界面与任务标题仍为中文。右侧「来源、用途、生物」可选择中心配方。画布里点原料或机器向上游展开，点产物向下游展开，再点一次收起该分支。点工艺查看完整输入与设备要求。用「换料」和「来源 / 用途」分别选择标签成员、替代配方。操作仅影响当前分支。遇到本路径已出现的物品会停止展开，局部回环不能直接判为 CI 阻断。

常规图优先展示求解时采用的配方和原料，也会显示基础来源、掉落假设及其已知维度前置。其他来源仍可切换。报告、任务和多方块材料可连续展开，点击「在图中定位」或搜索结果才会切换焦点。通过返回箭头或面包屑可恢复原配方和分支。桌面可拖动空白处平移、滚轮缩放，窄屏按层级显示。

常规图显示宽松可达性。模拟视图使用场景声明的来源和机器前置，右上角可切换阶段和掉落条件。顶部状态针对当前资源，配方节点状态只针对选中配方。生物来源汇总了直接掉落与实体加工。

### 检查报告

地址末尾加 `#report`、`#report/cycles`、`#report/runtime` 或 `#report/paired` 可直接查看概览、依赖循环、配方对账或双图对账。点概览里的阻断项查看对应证据，点表内非零数字列出该组检查 ID。移出项仅提供基线中的名称和标识，可能发生了分类变化或豁免。循环组 ID 变化时继续核对成员、配方和必需槽位，以及移出成员是否恢复可达。

`visualize` 先导出图和已有分析。`graph_diff` 通过同一快照校验后把对账结果写入两份 `index.html`。`cycle_gate` 校验 `cycle_report.json` 与 `ci_baseline.json` 的摘要，分别写入每张图的门禁、对比和阻断原因，即使退出码为 5 也保留。重新运行 `visualize` 会重置后续步骤的结果。缺少服务端快照、任务数据或门禁时，页面会标明缺失状态。本图的通过状态只覆盖该图执行的检查。

### 本地游戏资源

网页使用系统文件选择器，支持分次添加实例、`mods`、共享 `assets`、客户端 JAR、资源包 ZIP 及带 `pack.mcmeta` 的展开目录。共享目录需要同时含 `indexes` 和 `objects`。选取含多个版本的启动器目录时，建议同时单独选择实际实例，避免混用其他版本的模组。浏览器可能要求确认目录访问权限。仅把匹配的资源交给本地后台线程，不执行模组和脚本，不上传文件。刷新页面会清除临时选择，点击「保存带资源的 HTML 副本」可在下次离线打开时保留贴图和语言。副本不保存本地路径、筛选文本和浏览器白名单。

已有 CI 报告可在工具目录用 Python 3.12 和 Node.js 22 生成本地副本。默认在原文件旁写 `index.local.html`，可用 `--out` 改为其他 `.html` 文件。也可将这些资源参数传给 `static`、`render` 或 `run visualize`，直接在该次导出时嵌入。

```sh
python ci.py run game_resources out/live/index.html --game-dir "D:/MC/实例" --game-dir "D:/MC/.minecraft"
python ci.py run game_resources out/index.html --game-dir "D:/MC/实例" --client "D:/MC/versions/1.21.1/1.21.1.jar" --asset-index "D:/MC/assets/indexes/17.json" --resource-pack "D:/MC/汉化.zip"
```

- `--game-dir` 可重复，读取 `mods`、`patched-mods`、`assets`、`kubejs/assets` 和版本目录。客户端按 `version.json` 校验。`assetIndex` 来自项目配置。`--resource-pack` 可重复，支持 ZIP 或直接含 `assets` 的目录。覆盖顺序为客户端、模组、散装资源、KubeJS、手动资源包，后添加的资源包优先。同一语言按翻译键合并。不自动启用 `resourcepacks` 下的文件。
- 仅提取图中资源的中英文名称和 PNG 预览，支持已声明的内嵌 JAR、父模型、材质引用、流体静态贴图和动画首帧。方块选取一面，动态模型、叠层、染色和运行时生成的资源可能缺图或与游戏不同。缺图时仍可按名称或 ID 查询。跳过项显示在资源窗口。
- 仅支持普通 ZIP 的存储和 Deflate 条目。单张贴图最多 512 KiB、宽度最多 512 像素，单次匹配最多嵌入 24 MiB PNG。内嵌 JAR 最多四层，每个最多 128 MiB，合计最多 256 MiB。归档和资源文件仅用于本地查看，不要把嵌入客户端资源的 HTML 提交或上传到 CI。
- 可选浏览器回归使用本地已安装的 Playwright 与 Chromium。在工具目录运行 `node tests/ubnh/viewer.cjs out/index.html`，也可传入完整的 `live/index.html`。可通过 `PLAYWRIGHT_MODULE` 指定 Playwright 模块路径。普通 CI 测试不依赖浏览器。

### 资源名称

导出时读取 profiles/ubnh/data/names.json.gz（原版 1.21.1、TEST-0.2.2 模组和整合包 KubeJS 语言资源），再叠加仓库 kubejs/assets/*/lang 下的 zh_cn.json 和 en_us.json。部分林业木材和玻璃变体采用组合名称。缺少原译时可在 profiles/ubnh/data/zh_cn_fallback.json 补充资源 ID 对应的中文名。中文模式下无中文名时回退英文或格式化 ID。原始 ID 用于区分不同模组的同名物品。

导出页面时同时生成 out/index.names.json，列出两种语言的未匹配资源。更新语言快照时可运行以下命令，再重新导出页面。--index 指定对应版本的 Minecraft assets/indexes 文件。

    python tools/recipe-graph/ci.py run resource_names --mods <整合包.zip> --client <客户端.jar> --index <assets/indexes/17.json>

## 产物（`out/`，已 gitignore）

| 文件 | 内容 |
| --- | --- |
| `health_report.json` | 目标状态、闭环、单项补入模拟、未确认流体和固化机快照版本 |
| `normalization_coverage.json` | 原始记录、有效变体、未识别记录及原因、空标签、零输入配方 |
| `recipe_graph.json` | 归一化配方、生产索引、消费索引（配方 ID 和从 0 开始的槽位号）、生物来源及可达路线。phase 0 至 3 依次对应严格、普通外部、已忽略掉落和待确认掉落 |
| `unreachable.json` | 严格不可达目标、宽松不可达目标及其阻塞路径、全图宽松不可达产出和缺失槽位 |
| `pending_roots.json` | 待确认资源、来源类别、受影响目标及全图直接消费配方 |
| `effective_recipes.json` | 最终生效配方 `{id: {type, json, layer: vanilla\|jar\|data\|script, file?, jar?, auto_id?}}` —— 下游建图直接读它 |
| `ubnh_recipes.json` | 与游戏内 `/ubnh_export_recipes` 产物同形（`{meta, tags, mobDrops, recipes:[{id,type,json}]}`），`analyze.mjs` / `mobdrops.py` 可直接读，不启动游戏也能跑分析 |
| `tags_final.json` | 最终标签 `{item:{tag:[ids]}, fluid:{...}, chemical:{...}}` |
| `mob_drops.json` | 生物→掉落物 / 掉落物→生物 索引 |
| `mob_drops_report.md` / `.json` | 生物掉落物依赖表：目标总览、待确认、已忽略、逐目标明细、标签覆盖 |
| `removed.json` | 被删配方（带命中的过滤器与脚本文件）+ 被 `replaceInput` 修改的配方 |
| `original_recipes.json` / `tags_static.json` / `mods.json` | L0+L1 合并后的原始输入（沙箱读入） |
| `harness_result.json` | 沙箱日志、错误、回调/标签操作/命中 0 条的过滤器 |
| `collect_report.md` / `.json` | 采集报告：分层统计、过滤器命中、脚本自检日志、标签未解析引用 |

## 已知限制

- 过滤器匹配（`remove({output})` / `replaceInput`）按通用形状从配方 JSON 提取资源 id（键名含 output/result 视为产出，含 input/ingredient/key/mold/catalyst 等视为输入）；个别模组特殊形状可能漏配，`collect_report.md` 的「命中 0 条的过滤器」与脚本自检日志可用于核对；
- 自动 id 与 KubeJS 运行时生成的真实 id 不同（仅影响按 id 对账，不影响可达性）；
- 旧版复数目录 `kubejs/data/**/recipes/`（如 `unbound/recipes/assembling/*.json`）在 1.21.1 不被加载，已忽略并在报告里列出；复数 `loot_tables/` 同理未收；
- 原版标签取自 1.21.1 服务端，生物掉落底表取自本机 1.21.4 客户端 jar 并剔除已知 1.21.2+ 新增项；靠代码而非战利品表掉落的物品（如 wither 的下界之星已补，其它零散项）可能缺失，可在 `data/` 两个 `vanilla_*` 文件里补；
- 无原料配方默认跳过，allowZeroInputTypes 仅放行明确声明且没有已知缺失条件的类型；`mobdrops_report.md` 第 5 节列出零输入类型 Top，便于核对是否有漏解析的形状；
- 运行时对账只比较 RecipeManager 和已导出的标签，Java 内置加工逻辑需要独立适配。

## 主线检查

重新运行 mobdrops.py、simulate.py、quest_check.py 和 visualize.py 后，打开「检查报告 → 主线目标」或「启动试算」。点击目标或试验项可按常规图逐层追溯配方。

- 物品使用原始 ID，流体使用 `fluid:mekanism:ethene`，化学品使用 `chem:mekanism:ethene`。自定义场景、目标和来源也要按此区分。主图显式假设可获得水。没有配方的流动变体和化学品不会自动成为来源。
- config.json 的 bucketFluids 是整合包允许装桶的流体清单，按同名加 _bucket 建模。装桶需要空桶与 1000 mB 流体，倒出返还空桶。只推导获取路径，不核算库存、可放置性和实际管道接口。模组调整容器行为时同步维护清单。
- 主图默认加载 profiles/ubnh/data/solidifier.json。只在输入旁的 mods.json 匹配快照 JAR 文件名时启用。升级 Unbound 后，用 JDK 运行 `python ci.py run solidifier <Unbound的jar路径>`，核对基础固化机的模具、数量和工时，再重新建图。只读取 Java 固化机表，不推断其他模组的内置配方。
- 每台未解锁机器检查一条短循环。仅当环内每个资源的每条已知配方都有至少一个必需槽位只能从环内取得时，才列入缺少首件来源的闭环。这个检查不穷举所有环，也不能证明游戏内一定卡死。
- startupProbes 和疑似循环机器分别作为唯一新增来源，在当前宽松图上重新传播。新增节点数不含补入项，rebuild 记录可重新生产该项的配方。结果只代表依赖可达性，不保证数量充足或有净收益。网页里的模拟不修改配置和游戏数据。

## 自然采掘与遗迹拆取

「检查报告 → 世界与交互」可展开自然采掘和遗迹拆取，点击物品查看对应配方。物品来源会显示维度、工具、放置特征或遗迹模板。遗迹路径只进入宽松图和任务待核对，优先保留不依赖遗迹的常规路线。运行 `python ci.py run simulate --no-salvage --out out/no_salvage` 可单独排除遗迹。

- `config.json` 的 terrain 列出常见地表、岩层及原木。入口复用 `audit_config.json` 的 dimensions，任务检查还会附加 FTB 维度任务前置。没有配置入口的维度不会自动解锁。
- `mining.py` 扫描原版及模组的群系、矿石特征、结构集合、拼图池、模板、方块标签和掉落表。每次建图再次覆盖仓库 kubejs/data 的配置。升级客户端或模组后执行 `python ci.py run mining --client "<1.21.1客户端.jar>" --mods "<mods目录或整合包.zip>"` 再重新建图。
- 镐等级使用原版工具和方块标签。精准采集需显式提供 `@ability/silk_touch`，不会因为有钻石镐就自动解锁。未确定工具的矿石使用 `@ability/mine/方块ID` 锁住。工具可重复使用，不模拟耐久、具体附魔物品或产量。
- `out/mining_report.json` 保存对应来源、跳过的方块和未解析规则。生成记录只是候选位置，未模拟地形替换、群系实际分布、处理器、拼图深度和战利品箱。未覆盖所有 Java 生成器、特殊掉落条件、脚本破坏事件或模组工具。模板中的方块必须能在掉落表中解析出产物才会提供来源。

### LTXI 植物与设备移除

[植物证据](../profiles/ubnh/data/ltxi.json) 保存已核对的放置特征、配置特征、掉落表和预期方块状态。升级模组时同时复核 [LTXI 扩展](https://github.com/Yukk1o/ModpackScope/blob/v0.1.0-alpha.1/recipe_graph/extensions/ltxi/__init__.py) 中的原包 SHA-256 和临时服务端兼容补丁的内容摘要。后者覆盖所有 ZIP 条目的名称和内容，忽略压缩和时间戳。离线底表没有摘要时按快照文件名和已核对的数据定义匹配。检查工具先应用群系添加和移除，再按实际维度限制采集。

UBNH 临时服通过 [植物探针](https://github.com/Yukk1o/ModpackScope/blob/v0.1.0-alpha.1/recipe_graph/extensions/ltxi/probe.js) 枚举最终群系特征，并对指定方块状态执行掉落计算。生成条件、掉落表或服务端对照不匹配时不加入该采集路线。当前只验证已登记的植株和指定状态，不扫描真实区块。竹子的主世界来源另由原版竹林放置与方块掉落表核对。

`cycle_report.md` 的“来源证据”列出观察结果及缺失设备。设备删除证据来自 KubeJS 沙箱，运行时图仍以服务端配方判定是否存在其他生产者。详情见 [AI 证据说明](ai.md#区分行为证据和可达性)。

### 遗迹战利品和林业养蜂

在工具目录刷新对应的证据快照。原版 JAR 应包含目标版本的数据包，Forestry JAR 必须匹配扩展已核对的 SHA-256。

```sh
python ci.py run structure_loot --client /path/to/client.jar
python ci.py run forestry /path/to/forestry-1.21.1-3.0.0-alpha9.jar
```

- `graph` 配置的 `structureLoot` 指定允许分析的物品模式。UBNH 只选锻造模板和唱片残片 5。扫描从能生成的结构关联模板、箱子和考古战利品表，保留维度和刷子条件。仅有表定义不足以证明可达。试炼宝库钥匙等机制仍需补充证据。
- Forestry 需要匹配版本的蜂种数据、蜂巢生成、维度、群系和捕蜂工具。`@bee/` 表示可反复获取的蜂种。杂交要求双亲、蜂箱和花源，当前只处理常温常湿、普通花源、无附加条件的路径。网页概览显示未解析条件和缺少亲本的数量。
- 这些路径证明有机会取得物品，不保证单次掉落、实际找到遗迹或成功繁殖。没有模拟遗传、天气和等待时间。它们用于解释来源，不能替代服内实测。

## 静态图与运行时图对账

Docker 和 GitHub Actions 的服务端任务会用同一次采集分别建图，生成 `graph_diff.md`、`graph_diff.json`。本地重放使用 `python ci.py run graph_diff out`，读取 `out/index.html`（Docker 归档为 `out/static/index.html`）和 `out/live/index.html`。两份 HTML 必须带求解快照、任务报告和相同的服务端对账摘要。单独的离线静态任务没有当次服务端证据，不能拿它和其他运行的图拼接。命令读取 HTML 内嵌数据，不执行页面脚本。核验快照后会把双图对账写入两份新版 HTML 的报告区，保持图谱数据不变。

- `recipeChanges` 比较配方类型、展开后的候选集、槽位数量与角色、流体量、产出和概率。不比较合成格位置，原始形状与组件仍看 `runtime_diff.json`。`implicitCounts` 只单列普通物品槽数量省略与显式 1 的区别，保留双方值。`activityChanges` 检查共有配方是否都参与求解。
- `staticOnly` 和 `runtimeOnly` 包括派生分支。静态图可能保留已阻断的未注册产物，运行时图可能含服务端实测的材料专属部件。`routeChanges` 逐项列出单侧可达资源、配方、来源与前置，`phaseChanges` 只比较双方均可达的资源。`witnesses` 记录首条来源和选料变化。只在复算时按已核实的自动 ID、镜像映射和产物顺序排序，原图保留游戏 ID。统一排序后必须能复现两侧各自的可达集合和阶段。
- `worldChanges` 比较四组来源、维度、掉落、采掘与遗迹记录、多方块结构和未覆盖机器类型。`gapEvidence` 单列输入缺口的分类与证据变化。同名物品、近似标签、指定状态掉落实测都不自动证明配方接受该物品或世界里存在该方块。
- `tasks` 比较 FTB 物品条件、成员、组件、数量与可达性，不模拟任务提交。`cycles` 比较未豁免的必需依赖组及其成员，`machineCycles` 单列机器候选回路。`auditStatic`、`auditRuntime` 逐项比较冲突、倍率、增殖、专项旁路和任务绕行，保留重复次数和审查类别。默认匹配、首件风险等只有服务端能提供的结论仍看运行时审计报告。
- 同一资源可能有多条等价路线。任务与倍率检查按可核实的配方映射稳定选择同等候选。历史非阻断审计 ID 可能随示例路径变化，请核对具体配方和基线趋势。对账不写白名单或基线，不改变循环门禁。快照错配、映射冲突或无法复算时命令失败。两图一致不代表主线可通关。

## 运行时对账与 CI

服务端脚本加载后等待 40 tick，自动写入 `kubejs/exported/ubnh_recipes.json`。管理员可用 `/ubnh_export_recipes` 再导出一次。完整导出可能短暂占用服务端主线程。

`collect.py` 自动读取此文件。没有快照时照常静态分析，也可通过 `--runtime 文件路径` 指定快照并要求对账成功。结果在 `out/runtime_diff.json` 及网页「检查报告 → 配方对账」里。按 ID 对照序列化内容，忽略顶层加载条件。自动 ID 只按相同类型和内容一对一对齐。默认值、编码方式和未匹配自动 ID 都可能产生差异。fallback、旧格式和缺失标签表单独标注。报告不会自动替换静态图。

沉浸工程矿脉按静态物品标签过滤带有非空条件的矿物，分别计算矿物和废石的概率。权重按单精度读取、双精度求和，结果按单精度逐项核对。此换算只用于对账，采矿仍需要矿区和设备。Unbound、锦致装饰等配方只补充已核实的默认值，非默认的耗油、时间和数量差异仍保留。

烤面包机跨模组配方可能已加载，但产物没有注册。静态图按匹配清单的缺失物品证据阻止这类路径，保留原始配方。对账报告的 `missingOutputs` 列出本次注册表确认缺失的产物，`registryConflicts` 提示静态清单需要复查。空回退记录仍计入无法核实。

运行时 CI 读取同分支上一次成功推送的 `recipe-graph-runtime` 产物，按分类和 ID 对比两次 `runtime_diff.json`。工作流摘要展示数量和新增示例，`runtime_trend.json` 保留完整的新增与移出清单。没有可用基线时只报告当前数量。移出某一分类也可能是配方被删除或转入其他分类。同一 ID 持续存在的差异请查看两份原始报告，无法比较的标签注册表不计入增减。

本地对比可运行 `python ci.py run runtime_trend out/runtime_diff.json --previous 上次的runtime_diff.json --summary out/trend.md`。静态采集根据已安装的模组 ID 估计 `neoforge:item_exists` 的物品命名空间是否可用。跨命名空间注册和具体版本约束仍需核对服务端快照。条件排除记录见 `inactive_recipes.json`。

GitHub Actions 的 collect 任务使用离线数据快照。runtime 任务仅在仓库管理者已接受 Minecraft EULA 并设置 Actions 变量 `MINECRAFT_EULA=true` 后，才在默认分支或 codex/recipe-graph 分支执行，PR 不启动服务端。它从上游 TEST-0.2.3 Release 下载整合包并验证 SHA-256，过滤客户端模组，用当前仓库 kubejs 和 patched-mods 覆盖，在回环地址启动一次 NeoForge 21.1.267。收到完整快照后发送 stop，用同一批服务端 JAR 做静态采集与对账。下载 recipe-graph-runtime 产物查看结果。升级版本时同步调整项目配置中的发布地址、校验值及加载器版本。coremod 默认使用发布包内版本，未自动编译本地 Java 源码。

### 服务端图与日志

runtime 任务把独立的服务端图写入 out/live。runtime_graph.py 按服务端导出的配方全集建图，保留 MBD2 的内部机器类型，跳过编码失败记录。只在某类标签整表缺失时回退到该类静态标签。生物、世界生成、设备及结构仍使用静态规则。离线 collect 任务继续使用静态图。

对账忽略与配方本身相同的内嵌 ID，补齐常见默认值，统一无序配方原料顺序、MMCR 输入方向和整 tick 工时。报告中的 changed 是归一化后仍有差别的记录。仅一侧出现的 ID 可能是动态注册、加载条件或生成 ID 不同。

server_errors.json 按资源 ID 聚合服务端错误并保留原始消息和出现次数。任务通过只表示服务端完成导出和分析，不表示日志没有错误。

### TEST-0.2.3 服务端兼容处理

`server_compat.py` 在 CI 临时服务端安装 NeoForge 后、首次启动前运行。它仅处理哈希与指定发布包一致的 JAR 副本，保留原压缩包及自定义替换版本。LTXI 的渲染混入与 LDLib 的渲染器脚本绑定限制在客户端。未安装联动模组时跳过对应接口的掉落表和蜜蜂配方。移除未注册的 grinding 占位记录及已有新版切片配方的旧记录。改动清单在 `compat.json`。本地直接使用原始发布包不会自动执行这些处理。

仓库 kubejs/data 覆盖旧配方的 1.21.1 格式。无线收发器工作台配方仍由原有脚本移除。河豚要求治疗型滞留药水，弓臂保留线和玻璃板各一份。

### 部件材料与发酵前置

匠魂部件制作按 `pattern_item` 检查图案或砂料，另查指定材料或符合部件属性的可加工材料。普通浇铸还需匹配熔液，带基材的复合流体映射不会直接用于普通浇铸。`profiles/ubnh/data/material_stats.json` 保存当前匠魂 JAR 的材料定义和属性，按 `mods.json` 中的文件名匹配。更换版本后需要重新核对快照，缺失属性时暂停判定相关路线。材料点数单独显示，可达性只检查来源，未折算不同材料的堆叠数量。

Ender IO 发酵槽分别检查输入流体和左右试剂标签。通过火水触发火焰合成时，这些条件也会影响火水的可达性。

## 统一 CI 基线

本地 `ci.py static` 和 `ci.py run cycle_gate` 默认采用 `strict`，GitHub 和 Docker 默认采用 `incremental`。GitHub 仓库变量 `RECIPE_GATE_MODE` 或 Docker 主机配置 `gateMode` 可改为 `strict`。更新独立部署时同步更新主机的 worker.sh 和 watch.py。检查器不改游戏配方、选择顺序或白名单。

- 增量模式阻断新增的必需依赖循环、任务循环和服务端默认匹配确认的完全重叠，以及 `config.json` 的目标从可达到不可达的变化。新增但尚不可达的目标会列入报告。部分重叠、往返增殖、产量倍率、疑似任务绕行、专项旁路、解析覆盖及运行时差异只报告。已有的独立洗矿、掉落和显式冲突策略仍生效。
- 严格模式检查全部上述阻断项，包括当前不可达的目标及未豁免的往返增殖。检查 ID 依赖证据，扫描器变化或大循环拆分也可能产生新增项，需结合配方和来源复核。
- `ci_baseline.json` 保存当前分类、ID 和目标状态。首轮参考数据位于 `profiles/ubnh/baseline/{static,live}`，来自 a27828d 对应的 UBNH 临时服务器检查。它保留历史问题，未给任何问题添加白名单。GitHub 优先使用同分支最近一次成功推送的独立基线产物，PR 比较目标分支。首次运行或旧工作流缺少该产物时使用随包参考数据。Docker 按远端、分支和配置文件匹配 last-good，分别只读挂载两份文件。没有可用的成功记录时使用随包参考数据。显式指定的基线缺失、损坏或静态与运行时混用时检查失败。
- `ci_trend.md` 展示每类新增、延续、移出和阻断数。`ci_trend.json` 的 `changes` 和 `blocking` 保存 ID，可回查相应的基线、循环和审计报告。已有 `cycle_trend.json` 仍允许对比失败的运行，不用于决定增量阻断。
- `ci_baseline.json` 可附带 `coverageDetails`。`ci_trend.json` 中的 `coverage` 比较门禁基线，`cycle_trend.json` 中的 `coverage` 比较上次完成的报告。旧版只有类型数量时只显示计数。新报告按规范化配方 ID 核对未解析记录、无候选输入槽和设备未知的启用配方。输入槽还比较从 1 开始的槽号、候选、原因与复核分类。配方移出也可能是删除、改名或分类变化。以上趋势只供诊断。
- 在 `ci.py static` 后加 `--previous 上次静态报告目录 --run 标识` 可同时核对近期变化。GitHub 分别存档 `recipe-graph-cycles-static` 和 `recipe-graph-cycles`，Docker 复用两个图各自的 `cycle_report.json`。只有原有成功基线参与增量门禁。

在工具目录复核两份已生成的报告时，基线根目录下应包含 static 和 live 子目录。

```sh
python ci.py run cycle_gate out out/live --mode incremental --baseline profiles/ubnh/baseline
python ci.py run cycle_gate out/live --mode strict
```

### CI 循环检查

运行 `quest_check.py` 后，执行 `python ci.py run cycle_gate out`。GitHub Actions 和 Docker 在生成图谱及对账报告后执行这一步。触发阻断策略时退出码为 5，失败时仍保留产物。Docker 查看 `latest/static/` 和 `latest/live/`，`last-good/` 仍指向上次成功结果。

- `dependency` 检查宽松图不可达的资源。逐组验证每条生产配方至少有一个必需槽位的所有候选都在组内，剔除外部入口后重新划分强连通分量。已有生物来源或待解析的生产配方不作为封闭证据。检查覆盖机器、结构、物品、流体和自循环。结果依赖图谱覆盖，游戏里可能还有未建模的首件来源。
- `quest_cycle` 检查 FTB Quests 前置关系，包括任务依赖自身。
- `cycle` 复用产量检查中的往返净增殖。含概率或标签的结果也要求复核，倍率为期望值。普通倍率差异、疑似旁路和仅有回路但能启动的配方不触发此项。

在 `index.html` 的「检查报告 → 依赖循环」中展开检查项，点击步骤原地查看配方。导出时需传 `python ci.py run visualize --quests out/quest_report.json`。`cycle_report.md` 展示每组回路示例，`cycle_report.json` 的 inputs 保存整组逐配方证据。示例仅是组内一条路径，需结合其他配方判断。优先补全真实入口。确认特例后可在 `whitelist.json` 按组记录，例如 `{"kind":"dependency","id":"报告中的完整ID","reason":"已核实的来源及依据"}`。闭环 ID 忽略槽位排列，并复用服务端对账已确认的自动 ID 和镜像编号映射。报告保留原始配方 ID 与槽号。白名单仅豁免检查，不会将物品设为可达。网页本地白名单不会改写 CI。

### 核对首件来源

`cycle_report.json` 和 `quest_report.json` 的 `assumptions` 列出影响的任务与依赖示例。完整资源变化在 `recipe_graph.json` 的 `health.assumptions` 中。以下两项各自从相同的四阶段根集合、维度和掉落条件复算，不能直接相加。

- `removedRoots` 对比以前将无配方产物当成普通根的结果。已删除配方且缺少独立来源的物品不再自动获得。保留真实配方、生物来源和显式起点。删除记录在 `health.evidence.removedRoots`。交易样本、结构模板、战利品命中和同名方块自掉落仅是核查线索。
- `unknownMachines` 临时停用所有设备未知的启用配方，固定根集合，统计失去来源和推迟获得的资源。任务标签按所有候选中最早可达阶段判断。此试算不改正式图或门禁。`enderio_evolution:machine_upgrade` 使用有序合成的占用范围判定工作台前置。

`new_horizoncore` 扩展通过 `inspect_jar` 采集模组摘要。启用 `specialSources` 时，`machine_sources(mod, doc, tags)` 返回附有设备条件的步骤和按产物索引的证据。当前版本电极成型机的内部储能禁止提取，工作逻辑又要求每刻提取 1024 FE。静态规则只认已核实的 JAR 摘要。服务端使用独立的方块实体，验证两种棒模具、8 份高密度焦煤粉和 500 mB `#fluid:c:creosote`，再分别去掉模具、少放粉末、少加流体和停电。证据保存在 `interactions.server.electrodePress`。版本不符、快照不匹配、标签回退或实测不完整时留作复核。已受阻的机器步骤保留在图中，不参与传播。

`firstMachineProbes` 的 MBD2 实验支持一个流体输入罐和一个 Mekanism 化学品输入罐。含化学品的试验使用另一台空罐机器对照。样本结果只能说明给定条件下这台机器的反应，不能充当原料、电力、设备或世界生成的来源。

检查结果的“待核实”表示在当前模型中缺少入口，按上面的模式判定。补全来源后重新求解，原先相连的大组可能拆成多个小组，因此应同时比较组内资源和具体路线。

- 采集阶段按 NeoForge 全局掉落修改器列表及 KubeJS 数据覆盖解析 IE 的附加掉落。内置快照从 IE 12.4.2-194 读取，文件为 `profiles/ubnh/data/ie_loot.json`。矮草和高草根据群系里的随机植被生成特征定位。未支持的掉落条件不放行。
- AE2 19.2.20 的陨石由 Java 放置。检查结构集、群系、维度、`worldGen.spawnPressesInMeteorites`、挖掘工具和方块战利品表。默认值取自这个版本的配置定义。模板由最终的 `ae2:inscriber_presses` 标签展开。配置关闭后仍有陨石石材。
- TEST-0.2.3 的沙盒执行丢水洗矿的 `LevelEvents.tick` 回调。只有单件和 7 件都等量转换、干地对照不变，才添加需要水环境的洗净边。水不消耗。
- 铁傀儡掉落模拟也将水设为开局环境，并允许开局丢水洗矿。
- 对旧版含水锅判断的右键回调用脚本中出现的物品 ID 试算。KubeJS 2101.7.2-build.381 的 KubeEvent.cancel 抛出 EventExit。只有三个水位都在回调退出前消耗一件、下降一格并发放相同产物，且事件已取消，才生成洗粉边。要求炼药锅和可补水的水桶。未模拟雨水或自动补水。
- 服务端图使用实际导出的配方和标签。世界生成与事件依据数据文件、对应版本代码和沙盒推导，未在世界里实际采集或操作。合成之外的来源不写入 RecipeManager 对账。

### 首件依赖核对和交互覆盖

可选的 `config.json` 字段 `cycleTrial` 用于评估补充配方的效果。每个 `alternatives` 项按单一产物 `output`、配方类型 `type`、原始槽位 `from` 和是否设备 `machine` 匹配一处，复制该配方并将该槽改成 `to`。标签使用 `#item:c:circuits/lv` 这样的完整写法。多处匹配、无匹配或新标签为空时跳过整次模拟。使用原始来源、维度门槛和其他全部槽位重新求解，保留原配方。试算只写入报告，不参与白名单、循环编号或 CI 判定。

`cycle_report.md` 中的“首件来源试算”先列出同时加入全部候选后的结果，再依次去掉一项。新增可达资源包括流体和机器等内部节点。打通目标只列出 `targets` 里从不可达到可达的项目。这个比较只验证指定组合内每项的作用，不能证明它是唯一解，也不验证机器实际运行、功率或配方冲突。

`config.json` 的 `cycleProbes` 指定重点首件。假设缺少该资源，逐轮检查其余资源的每种生产方式。每个生产方式至少有一格的所有候选都缺失时，才把产物加入缺失集合。若首件自己的所有配方也被阻断，报告列出一组足以说明闭环的必需槽位和相关目标。其他原料即使全部可用，这些配方也无法启动。推论仅覆盖图中已知的生产方式。首件核对不增加 CI 阻断数量。

世界生成扫描使用发布包 TEST-0.2.2 的 IE 和 Mekanism 矿脉配置。静态快照见 `profiles/ubnh/data/ore_settings.json`，临时 CI 服务端优先使用仓库同名配置。扫描检查生成开关、矿脉大小、生成次数、群系和维度，未模拟具体高度的地形或成功放置概率。

`cycle_report.json` 的 interactions 记录方块事件注册、提前退出、掉落工具和分段植株抽样。月球植物仅从群系实际引用的固定分段配置推导，在根部破坏事件中分别抽样低值和高值。未模拟完整生长周期、场地可用性和随机状态变体。工具筛选仅在已有方块掉落路线上追加候选工具，不能凭此推导新的物品来源。未模拟事件在 HTML 和 Markdown 单独标出。

### 服务端交互验证

`python ci.py run ci_server --prepare` 只在临时实例安装 `profiles/ubnh/interaction_probe.js`，从临时实例读取洗矿表。在同一强制加载区块的隔离格中投放真实物品实体，等待每个存活样本至少更新 20 次，至服务端第 500 刻仍未就绪则报错。随后逐项验证水中单件、7 件和干地 7 件，并以木棍作负对照。实测失败的洗净边从运行时图移除，检查返回 5。样本缺失、对照失效或静态映射不一致会中止核验。

旧版水锅测试使用 NeoForge 模拟玩家，在服务端触发主手右键方块事件。装入两份输入，在一至三格水位分别记录事件取消状态、方块状态和背包。每档另测木棍作为对照。合格的洗净结果应消耗一份输入和一格水，并新增一份指定产物。若未全部满足，服务端检查退出码为 5，即使没有循环也会失败。

高级装配机使用已知的九宫格样本，调用当前配方管理器匹配并组装结果。两种中压电路、低压电路、空电路槽和空传感器槽分别记录。该测试不模拟设备运行、供电或物料生产。服务端也在已加载战利品表中查找目标物品和物品标签，使用钻石条目作正对照，并核对任务直接物品奖励。交易取样范围见首件风险检查。未覆盖自定义战利品修改器、命令奖励和其他事件来源。

`interaction_probe.json` 与同一次服务端的 `ubnh_recipes.json` 一起保存。服务端的 `cycle_report.json` 中 `interactions.server` 包含逐次实测结果及首件线索，可在「检查报告 → 世界与交互」中查看。复用快照时请保持两个文件来自同一次运行。静态分析不执行这些测试。

## 循环增量与差异判读

在工具目录执行 `python ci.py run cycle_gate out --previous 上次报告目录 --run 基线名称`。双图模式用 `python ci.py run cycle_gate out out/live --previous 上次产物根目录`，基线下分别放置 `static/cycle_report.json` 和 `live/cycle_report.json`。

- `cycle_trend.json` 按阻断 ID 区分新增、延续、移出和转为豁免。无基线时只写 `baseline: null`。回路成员、配方或槽位证据变化可能改变 ID，移出项需要结合新增项复核。严格模式仍检查延续项。
- Docker 在本部署的保留结果中选择最近一对完整报告。GitHub 的运行时任务尝试读取同分支上次已完成推送的独立循环产物。两者都允许基线因循环失败。配方对账的历史基线仍取成功运行。
- 报告中的脚本文件和模组 JAR 来自静态采集，运行时借助同 ID 和已配对的别名回查。涉及对账差异表示组内配方有差异记录，因果关系仍需核实。数量已核对要求按修正值重算后与完整服务端配方内容一致。空编码配方保留警告。
- 植被扫描从群系引用的放置特征进入花丛、随机选择器及苔藓植被，检查生成状态与方块掉落条件。只识别花卉标签或杜鹃花丛的无工具自身掉落。高花需符合下半部掉落条件。配置证明存在生成途径，未模拟每个世界种子的地形和概率。
