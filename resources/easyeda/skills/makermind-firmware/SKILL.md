---
name: makermind-firmware
description: PlatformIO 构建、真实程序交互仿真和异常恢复
metadata:
  version: "1.0.0"
---
# MakerMind 固件开发

核对 BOM、焊盘映射、供电和外设版本，按真实 MCU 选择 PlatformIO 的 platform、board、framework 和本机可用版本。工程放固件目录，包含 platformio.ini、src。以指定环境调用 buildFirmware，保存 ELF、烧录文件和日志。按芯片选择模拟器。对于 RISC-V 使用 Unicorn 加载 ELF 的可执行段、数据段和全局指针，调用产品实际采样和绘图入口，接入可调时间、输入和故障，验证首读、节流、边界和恢复。仅对有适配的 MCU 运行，明确外设替身。写入文档/固件开发.md，提供启动入口、实际覆盖和实物待测项。以“固件开发成果｜”开头报告。

## 工程核验

调用 firmware，传 environment 为 platformio.ini 环境名。核对编译产物、ELF 架构、串口和烧录条件，编译记录与实机记录分别归档。
按阶段提供的 engineering 入口执行，输入使用工程内相对路径。将详细结果保存到文档层，主对话只显示结论和需要决定的事项。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 buildSummary(dir) 从固件目录提取 PlatformIO 构建结果、内存占用、二进制与 ELF 标识。只在输入齐全时调用，沿用本阶段原有验收要求。
