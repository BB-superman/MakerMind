<p align="center"><img src="docs/assets/MakerMind-logo.png" width="72" alt="MakerMind"></p>
<h1 align="center">MakerMind · 造物者</h1>
<p align="center"><strong>面向嘉立创 EDA 的 AI 硬件开发工作台</strong><br>
Windows x64　·　JLCEDA Pro　·　开发预览版</p>
<p align="center"><a href="docs/QUICKSTART.md">快速开始</a>　·　<a href="https://github.com/BB-superman/MakerMind-JLCEDA/releases/download/evidence-fd070621/MakerMind-Verification.mp4">80 秒验证回放</a>　·　<a href="ACCEPTANCE.md">演示与验收</a>　·　<a href="docs/architecture/README.md">技术架构</a>　·　<a href="docs/GALLERY.md">工程案例</a>　·　<a href="README.en.md">English</a></p>
<p align="center">#嘉立创EDA AI生态热身赛</p>

![嘉立创工程树、智能体需求分析和阶段成果](docs/assets/showcase/workspace.png)

实机界面 · STM32F407 运动控制板。左侧选择工程，中间与智能体讨论电源和接口约束，右侧复核待确认的需求。

## 快速体验 · PCB 网络与固件 GPIO 映射审查

在 MakerDeck Mini 工程中，为什么 U1 的第 39 号焊盘对应固件里的 GPIO 1？让智能体沿 SW1 → KEY1 → U1 追踪连接，给出符号引脚和代码位置，再用独立脚本核对答案。

在仓库根目录运行。仅需 Node.js 22+，无需安装依赖、连接模型或启动 EDA。

```sh
node scripts/check-makerdeck.mjs
node scripts/check-makerdeck.mjs --self-test
node scripts/check-makerdeck.mjs --json
```

第一条核对 **74 个 PCB/BOM 位号、12 路输入**。第二条在内存中交换 KEY1 和 KEY2 的引脚并确认能检出错误。第三条输出 JSON。

[复现步骤与参考答案](ACCEPTANCE.md) · [检查器源码](scripts/check-makerdeck.mjs) · [验证记录](docs/validation/README.md)

## 智能体如何参与工程

选择目标工程与图页，先要求智能体只读分析并列出依据。核对网络、器件和文件位置后，在副本上审核变更，最后比较工具返回值和独立检查结果。离线检查只验证样例数据，尚未验证智能体自主完成全过程。

| 能力 | 状态 | 验证范围 |
| --- | --- | --- |
| 智能体接入 | 实验性 | 对话与工具调用分开测试 |
| 嘉立创 EDA | 需外部工具 | 专业版窗口、工程与图页 |
| PCB 与固件 | 已验证 | MakerDeck 离线映射 |
| 固件编译 | 已验证 | 晨露 Air，外部 PlatformIO，ESP32-C3 |
| 原理图仿真 | 需外部工具 | ngspice，限适配电路 |
| PCB 仿真 | 实验性 | 逐项核对求解器与边界条件 |
| 机械设计 | 需外部工具 | CAD 模型与试装 |
| 整机交付 | 实验性 | 人工复核交付清单 |
| 无人值守全流程 | 规划中 | 暂无端到端验收 |

## 系统架构

```mermaid
flowchart TD
  W["MakerMind Desktop"] --> A["Agent · 工程上下文"]
  A --> T["工具适配与执行"]
  T --> E["JLCEDA Pro"]
  T --> F["PlatformIO"]
  T --> S["仿真与结构工具"]
  E & F & S --> R["工程文件与验证记录"]
  R --> W
  R -.-> X["规划中 · 自动整机验收"]
```

[运行时与工具边界](docs/architecture/README.md) · [九阶段工作流](docs/workflows/README.md)

## 工程案例

| MakerDeck Mini | 晨露 Air |
| --- | --- |
| ![MakerDeck](docs/assets/showcase/deck-board.jpg) | ![Dew Air](docs/assets/showcase/dew-assembly.jpg) |
| [四层宏键盘 · 12 路输入映射](ACCEPTANCE.md) | [环境终端 · 外壳与主板试装](docs/case-studies/dew.md) |

## 安装与开发

桌面版需要配套运行资源，目前没有公开安装包。PlatformIO 由用户单独安装，工作台提供检测与安装入口。

[Windows 环境](docs/INSTALL.md) · [工具接入](docs/integrations/README.md) · [贡献指南](CONTRIBUTING.md) · [路线图](ROADMAP.md) · [Issues](https://github.com/BB-superman/MakerMind-JLCEDA/issues)
