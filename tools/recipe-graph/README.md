# 用 ModpackScope 分析 UBNH

本目录维护 UBNH TEST-0.2.3 的整合包规则、快照、临时服探针和接入测试。通用分析器、模组扩展、离线网页与 AI 查询由独立项目 [ModpackScope](https://github.com/Yukk1o/ModpackScope) 发布。本项目固定使用 [v0.1.0-alpha.1](https://github.com/Yukk1o/ModpackScope/releases/tag/v0.1.0-alpha.1)。

## 本地查看

在仓库根目录用 Python 3.11 或 3.12 和 Node.js 22 运行。静态分析使用已提交的快照和 KubeJS 脚本，无需启动游戏。

```sh
python tools/recipe-graph/ci.py test
python tools/recipe-graph/modpackscope.py analyze
python tools/recipe-graph/modpackscope.py query trace minecraft:crafting_table --out tools/recipe-graph/out/index.html
```

打开 `tools/recipe-graph/out/index.html`，从侧栏切换检查报告、配方图和任务图。点击物品可以直接展开上下游，点「游戏资源」可从本机实例加载贴图。语言切换保留游戏内的原始任务标题和日志。

首次启动会下载 [project.json](project.json) 指定的发行 ZIP，核对 SHA-256 和 Git 提交后解压到 `.engine/`。`python tools/recipe-graph/ci.py engine-path` 显示引擎位置。离线环境用 `RECIPE_CI_ARCHIVE` 指向同名 ZIP 或存放它的目录。若要联调引擎源码，显式将 `RECIPE_CI_ENGINE` 指向经过审阅的 ModpackScope 根目录。该选项优先于缓存并跳过发行包校验，验证正式版本前请清除它。

## 复现门禁

```sh
python tools/recipe-graph/ci.py static --mode incremental --baseline tools/recipe-graph/profiles/ubnh/baseline/static
```

这个命令使用仓库里的初始参考快照。持续运行时 GitHub 和 Docker 优先使用同分支最近一次成功产物。失败报告只用于趋势。省略 `--mode` 和 `--baseline` 运行本地严格检查。

返回 `5` 时看 `out/gate.json` 的阻断 ID 和 `out/ci_trend.md`，返回 `2` 时先排查参数和 `out/mob_drops_report.md`。仅运行 `analyze` 生成的报告没有门禁结论。服务端检查还会对同一次导出的静态图与运行时图进行对账。完整结果见 `out/live/index.html`、`out/runtime_diff.json` 和 `out/graph_diff.json`。

## 规则和接入

| 目录 | 维护内容 |
| --- | --- |
| [profiles/ubnh](profiles/ubnh/) | 物品、任务、机器、维度、别名、白名单、发布包与版本 |
| [adapter](profiles/ubnh/adapter/) | UBNH 专属模组扩展、MMCR 附加条件、探针和临时服兼容处理 |
| [data](profiles/ubnh/data/) 和 [baseline](profiles/ubnh/baseline/) | 输入快照和分图初始基线 |
| [tests/ubnh](tests/ubnh/) | 用锁定的独立引擎核对整合包证据和离线报告 |
| [GitHub 工作流](../../.github/workflows/recipe-graph.yml)、[基线脚本](github-ci/) 和 [Docker CI](docker-ci/) | 触发条件、产物保留、部署和离线缓存 |
| [legacy](legacy/) | 旧版 Node.js 分析工具，仅供历史复查 |

[适配器与升级](docs/adapters.md) · [UBNH 证据和命令](docs/reference.md) · [AI 排查](docs/ai.md) · [引擎开发文档](https://github.com/Yukk1o/ModpackScope/blob/v0.1.0-alpha.1/docs/development.md)
