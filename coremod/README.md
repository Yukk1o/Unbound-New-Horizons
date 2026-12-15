# new_horizoncore（Unbound: New Horizon Core）

Unbound: New Horizon 整合包的自研附属模组，modid `new_horizoncore`。
本目录是其**全部 Java 源码与资源**，以 [CC BY-NC-SA 4.0 协议](../LICENSE) 发布：允许修改与再分发，须署名并以相同方式共享，禁止商用。

## 它是什么

把原本写在 KubeJS 脚本与上游 mod jar 补丁里的内容，逐步迁进一个独立附属模组，降低上游大版本更新时的维护成本。包含自研机器、多方块结构、物品、注册、Mixin 与配套资源。

## 目录结构

```
coremod/
├── build.py                    # 本地构建脚本（不依赖 Gradle）
├── src/main/java/              # Java 源码
└── src/main/resources/         # 资源（assets / data / META-INF/neoforge.mods.toml / mixins.json）
```

## 构建

`build.py` 复用已验证的 javac 直编方案（不走 Gradle）：从本地 Minecraft 实例的 `libraries/` 与 `mods/` 收集 classpath，编译后手工打 jar。

```bash
python build.py            # 编译 + 打包到 dist/
python build.py --dry      # 只编译
python build.py --install  # 编译 + 打包 + 复制进 mods/
```

> 注意：`build.py` 内的 `MC_ROOT` / 库路径指向本机游戏实例（原开发环境为 `F:/Unbound/.minecraft/versions/1.21.1-NeoForge_21.1.267/`）。在其他机器上构建时，需按本地路径修改脚本顶部的路径常量。

## 依赖

- Minecraft 1.21.1 / NeoForge 21.1.267 / Java 21
- KubeJS、MBD2、LDLib2、LTX 等（详见 `src/main/resources/META-INF/neoforge.mods.toml`）

## 授权

CC BY-NC-SA 4.0 —— 见仓库根目录 [LICENSE](../LICENSE)。© 2026 moltea and the Unbound: New Horizon contributors。允许学习、修改、复用与二次分发（须署名、注明修改、相同方式共享）；禁止任何商业用途。永久免费、不开设官方服务器。
