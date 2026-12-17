# 配方检查 CI

检查 UBNH 的配方可达性、任务旁路、产量异常和依赖循环。静态检查使用仓库快照和 KubeJS 沙箱，运行时检查额外启动临时服务端，核对实际配方并执行交互测试。

## 快速开始

在仓库根目录使用 Python 3.12 和 Node.js 22 执行以下命令。静态检查无需安装 Minecraft。

```sh
python -m unittest discover -s tools/recipe-graph
python tools/recipe-graph/ci.py static
```

打开 `tools/recipe-graph/out/index.html`，从同一目录切换「检查概览」「配方图」「任务图」。点概览里的阻断项查看依赖链和首件证据。配方图中点击原料展开来源、点击产物展开用途，任务和报告里的物品也能原地展开。地址末尾加 `#report`、`#recipes` 或 `#quests` 可直接进入对应视图。

本地命令默认全量严格检查。退出码 5 表示 CI 检查未通过，详见 `out/ci_trend.md` 和 `out/cycle_report.md`。退出码 2 也可能来自严格掉落检查，详见 `out/mob_drops_report.md` 和控制台日志。

GitHub 和 Docker 默认执行增量检查。要在本地复现首次增量检查，执行 `python tools/recipe-graph/ci.py static --mode incremental --baseline tools/recipe-graph/profiles/ubnh/baseline/static`。后续使用同分支成功产物中的对应目录。详见[基线说明](docs/reference.md#统一-ci-基线)。

## 用自己的游戏资源查看报告

在网页点「游戏资源 → 选择游戏目录」，选择含 `mods` 的实例。若启动器分开存放资源，可继续添加共享 `assets` 目录、同版本客户端 JAR、KubeJS 资源或资源包 ZIP。点击「加载资源」后可保存带贴图的 HTML 副本。原报告和 CI 结果不变。

也可以在工具目录用以下命令给已有报告生成 `index.local.html`。将路径换成自己的游戏目录。默认 CI 不附带本地贴图，副本仅供本地查看。更多参数与限制见[本地游戏资源](docs/reference.md#本地游戏资源)。

```sh
python ci.py run game_resources out/index.html --game-dir "D:/Minecraft/实例" --game-dir "D:/Minecraft/.minecraft"
```

## AI 排查

在工具目录运行 `python ci.py run diagnose ci --out out/live` 查看本图门禁、阻断 ID 和解析覆盖变化。用 `python ci.py run diagnose first kubejs:graphite_electrode --out out/live` 查看机器实测、被停用的来源和其他首件线索。`--out` 也可指向下载的 `index.html`。

在工具目录用 `python ci.py run diagnose startup ltxi:t2_circuit` 自动搜索循环组内最少需要补入的设备。用 `python ci.py run diagnose joint ltxi:t2_circuit --seed kubejs:epoxy_fiberglass_substrate --seed kubejs:chip_die` 比较单独与联合补入的影响。用 `python ci.py run diagnose first ltxi:t2_circuit` 核对 T2 电路全部路线的共同缺口及实测样本。用 `python ci.py run diagnose summary` 读取已有 HTML 报告。用 `python ci.py run diagnose trace unbound:advanced_assembler --limit 8` 追踪缺失前置。所有查询输出 JSON，支持用 `--out` 指定本地报告或下载的 CI 产物。用 `python ci.py run diagnose impact --changes profiles/ubnh/impact-example.json` 试算改动对产线和任务的影响。用 `python ci.py run diagnose suggest unbound:advanced_assembler` 搜索允许范围内改动最少的解锁方案。可选的本地 MCP 服务提供相同的查询、模拟和建议能力。详见 [AI 排查指南](docs/ai.md)。

## 按需运行

```sh
cd tools/recipe-graph
python ci.py run --help
python ci.py run quest_check --help
python ci.py collect --out out/debug
python ci.py render --out out/debug
python ci.py run cycle_gate out/debug
```

- `static` 依次执行采集、分析、网页导出和循环检查。
- `collect --server <实例目录> --compare` 使用实例的模组与已有服务端导出文件对账。省略 `--compare` 可在服务端启动期间采集。
- `render` 读取指定目录的配方集并生成报告。单独运行后需另行执行循环检查。
- 旧命令如 `python collect.py --mods ...` 改用 `python ci.py run collect --mods ...`。新增单步命令时在 `ci.py` 的 `COMMANDS` 注册模块，并支持 `--help`。

## 目录与维护

| 目录 | 内容 |
| --- | --- |
| [profiles/ubnh](profiles/ubnh/) | 发布包、版本、机器、任务、白名单、模拟场景和服务端交互探针 |
| [recipe_graph/adapters](recipe_graph/adapters/) | 显式注册包专用的解析规则、交互测试和服务端补丁 |
| [recipe_graph/collection](recipe_graph/collection/) 和 [js](js/) | 采集数据包、任务和本地化名称，执行 KubeJS 沙箱 |
| [recipe_graph/extensions](recipe_graph/extensions/) | 按模组 ID 加载特殊规则，见[扩展边界](docs/adapters.md#扩展边界) |
| [recipe_graph/sources](recipe_graph/sources/) | 采掘、世界生成、生物生成和特殊获取方式 |
| [recipe_graph/graph](recipe_graph/graph/) | 归一化、建图、设备与结构前置、可达性模拟 |
| [recipe_graph/checks](recipe_graph/checks/) | 任务、产率、循环与交互检查 |
| [recipe_graph/server](recipe_graph/server/) 和 [runtime](recipe_graph/runtime/) | 临时服务端准备、日志、运行时建图、对账与趋势 |
| [recipe_graph/reporting](recipe_graph/reporting/) 和 [web](web/) | 离线网页生成和前端资源 |
| [data](data/) 和 [tests](tests/) | 已提交的数据快照和自动化测试 |
| [docker-ci](docker-ci/) 和 [GitHub Actions](../../.github/workflows/recipe-graph.yml) | 两套执行环境及调度配置 |
| [legacy](legacy/) | 保留的旧版 Node.js 分析工具 |
| `out/` | 本地报告与中间文件，Git 忽略 |

默认配置见 [ci_profile.json](profiles/ubnh/ci_profile.json)。环境变量 `RECIPE_CI_PROFILE` 可指定其他配置，配置引用的规则文件路径相对该配置解析。完整流程目前只验证过 UBNH。新项目可从 [适配指南](docs/adapters.md) 和 [最小隔离测试](tests/core/test_profile.py) 开始。路径常量集中在 [paths.py](recipe_graph/paths.py)。

具体规则、快照刷新和报告格式见 [检查参考](docs/reference.md)。部署见 [Docker CI](docker-ci/README.md)。升级到此目录结构时，请同步更新独立部署的 `watch.py` 和 `worker.sh`，根据示例创建 `host.json`。
