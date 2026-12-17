# 配方图 Docker CI

示例配置让宿主机每分钟检查一次 Yukk1o/Unbound-New-Horizons 的 `codex/recipe-graph` 分支。一次只运行一个任务，忙时的多次提交合并到下一次检查的最新提交。GitHub Actions 仍按工作流中的路径规则独立运行。

## 查看结果

在宿主机的部署目录下执行以下命令。

```sh
cat status.json
tail -40 latest/job.log
tail -40 latest/console.log
cat latest/summary.md
```

`latest` 指向本次任务，`last-good` 指向最近一次成功任务。查看 `status.json` 的 commit 可确认版本。保留最近五次运行和最近一次成功结果。失败后不会重复运行同一提交，可用 `python3 watch.py --force` 手动重跑。加上 `--offline` 可直接使用已拉取的版本。

从本地在工具目录运行以下命令，替换主机名和部署路径，即可离线查看两份图。

```sh
scp -r host:/data/ubnh-recipe-ci/latest/. out/docker
```

- `static/index.html` 使用本次服务端模组集生成的静态图。
- `live/index.html` 使用服务端导出快照修正后的图。
- `runtime_diff.json` 记录差异，`runtime_trend.json` 与上次成功任务比较。首次运行没有基线。
- `latest.log` 和 `server.log` 分别记录 Minecraft 和 KubeJS 日志。

双击任一 `index.html` 进入「检查报告」。门禁按图展示，双图对账使用同一次服务端快照。需要物品贴图时，在本机通过「游戏资源」添加实例，或在工具目录执行 `python ci.py run game_resources out/docker/live/index.html --game-dir "本地实例目录"`。无需将客户端、贴图或游戏目录挂载到 CI。

## 部署

在 Linux 宿主机上准备 Git、Python 3.11 或 3.12、cron 和 Docker，使用有 Docker 权限的专用部署账户。在独立目录中放置经过审阅的 `watch.py` 和 `worker.sh`。分支提交不会自动更新宿主机脚本。更新脚本时须重新部署，保持 LF 换行。升级时一起更新 `watch.py` 和 `worker.sh`，并准备宿主机配置。旧版仍调用已迁移的顶层脚本。

将 [host.example.json](host.example.json) 复制到部署目录的 `host.json`，核对仓库 URL、完整分支引用、镜像、容器名和配置路径。`profile` 相对于容器内的工具目录。宿主机只读取部署目录的配置，容器按选中的项目配置输出 `export-name.txt` 和对应的服务端快照。切换项目时使用独立部署目录，避免混用缓存和历史基线。

1. 运行 `git init --bare repo.git` 和 `docker pull node:22-bookworm-slim`。
2. 准备与 Debian 12 容器兼容的 `runtime/java/bin/java`、`javac`（JDK 21）、`runtime/bin/python`（3.11 或 3.12）及 `runtime/lib` 中的标准库和动态依赖。
3. 将 [project.json](../project.json) 锁定的 [ModpackScope 发行 ZIP](https://github.com/Yukk1o/ModpackScope/releases) 放在 `runtime/engines/`，保留原文件名。每轮由 `RECIPE_CI_ARCHIVE=/opt/ci/engines` 读取并校验摘要和提交。升级时可预置多个版本，无需给容器开网。
4. 按 [GitHub 工作流](../../../.github/workflows/recipe-graph.yml) 下载 TEST-0.2.3 发布包到 `cache/release.zip`，在 `cache/base` 安装 NeoForge 21.1.267 并用 `python tools/recipe-graph/ci.py run installer_check cache/base` 检查日志。保留 `cache/base/libraries`。每轮重新校验发布包 SHA-256，从包中提取模组并应用仓库内的魔改覆盖。升级整合包时同步更新缓存及版本配置。
5. 仅在已阅读并接受 [Minecraft EULA](https://aka.ms/MinecraftEULA) 且有授权的部署目录执行 `touch eula.accepted`。删除此文件可阻止后续启动。
6. 运行 `python3 watch.py --force` 验证。通过后用 `crontab -e` 添加下面一行，按实际部署目录调整。

```cron
* * * * * /usr/bin/python3 /data/ubnh-recipe-ci/watch.py >> /data/ubnh-recipe-ci/poll.log 2>&1
```

宿主机只拉取指定分支并导出 Git 归档。测试和模组代码在一次性非 root 容器内执行，无外网、无端口映射，不挂载 Docker 套接字。运行时、缓存和源码归档只读，工作目录使用内存文件系统。容器限 6 核、12 GiB，超时 25 分钟。停用自动检查时删除对应的 cron 行。
