# UBNH 配方与任务检查

[工作流](../../.github/workflows/modpackscope.yml) 调用 [ModpackScope v0.1.0-alpha.1](https://github.com/Yukk1o/ModpackScope/tree/9f63628db13560036abd0d70407dd525f5114fb7)，检查当前提交的 `kubejs/` 和本目录的规则。GitHub Actions 只做静态分析，不安装游戏、不启动服务端，也不改写配方。

## 查看结果

在 Actions 中打开 **ModpackScope** 运行记录，先看摘要里的「新增」和「阻断」。下载 `modpackscope-static`，解压后打开 `index.html`，可在报告、配方图和任务图之间查看同一个问题。产物保留 14 天，门禁失败时也上传已生成的报告。

| 结果 | 如何处理 |
| --- | --- |
| 新增必需依赖循环、任务前置循环，或原先可达的目标失去路线 | 检查失败。用 `gate.json` 里的 ID 查 `cycle_report.json` 或 `ci_trend.md`，核实首件来源、机器和替代材料 |
| 目标依赖未豁免的生物掉落 | 检查失败。看 `mob_drops_report.md` 中的掉落物、实体和路径 |
| 既有循环、输入重叠、倍率异常、往返净增殖或任务绕行 | 保留在报告里供复核。静态输入重叠无法证明游戏实际选中了某一配方 |
| 采集或脚本执行失败 | 先看工作流日志、`collect_report.md` 和 `harness_result.json`。中途停止时可能没有 HTML |

[基线](baseline/ci_baseline.json) 来自上游 `060321a48ff6` 的 TEST-0.2.3。12 个检查点中，工作台、铁锭、钢锭、合成器、基础电动机和 T1 电路在当前模型中有路线。另 6 个目标仍待核实。静态图可能遗漏世界来源、代码生成的配方和交互条件。通过只表示没有触发当前门禁。

## 数据和规则

- [profile.json](profile.json) 指定发布包和输入目录。[固定快照](https://github.com/Yukk1o/Unbound-New-Horizons/tree/fdd13fc837b7dd8630adb00e701c244b50590cc8/tools/recipe-graph/profiles/ubnh/data) 提供模组和原版配方、世界来源、翻译及任务。工作流只检出该目录。若仓库含 `config/ftbquests/quests/chapters`，优先读取本次提交的任务。
- [config.json](config.json) 管理目标与来源，[machines.json](machines.json) 管理机器前置，[adapter](adapter/) 补充本包的维度、固化机与电极成型机规则。[audit_config.json](audit_config.json)、[quest_rules.json](quest_rules.json) 和 [whitelist.json](whitelist.json) 管理审计与豁免。
- 改动 Java 源码或模组版本后，需要刷新快照并核对适配器中的 JAR 摘要。升级时一起更新工作流的快照提交、发布包信息和下方复现命令。引擎和快照都固定到完整提交号。

## 本地复现

在仓库根目录使用 Git、Python 3.11 或 3.12、Node.js 22。下面的命令适用于 Bash。第一次准备时先取固定版本的引擎和数据。

```sh
tool=tools/modpackscope
git init -q "$tool/inputs"
git -C "$tool/inputs" sparse-checkout set --no-cone '/tools/recipe-graph/profiles/ubnh/data/'
git -C "$tool/inputs" remote add origin https://github.com/Yukk1o/Unbound-New-Horizons.git
git -C "$tool/inputs" fetch --depth=1 --filter=blob:none origin fdd13fc837b7dd8630adb00e701c244b50590cc8
git -C "$tool/inputs" checkout --detach FETCH_HEAD
git clone --no-checkout https://github.com/Yukk1o/ModpackScope.git "$tool/engine"
git -C "$tool/engine" checkout --detach 9f63628db13560036abd0d70407dd525f5114fb7
```

```sh
tool=tools/modpackscope
export RECIPE_CI_PROFILE="$PWD/$tool/profile.json"
export RECIPE_CI_ADAPTER="$PWD/$tool/adapter"
export RECIPE_CI_OUT="$PWD/$tool/out"
python "$tool/engine/ci.py" static --mode incremental --baseline "$tool/baseline"
```

去掉 `--mode incremental --baseline "$tool/baseline"` 可查看全部严格阻断项。增量基线由维护者审查后更新。使用已验证的 `main` 提交生成 `out/ci_baseline.json`，核对差异，记录 `revision` 后单独提交到 `baseline/`。可以省略诊断用的 `coverageDetails`，保留完整的 `groups` 与 `targets`。PR 优先使用目标分支的基线，首次接入时才使用随 PR 提交的基线。
