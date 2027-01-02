![MakerMind · MakerDeck Mini + Dew Air](docs/assets/showcase/hero.jpg)

<h1 align="center">MakerMind · 造物者｜嘉立创EDA 硬件设计智能体</h1>
<p align="center"><strong>用自然语言设计硬件，配合嘉立创 EDA 专业版完成工程审查</strong><br>
从需求、原理图和 PCB，走到能编译的固件与可打印的外壳。</p>

<p align="center">#嘉立创EDA AI生态热身赛</p>

<p align="center"><a href="ACCEPTANCE.md">动手验收</a>　·　<a href="docs/GALLERY.md">工程图册</a>　·　<a href="docs/FEATURES.md">功能范围</a>　·　<a href="docs/INSTALL.md">Windows 环境</a>　·　<a href="README.en.md">English</a></p>

## 两件作品，从外观到主板

| [MakerDeck Mini · 六键双旋钮四层板宏键盘](ACCEPTANCE.md) | [晨露 Air · 温湿度闹钟](docs/GALLERY.md) |
| --- | --- |
| ![宏键盘整机渲染](docs/assets/showcase/deck.jpg) | ![晨露 Air 整机渲染](docs/assets/showcase/dew.jpg) |
| ![宏键盘主板与双编码器](docs/assets/showcase/deck-board.jpg) | ![晨露 Air 主板与显示接口](docs/assets/showcase/dew-board.jpg) |
| 从按键焊盘追到固件数组，复查 12 路输入。 | 对照屏幕、支架和板框，检查装配空间。 |

图片为工程渲染，实物性能仍需验证。[查看装配分解图与工作流原型 →](docs/GALLERY.md)

## 嘉立创 EDA Agent 赛道 · 从一颗按键追到一行固件

**如果两个按键的功能互换，先查线路还是先改代码？** 让智能体沿着 SW1 找到 KEY1、主控第 39 号焊盘和 GPIO 1，再对照固件输入数组。仓库提供原始工程、核对答案和一个故意接错的反例。

[开始演示与验收](ACCEPTANCE.md)　·　[查看嘉立创工程](resources/product-cases/deck/设计/键盘.eprj3)　·　[阅读固件](resources/product-cases/deck/固件/src/main.cpp)　·　[观看产品短片](resources/product-cases/deck/文档/产品宣传片.mp4)

在仓库根目录运行以下命令即可离线核对 74 个位号和 12 路输入。只需 Node.js 22+，无需安装客户端或配置模型。结果不覆盖 DRC 和实物测试。

```sh
node scripts/check-makerdeck.mjs
node scripts/check-makerdeck.mjs --self-test
```

## 晨露 Air · 为什么先试印一颗按键？

屏幕和按键都装在前盖上。如果按键在开孔中卡住，即使电路正常，闹钟也很难操作。先试印前盖和一颗按键，检查回弹，再决定是否打印其余零件。

| 工程问题 | 打开哪份资料 | 重点核对 |
| --- | --- | --- |
| 峰值负载时，供电路径的压降如何变化？ | [PCB 仿真报告](resources/product-cases/dew/文档/电路验证/报告.md) | 对照 0.55 mA 低负载与 320 mA 峰值工况 |
| 外壳和支架需要多少空间？ | [装配与打印](resources/product-cases/dew/文档/结构验证/装配与打印.md) | 区分外壳尺寸与装好支架后的占用空间 |
| 换一台打印机能沿用原参数吗？ | [七件套切片参数](resources/product-cases/dew/文档/结构验证/切片参数.json) | 按自己的喷嘴、材料和支撑设置重新切片 |

## 智能体怎样推进工程

[当前工作流](runtime/mm/product-stages.mjs)包含九个阶段，原理图仿真、PCB 仿真、固件和结构设计可按项目需要选用。

| 阶段 | 让智能体做什么 | 人来确认什么 |
| --- | --- | --- |
| 需求分析 → 电路设计 → 原理图仿真 | 整理接口与电源约束，提出电路方案 | 器件选型、供电条件和仿真假设 |
| PCB 设计 → PCB 仿真 | 结合板框与网络检查布局和供电路径 | 原生 DRC 结果、走线和未验证项 |
| 固件开发 → 结构设计 | 对照引脚表、板框与器件位置 | 编译记录、开孔位置和装配间隙 |
| 综合验证 → 整机交付 | 汇总工程文件和检查结果 | 仍需上板、试装与实测的项目 |

[模型接入](docs/guides/models.md) · [工程改版](docs/guides/editing.md) · [检查与仿真](docs/guides/verification.md) · [交付与恢复](docs/guides/recovery.md)

## 快速开始

1. [查看获取方式与环境要求](docs/INSTALL.md)，准备 Windows x64 和嘉立创 EDA 专业版。
2. [连接 AI 模型](docs/guides/models.md)，确认能发送消息和调用工具。
3. [新建或打开工程](docs/guides/first-project.md)，第一次可以先选「只讨论」。

[常见问题](docs/FAQ.md) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/BB-superman/MakerMind-JLCEDA/issues/new/choose)
