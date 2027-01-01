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

## V0.4 本机集成与参考源码

下列为调研基线。外部工具在本机独立安装，具体安装版本见 local-data/V04。许可见各源项目，其中装配边界函数使用本地独立安装的嘉立创扩展，本地源标记 UNLICENSED。未随包分发其源码。

- https://github.com/atopile/atopile.git @ 619eda7f777558a3e500dbad9cc2941712881495
- https://github.com/BelfrySCAD/BOSL2.git @ e3d33174a6c971cccd78fd3d7913c18387b89a43
- https://github.com/gumyr/build123d.git @ 9aa1952a300e7f0d6adde258a24af177ad8c9f6b
- https://github.com/zhoushoujianwork/easyeda-agent.git @ 568b54373ee99efe3813911213ef2f5a879b81ef
- https://github.com/uPesy/easyeda2kicad.py.git @ fff10a38619963d7cb1c57d779655a9ea4572e95
- https://github.com/easyeda/eext-pcb-enclosure-generator.git @ 67f62ca5f989733e3b6298918f831b4066e45620
- https://github.com/freerouting/freerouting.git @ 2e71fb2dff238be407acc616f888ea54f118d3ca
- https://github.com/hyl64/jlcmcp.git @ 5e53ddaa07e1763de6c1b17a82aafa2cb1476d4b
- https://github.com/easyw/kicadStepUpMod.git @ 3db98be23aae40413eab041f19de5ab2e168157e
- https://github.com/IRNAS/ppk2-api-python.git @ 6f5cdcc444643f18182022cb2550928aa92854aa
- https://github.com/Prusa3D/PrusaSlicer.git @ e45e1e9d08781ef3aac1bfaed6af4be1e14b23fb
- https://github.com/espressif/pytest-embedded.git @ b715f6567c792a3c84650cc1b4da85f0c45c51fa
- https://github.com/mrWheel/YAPP_Box.git @ aaf0dc7560969da9c57c34f9490dc04ef3715743
