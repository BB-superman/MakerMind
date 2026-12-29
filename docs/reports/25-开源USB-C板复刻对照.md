# 开源 USB-C 板复刻对照

## 对照对象

选用调研目录 `16-数据集与测试案例/sparkfun--USB-C-Breakout.md` 中记录的 **SparkFun USB-C Breakout**。

- 上游仓库：<https://github.com/sparkfun/USB-C-Breakout>
- 本地只读夹具：`local-data/Tests/open-reference/usb-c-breakout`
- 提交：`c37b0849e0db8a6f9a3df06f9301f303fe85cd8f`
- 许可证：README 声明产品为 open source，仓库没有明确 LICENSE 文件。本仓库只把它作为本机测试参考，不把其文件复制进 MakerMind 产品或 Git。

同时检查了调研目录中的两块候选板：

- `futureshocked/KicadLikeAPro-Project-1-BreadboardPowerSupply`，MIT，15 个功能器件，包含整流桥、LM7805、开关、指示灯和双排针，超出当前 8 器件 recipe 范围。
- `Myrto-Angeliki/analog-filter`，MIT，资料充足，但包含 MCP6002 有源滤波和 AP2112 LDO，当前官方标准块没有对应拓扑。

SparkFun USB-C 板的 USB-C 受电核心与官方 `usb-c-power` recipe 最接近，因此用于第一轮可定位差异的实机试跑。

## 开源参考板事实

从本地 Eagle `.sch`、`.brd` 和 README 读取：

| 项目 | SparkFun USB-C Breakout |
| --- | --- |
| 功能 | USB-C 16 针受电与信号转接 |
| PCB | 双层，板框 12.7 × 21.59 mm，即 500 × 850 mil |
| 核心器件 | J2 USB-C 16P、R1/R4 两颗 5.1k CC 下拉、J3 1×6 输出排针 |
| 数据网络 | D+、D- |
| 电源网络 | VBUS、GND、SHLD、CC1、CC2 |
| 生产辅助 | 4 个 Fiducial、2 个定位柱、OSHW/SparkFun Logo、打印边框 |
| 生产文件 | Gerber、生产面板文件 |

## MakerMind 试跑请求

在最终安装版中新建工程“SparkFun USB-C 开源板复刻”，输入：

> 复刻 USB-C 受电核心，做成 500×850 mil 双层小板。使用官方 usb-c-power 标准块：USB-C VBUS/GND，CC1/CC2 各通过 5.1k 下拉到 GND，VBUS 到 GND 加 10uF 去耦。所有器件顶层，完成铜线，不用铺铜。首轮只复刻受电子板，不加入 D+/D- 排针、屏蔽壳、定位孔、Fiducial 或 Logo。

模型和官方工具选择结果：

| 项目 | MakerMind 首轮结果 |
| --- | --- |
| 自动选择 recipe | `usb-c-power`，正确 |
| 板框 | 500×850 mil，双层，与参考板一致 |
| 拓扑 | U1 USB-C 16P、C1 10uF、R1/R2 5.1k |
| 器件值 | U1=USB-C 16P、C1=10uF、R1=5.1k、R2=5.1k |
| 摆放 | U1 [250,640]、C1 [380,320]、R1 [110,320,90]、R2 [190,320,90] |
| 原理图 | 官方 recipe 固定拓扑，标准模块框/端口扇出生成，lint 100/100 |
| 逻辑检查 | validate 0、ERC 0、intent 0、designAudit=true、原理图 PCB netlist 一致 |
| 连通性 | rats=0，说明模型提交的铜线在本地模型里连通 |
| 布线结果 | 32 段铜线、7 个过孔 |
| 最终 DRC | **失败，2 个 error，1 个 warning，评分 72** |

两处 DRC 错误都位于 USB-C 细间距区域：

1. `CC2` 铜线距 `U1.B4A9 (VBUS)` 焊盘 7.8 mil，规则最小 10 mil。
2. `GND` 过孔距 `U1.A4B9 (VBUS)` 焊盘 7.9 mil，规则最小 10 mil。

警告为没有铺铜。用户明确要求首轮不铺铜，因此该警告在预期内；两处间距错误属于真实失败，没有放宽规则或伪造通过。

## 对照结论

| 维度 | 参考板 | MakerMind | 判断 |
| --- | --- | --- | --- |
| 产品品类 | USB-C 受电及信号转接 | USB-C 受电核心 | 部分复刻，范围已明确缩小 |
| 板框与层数 | 500×850 mil，双层 | 500×850 mil，双层 | 一致 |
| USB-C 母座 | 16 针 | 6 个合并电源/CC 焊盘的 16P 功率符号 | 电源脚等价，D+/D-/SHLD 未建模 |
| CC 下拉 | 两颗 5.1k | 两颗 5.1k | 一致 |
| 输出接口 | 1×6 排针，含电源和 D+/D- | 无输出排针 | 缺少 |
| 去耦 | 参考仓库未见独立 10uF 器件 | 增加 10uF | MakerMind 自行增加 |
| 数据网络 | D+、D- 引出 | 无 | 缺少 |
| 屏蔽壳 | SHLD 网络 | 无 | 缺少 |
| 生产辅助 | Fiducial、定位柱、Logo | 无 | 本轮范围外，未复刻 |
| 原理图逻辑 | 开源参考 | 全部逻辑门禁通过 | 通过 |
| PCB 生产级 DRC | 参考工程提供正式板文件 | 首轮差 2 个间距错误 | 未通过，不可发布 |

结论是 **8 个器件以内标准块的结构与逻辑已经能复刻，但细间距 USB-C 板的物理布线仍需改进**。不能把本次结果描述为完整 SparkFun 板复刻，也不能发布失败候选。

## 暴露出的产品问题

1. 当前 `usb-c-power` 使用的是只含 VBUS/GND/CC 的简化 USB-C 封装。它无法复刻完整 16 针连接器的 D+、D-、SHLD 和机械固定脚。
2. planner 只检查坐标在板框内，没有在进入布线前检查 footprint 重叠。首轮摆放没有重叠，但网关超时后的自动重试采用了另一套更紧凑摆放，产生 4 处封装重叠 D013 和 18 处间距错误，DRC 降到 0。
3. 细间距连接器的扇出需要明确禁布规则、pad 旁 via 通道或客户端受控布线能力。仅把真实坐标交给通用模型仍可能差 1–2 mil。
4. 一次实跑耗时超过 7 分钟，网关 180 秒超时后上层 Agent 自动重试，导致生成回退到新的随机摆放并继续消耗时间。重试必须延续同一失败上下文，不能重新随机规划。

## 下一步工程优先级

1. 先让规划阶段使用官方几何做 footprint 碰撞、板边间距、USB-C 逃逸通道预检，不通过就不进入模型布线。
2. 对 USB-C 这类标准封装增加经过真实客户端验证的参考布局/扇出模板，或者调用官方自动布线/受控客户端布线，停止让模型处理 1–2 mil 级几何。
3. 接入完整 LCSC 系统库封装时，必须拿到完整引脚、固定脚、SHLD 和 D+/D- 定义，才能承诺完整开源板复刻。
4. 网关超时和上层重试要共享同一事务上下文，避免随机重置摆放。
5. 取一个同许可的简单被动件开源板完成全绿闭环，再逐步提升到 USB-C、多脚 IC 和整板复刻。
