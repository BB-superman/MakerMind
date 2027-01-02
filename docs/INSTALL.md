# Windows x64 获取与安装

**当前为开发预览，公开安装程序待发布。** 正式文件通过 [GitHub Releases](https://github.com/BB-superman/MakerMind-JLCEDA/releases) 提供。仓库的 Source code 压缩包只包含源码。

| 准备项 | 何时需要 |
| --- | --- |
| Windows x64 | 在「设置 → 系统 → 系统信息」查看系统类型，最低系统版本待安装版验证 |
| 嘉立创 EDA 专业版 | 打开、读写和检查工程。联调记录使用 4.1.140，访问在线工程还需账号权限 |
| 模型服务 | 对话需要可访问的模型和相应授权，读取工程还需工具调用支持 |
| ngspice、PlatformIO | 分别用于固定电路仿真、适配固件编译 |

## 安装包发布后的操作

1. 在同一版本下下载 `MakerMind-Setup-x64-{version}.exe` 和 `SHA256SUMS.txt`。在下载目录打开 PowerShell，把下方文件名中的版本占位符替换为实际版本。
2. 执行 `Get-FileHash -Algorithm SHA256 -LiteralPath '.\MakerMind-Setup-x64-{version}.exe'`，核对 Hash 与校验文件中同名条目的完整摘要。不同则重新获取文件。
3. 校验一致后运行安装程序，按向导完成安装。计划自动创建桌面快捷方式，首次启动时核对版本，按[连接指南](guides/easyeda.md)检查嘉立创状态。

![嘉立创连接面板 · 开发版组件模拟数据](assets/product/eda.png)

## 升级、换机与卸载

正式版发布前将验证覆盖升级和 Windows「设置 → 应用 → 已安装的应用」卸载流程。升级前关闭客户端，备份工程原件、候选副本和配置目录。升级后从快捷方式启动，核对版本并重开工程。具体保留与清理策略见对应版本说明。

[运行时](../runtime/mm/main.mjs)使用 Electron 用户数据目录，通常位于 `%APPDATA%\MakerMind`，开发配置可使用 `%APPDATA%\makermind-dev` 或指定路径。[查看启动配置](../desktop/src/main/startup/configure-process.ts)。

- `project-library.json` 保存工程索引。请另存实际工程目录及 `workcopies` 中要保留的副本。
- `mm-connections.bin` 保存连接配置，换机时通过[模型设置](guides/models.md)重新授权或从本机 CC Switch 导入，复测连接与工具调用。

## 已有开发资源时构建

准备 Node.js 24 x64、pnpm 和 `local-data/Install/MakerMind-0.2/resources` 中配套的运行资源。该目录未随 Git 分发。缺少资源时，单独克隆无法完成构建。资源齐全后在仓库根目录运行 [build.ps1](../build.ps1)，脚本会重新生成 `dist/MakerMind-0.2`。

[快速开始](QUICKSTART.md) · [安装问题反馈](https://github.com/BB-superman/MakerMind-JLCEDA/issues/new/choose)
