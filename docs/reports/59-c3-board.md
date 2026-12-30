# M14.1 ESP32-C3 与 SHT30 六功能区组合原理图

复用 [46 号清单](46-circuit-reuse.md) 的 Adafruit QT Py ESP32-C3 固定版 8618fb52（CC BY-SA 3.0）作为 GPIO5/6、原生 USB、EN、CC 和 AP2112K 接法参考。仅核对电路关系，不打包上游图纸。复用 58 号 SHT30、内置 MIT 配方的阻容、四脚开关和 I²C 接口。未新增依赖。采用 MINI 模组以独立验证主控外围，不继承裸片射频和晶振网络。

嘉立创库回读 C2838502 ESP32-C3-MINI-1-N4、C51118 AP2112K-3.3TRG1、C165948 TYPE-C-31-M-12 和 C77361 SHT30-DIS-B2.5KS。U2 有 53 个引脚，61 个物理焊盘，49 号为九个同号接地点。核验器件名、封装、引脚名称、焊盘编号和逐脚网络。USB-C 两路 CC 分别经 5.1 kΩ 下拉，D−/D+ 分别经 22 Ω 接 IO18/19。J1 为外接显示接口，依次为 3V3、SDA、SCL、GND，实际屏幕需核实引脚顺序。SW1/2/3 分别为 BOOT、EN 和 GPIO3 温标键。

运行 node scripts/test-c3-board.mjs。采用显式分区位置共享 BlockService 和 canonicalSchematic，普通配方容量不变。首版 I²C 与主控框重叠，增大间距后重建。27 个器件、18 个网络、137 个逻辑引脚含 25 个留空，重开后网表差异为零。原理图 ERC 无错误和警告。原生 DRC 无错误，保留 U2 的 ATTRMATCHCODE 供应商属性警告，选型待复核。见[回读证据](59-c3-netlist.json)。12 项定向测试通过。

本版为本地原理图，未接入工作台自动创建，未做 PCB。未验证稳压器热耗散、USB 保护与浪涌、总线时序、无线净空、实物物料及按键手感。未连入裸片 ESP32-C3FH4 或板载 OLED 控制器，禁止生产发布。
