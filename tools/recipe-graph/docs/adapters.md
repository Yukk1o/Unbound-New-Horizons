# 接入另一份整合包

当前完整验证过的项目是 UBNH TEST-0.2.2。引擎支持的版本组合为 Minecraft 1.21.1、NeoForge 21.1.x 和 KubeJS 7。内置的 `generic` 适配器关闭包特有的规则。它已经用合成数据跑通建图、任务检查和网页导出。真实整合包的采集、安装和导出仍需分别验证。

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
- 通用分析仍含按模组类型识别的解析器，例如 AE2 和匠魂。升级加载器或更换游戏版本需要复核数据包路径、序列化、标签、安装器和沙箱语义，再扩展平台校验。
