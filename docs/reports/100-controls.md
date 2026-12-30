# M14.1 温湿度计按键与屏幕接口选型

## 证据和复用范围

沿用 easyeda-eprj3-skill 2.2.13（MIT）中的 button-debounce 和 i2c-sensor 配方。按键同极检查参考项目内 easyeda-enhanced-schematic-skill 的 easyeda-schematic-net-fanout 1.2.0（MIT）及 references/esp32-s3-debugger-example.md。没有引入新依赖。

2026-12-30 读取 EasyEDA 公开器件接口的两条记录，源地址、原始响应 SHA-256、料号、型号、引脚及焊盘尺寸见 [100-controls.json](100-controls.json)。接口未声明开放模型许可，仅记录工程核对所需参数，未再分发原始器件库、符号图形或三维模型。响应包含动态字段，后续查询时哈希可能变化。pads 中依次为引脚号、相对原点的 x 和 y、宽、高、孔直径、源层号及焊盘形状。几何按 mil 记录，y 轴向上。源层 11 表示通孔，在专业版预期为 12。

| 位号 | 商城料号与型号 | 选型和引脚依据 |
|---|---|---|
| SW1、SW2、可选 SW3 | C318884 · TS-1187A-B-A-B | 公开符号的 1、2 脚内部相连，3、4 脚内部相连。第一组接地，第二组分别接 BOOT、EN、UNIT。两组之间常开。贴片焊盘跨距 6.00 × 3.70 mm。 |
| J1 | C2905435 · KH-2.54PH180-1X4P-L11.5 | 1 至 4 脚依次接 3V3、SDA、SCL、GND。单排直针间距 2.54 mm，孔径 1.10 mm。外接屏需按实际引脚接线，不能假定可直接插接。 |

## 实施与验证

新建独立候选时可向 c3Board 或 buildC3 传入 `catalogControls: true`。选型替换原配方的通用符号和封装，保留各脚网络，遇到锁定的目标器件即中止。通用配方仍是旧工程默认。生成前检查引脚名、编号、两侧网络、焊盘位置、尺寸、层及孔径。原理图回读按型号和封装名检查。verification.json 的 controlBindings 明示通用器件缺项。

重放本地 c3-placed-lIzJYn 和 c3-route-i40hoS 的设计与官方几何，四个位号均为通用器件，缺少商城料号、制造商型号及实物封装核对。旧 J1 为无孔贴片，旧按键焊盘排列也不同，不能沿用原有 PCB 后只改 BOM。

用本地 V2-ccSI4L 阻容建议构造新选型输入，无温标键版 25/25 个位号带料号，共 131 脚，带键版 27/27 个位号带料号，共 137 脚。上述数字仅为设计输入统计。运行 `node --test runtime/mm/c3-board.test.mjs runtime/mm/c3-flow.test.mjs runtime/mm/c3-placement.test.mjs`，19 项通过，覆盖错孔径、偏移、错接总线、按键同极分离、型号不完整及锁定。

待验证项目包括专业版 V4 在线库器件解析与几何、原生料号回读、重布后连通性、外壳与键帽高度、屏幕线序和连接器装配。新选型暂未作为聊天默认值，未占用 EDA 会话，未修改已有工程，未开放制造资格。
