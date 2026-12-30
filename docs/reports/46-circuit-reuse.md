# 46 · 温湿度计立项与参考电路

## 先找可复用电路

按整机、功能模块、芯片数据手册顺序核对。优先沿用匹配器件、封装、供电和接口的已有连接。确定来源、许可、原理图版本、变更和验证办法，再决定是否导入。没有对应原图的网络保留待核实，禁止把相似板的引脚直接套用。以下只记录工程事实和出处，未分发第三方图纸。

| 来源 | 已核实的用途 | 复用限制 |
|---|---|---|
| [ThermoBox](https://github.com/Focursed/ThermoBox/tree/9a9a676d82c4e7e074f3834e1db675c634c86768) | 整机对照。固件使用 C3-WROOM-02，SHT40 和 OLED 共用受控电源，GPIO6/7 接总线。传感器远离热源 | 与 SHT30 型号不同。未见明确整机许可，只参考架构 |
| [LOLIN SHT30 Shield 2.1.0](https://www.wemos.cc/en/latest/_static/files/sch_sht30_v2.1.0.pdf) | U1 SHT30-DIS，C1 100 nF，R1/R2 4.7 kΩ 经跳线连接，R3/R4 4.7 kΩ 分别用于 ADDR 和 NRST | 原图公开，未确认可再分发。原图 SHA-256 CEE1F3CBA0FC85F0712A5224223771085451E01CFD750F4B890D3EE7E87C87C1 |
| [SHT30 数据手册](https://www.wemos.cc/en/latest/_static/files/sht30-dis_datasheet.pdf) | 表 7，ADDR 接 VSS 为 0x44，接 VDD 为 0x45，不能悬空。7 脚建议接地，裸露焊盘内部接 VSS | 裸芯片与模块跳线分别核实 |
| [Adafruit QT Py ESP32-C3](https://github.com/adafruit/Adafruit-QT-Py-ESP32-C3-PCB/tree/8618fb52d806fb184ec5807490db0a9b084ffa9c) | Eagle 原理图 U2 的 GPIO5、GPIO6 分别接 SDA、SCL，连接 CONN1 与 JP1 | CC BY-SA 3.0，仅该板型 |
| [Adafruit OLED](https://github.com/adafruit/Adafruit-128x64-Monochrome-OLED-PCB/tree/51ef8e242dcf460d5effc298d8565110624e6b23) | 0.96 英寸 128×64 STEMMA QT 版本 R3 外侧两路 10 kΩ 接 VCC，另两路在电平转换内侧 | CC BY-SA 3.0。不能将内外侧上拉简单并联 |
| [Adafruit SHT31-D](https://github.com/adafruit/Adafruit-SHT31-Sensor-Breakout-PCB/tree/00cb07abd32b2a1bcfb4534cd69d71cc91630a36) | STEMMA QT 版本 R5 为四路 10 kΩ，包含 ADDR 下拉和双线上拉 | CC BY-SA 3.0，作为同系列交叉对照 |
| [OLIMEX ESP32-C3-DevKit-Lipo](https://github.com/OLIMEX/ESP32-C3-DevKit-Lipo/tree/5d93e79d46cf3b05782d9fe0f95a8a2e1ca6abbe) | Rev D 有 KiCad 源图，供后续电池方案查询 | 硬件 CERN-OHL-S-2.0，未引入 |

若两块模块的外侧都接 3.3 V 且仅有 4.7 kΩ 与 10 kΩ 两组上拉，每根线等效约 3.20 kΩ。实际应检查模块版本、其他上拉、总线电容、速率和低电平灌电流。当前未核实具体购入屏幕的 I²C 地址。

## 本轮验证

60ad8d0b 在 Windows、Node 24.24.0 隔离桌面使用 gpt_pro / gpt-6.3-astra。输入 USB 供电、OLED、SHT30 的桌面温湿度计并锁定屏幕及 USB，确认立项 V1。追加右侧温标按键并保存 V2。重启后通过同会话 IPC 读取相同计划 ID、九个任务、两项锁定与右侧开孔影响。日志 local-data/definition14.log、restart14.log。立项版本独立于 EDA 工程，未执行整机布板，未产生云端写入。

3c805a3a 再次用桌面端从 V1 追加到 V2，计划显示三条可选电路参考和原锁定项，未自动写入器件。见 local-data/definition15.log。45 项定向测试通过。Windows 测试包 MakerMind-M13.1-Online-3c805a3a-Windows-x64.zip，385325381 字节，全量解码通过，SHA-256 F354D8589DDFAF8F490516282F3B7F97CB3AE4B683362034C8D6823DA8575E3A。

## 分压与低通的连接复用

以 [PySpice 固定版本](https://github.com/PySpice-org/PySpice/tree/fe08718d5a1a9af94576b5aef1fa81910f09b037/examples) 的 spice-examples/voltage-divider.cir 和 filter/low-pass-rc-filter.py 为独立拓扑依据。上游附 GPL v3 许可文本。本次仅核对电路关系，未复制或分发上游源码，未引入 Python 依赖。

生成继续使用嘉立创官方 divider 和 rc-lowpass。模型按需求选参数，避免照搬示例的 9k/1k 或 1k/1µF。官方配方完成网络映射后，检查输入、中点、地彼此独立，支路连接到中点，并核对官方配方增加的测试点或两组接口。通过后沿用原有参数化 ngspice 测试台。该步骤无法验证实际负载、PCB 布线或任意网表。

14 项定向测试通过。既有分压会话清单和 RC 工程 skeleton 各回放通过一份。本次没有新增云工程或执行云端写入。

## M14 模块转接板草稿

复用官方 MIT 配方 i2c-sensor 的四针接口和 button-debounce 消抖网络，通过既有 BlockService 调用官方 geometry 与 schematic-only。QT Py ESP32-C3 原图 JP1.2 为 A1/GPIO3，供可选按键使用。外部 SHT30 与 OLED 模块用跳线连接。没有使用通用五脚传感器替代 SHT30，也未复刻开发板。新建的本地原理图是独立候选，不能替代云端整板。未添加依赖。
