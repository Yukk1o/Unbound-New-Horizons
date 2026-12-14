# KubeJS 脚本与资源

本目录是《无边界：新视野》整合包的 KubeJS 配置，包含本项目自研的脚本、数据包与资源包。
直接复制到游戏实例的 `.minecraft/versions/<版本>/kubejs/` 即可使用。

## 目录结构

- `server_scripts/`（166 个）：配方改写、标签、战利品、多方块结构与服务端事件。文件名 `zz_`/`zzz_` 开头的是最后加载的收尾补丁。
- `startup_scripts/`（60 个）：物品/流体/方块/material 注册，游戏启动时加载。
- `client_scripts/`（4 个）：JEI 隐藏与提示、tooltips 等客户端事件。
- `data/`（305 个）：数据包——配方、标签、世界生成、战利品表、维度与行星类型定义。
- `assets/`（772 个）：资源包——`kubejs` / `unbound` / `unboundmm` / `new_horizoncore` 四个命名空间下的自制贴图、模型、blockstate、语言文件。

## 未收录内容

以下内容未上传，均为非自研或非运行必需：

- 第三方模组命名空间的提取/覆盖素材（`abyssia` 全景图、`spaceploitation` 行星贴图、`mekanism` / `ltxi` / `immersiveengineering` 等），版权归各自原作者。
- 所有 `.bak_*` / `*_bak_*` 备份文件与目录。
- 废弃/停用脚本目录（`disabled_scripts` / `retired_*` / `tmp_look`）。
- KubeJS 运行时产物（logs / exported）。

## 重载

- 配方与标签：`/reload` 或 `/kubejs reload server_scripts`
- 注册类脚本：`/kubejs reload startup_scripts`（部分注册需重启游戏）
- 客户端脚本：`F3+T` 或 `/kubejs reload client_scripts`
