![MakerMind · 造物者 · 赋形于未有](docs/assets/makermind-cover.jpg)

<h1 align="center">MakerMind · 造物者</h1>
<p align="center"><strong>面向创造者的 AI 原生硬件开发平台。</strong><br>
用自然语言设计硬件，让电路、结构与程序协同开发。</p>

<p align="center"><a href="docs/QUICKSTART.md">快速开始</a>　·　<a href="docs/FEATURES.md">功能总览</a>　·　<a href="docs/README.md">使用文档</a>　·　<a href="ROADMAP.md">开发路线</a>　·　<a href="docs/GALLERY.md">功能图册</a></p>
<p align="center">Windows x64　/　嘉立创 EDA 专业版　/　开发预览 · 安装包待发布　/　<a href="README.en.md">English</a></p>

[![工作台 · 工程导航、原理图、检查与 AI 对话](docs/assets/product/workbench.png)](docs/GALLERY.md)

工作台实拍来自脱敏、调色后的测试工程。下方海报使用客户端组件和模拟数据。

| [说出想法，整理成图纸](docs/guides/first-project.md) | [对着当前图纸提问](docs/guides/ai-chat.md) |
| --- | --- |
| [![说出想法，整理成图纸](docs/assets/product/poster-intent.jpg)](docs/assets/product/poster-intent.jpg) | [![对着当前图纸提问](docs/assets/product/poster-inspect.jpg)](docs/assets/product/poster-inspect.jpg) |
| 从用途和供电开始。逐项确认需求卡后，用已支持的电路模块生成能在嘉立创继续编辑的工程。 | 选中图页，问一个引脚连到了哪里。AI 可以结合器件清单和连接记录解释信号路径。 |

| [逐项决定改什么](docs/guides/editing.md) | [让外壳和固件跟上电路改版](docs/guides/verification.md) |
| --- | --- |
| [![逐项决定改什么](docs/assets/product/poster-revision.jpg)](docs/assets/product/poster-revision.jpg) | [![让外壳和固件跟上电路改版](docs/assets/product/poster-integrate.jpg)](docs/assets/product/poster-integrate.jpg) |
| 锁定要保留的位置，核对器件显示值或坐标的前后差异。确认后在副本执行，随时回看检查点。 | 在适配模板中，用同一版板框和器件坐标定位开孔，按引脚映射核对固件信号。 |

| [在打样前找到疑点](docs/guides/verification.md) | [按任务选择模型](docs/guides/models.md) |
| --- | --- |
| [![在打样前找到疑点](docs/assets/product/poster-verify.jpg)](docs/assets/product/poster-verify.jpg) | [![按任务选择模型](docs/assets/product/poster-models.jpg)](docs/assets/product/poster-models.jpg) |
| 比对电路图和印制电路板（PCB）的连接。分压与阻容电路还可用固定仿真测试台核对手算结果。 | 接入自己的模型服务，分别测试对话和工具调用，再在对话中切换已启用的模型。 |

## 从想法到工程交付

```mermaid
flowchart LR
    A[描述想法] --> B[确认需求] --> C[生成工程] --> D[对话改版] --> E[检查与仿真] --> F[整理交付资料]
    E --> D
```

[提问](docs/guides/ai-chat.md) · [需求卡](docs/guides/first-project.md) · [模块生成](docs/guides/first-project.md) · [副本改版](docs/guides/editing.md) · [检查与仿真](docs/guides/verification.md) · [交付资料](docs/guides/recovery.md)

工程生成受模块库限制。交付资料记录已完成的检查和待验证项，投产前仍需工程审查与实物测试。

## 快速开始

1. [查看获取方式与环境要求](docs/INSTALL.md)，准备 Windows x64 和嘉立创 EDA 专业版。
2. [连接 AI 模型](docs/guides/models.md)，确认能发送消息和调用工具。
3. [新建或打开工程](docs/guides/first-project.md)，第一次可以先选「只讨论」。

[常见问题](docs/FAQ.md) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/BB-superman/MakerMind/issues/new/choose)
