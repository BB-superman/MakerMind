# Windows x64 运行条件

当前是开发预览版，暂无公开安装包。没有客户端时可以直接[离线验收](../ACCEPTANCE.md)。

| 任务 | 所需环境 |
| --- | --- |
| 桌面工程操作 | Windows x64 与配套 MakerMind 开发版 |
| 读取在线工程 | 嘉立创 EDA 专业版、工程权限和已连接窗口 |
| 智能体分析 | 可访问的模型服务，实际操作还需工具调用支持 |
| 固件与仿真 | 按任务准备本机 PlatformIO 或 ngspice |

PlatformIO 独立安装。缺失时通过工作台的环境检测进入[官方安装指南](https://docs.platformio.org/en/latest/core/installation/index.html)，完成后重新检测，在终端运行 `pio --version` 确认可用。

[快速开始](QUICKSTART.md) · [构建与发布](development/README.md) · [问题反馈](https://github.com/BB-superman/MakerMind-JLCEDA/issues/new/choose)
