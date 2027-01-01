# MakerMind 内置技能第三方资料

下列目录保存上游资料、工具和许可文件。内置技能通过 MakerMind 注册表提供服务。

- zhoushoujianwork/easyeda-agent 1.28.0，快照 568b5437。设计方法、原理图章节和 PCB 指导。版权与 MIT 许可见 easyeda-agent/LICENSE。makermind-schematic/references 中的上游章节沿用该许可。
- easyeda/easyeda-eprj3-skill 2.2.13。工程文件、配方及几何工具。许可见 easyeda-eprj3-skill/LICENSE。
- easyeda/easyeda-format-skill 1.5.0。格式参考。许可见 easyeda-format-skill/LICENSE。
- easyeda/easyeda-api-skill、easyeda/extension-dev-skill、easyeda/easyeda-enhanced-schematic-skill。嘉立创接口、扩展开发和符号扇出参考。原始声明保留在对应资料包。
- MakerMind 历史布局布线工具的来源与许可记录见 makermind-pcb/provenance。
- easyeda/spice-model-skill。建模方法与 Apache 2.0 许可见 makermind-simulation/model-guidance.md 和 model-license。
- biosshot/easyeda-copilot。检索模块与 MIT 许可见 makermind-simulation/scripts/copilot/copilot-license。入口已适配 Electron。模型库独立存放，模型许可按来源核查。
- ngspice、spicelib、Lcapy 为本地仿真依赖，使用各自发行包附带的许可。
- PCB 仿真在本机 P9 目录调用 PADEN、嘉立创阻抗代理模型与 gerber2ems（Apache-2.0），KiPIDA（AGPL-3.0），PCB Thermal Lab（MIT），openEMS（GPL-3.0）及 Gerbonara、Shapely 等。PADEN 调整数据类初始化和余切权重，gerber2ems 兼容空参数宏。源码、许可证和修改后的依赖留在本机。
- 固件使用 PlatformIO Core、Arduino ESP32、Unicorn 与 pyelftools。Waveshare EPD_2in9_V2.c 的 WS_20_30 表及许可在工程 src/fonts.h，来源 d28b3c4cfc78eef1c6cd6e6e3013654e449d2864。字模由本机微软雅黑生成，仅供本次本地样机。
- 机械使用 CadQuery、OCP、trimesh 和 Pillow，依赖保留各发行包许可。
- Atlas Render 0.3.0 (HwzLoveDz/Atlas-Render e54d0ac83a38f044c3032739da0396c9596af78e)，GPL-3.0-only，独立进程，源码及许可在 local-data/Atlas-Render。交互查看使用 Three.js 0.180.0 (MIT) 与 CadQuery。
