"""ModpackScope · 探索整合包的配方和任务，追踪首件来源，检查回归。"""
import argparse
import sys

import ci


def main():
    commands = {
        "analyze": (["analyze"], "采集、分析并导出离线报告，不执行 CI 门禁"),
        "query": (["run", "diagnose"], "从本地报告查询物品、任务、循环和来源，返回 JSON"),
        "mcp": (["run", "mcp"], "以 stdio 提供只读 MCP 查询"),
        "check": (["static"], "生成报告并执行静态门禁"),
        "packs": (["packs"], "校验、导入和列出规则包或声明式模组扩展"),
        "plugins": (["plugins"], "发现和锁定受信任的 Python 插件"),
    }
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    for name, (_, description) in commands.items():
        sub.add_parser(name, help=description, add_help=False)
    command = parser.parse_args(sys.argv[1:2]).command
    sys.argv[1:2] = commands[command][0]
    return ci.main()


if __name__ == "__main__":
    raise SystemExit(main())
