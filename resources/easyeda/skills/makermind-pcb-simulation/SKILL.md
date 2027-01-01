---
name: makermind-pcb-simulation
description: 双层 PCB 实际铜面供电、地回流、负载阶跃、稳态温升和差分阻抗预检
metadata:
  version: "1.0.0"
---
# MakerMind PCB 仿真

在已确认 PCB 的设计/PCB 目录找到本次保存重开后的原始 JSON 快照和同版 Gerber ZIP。核对工程、板框与网络，快照需含 Component、Pad、Via、Polyline、Line。支持两层正片，单位 mil，Gerber 单位 mm，原点一致。若版本不明，先重新导出。一次仅处理当前阶段。

自行根据实际器件、产品需求和板厂叠层生成 plan 对象。snapshot 和 gerber 仅填该目录的文件名。rail、ground 是电源与回流网名，source、sink 为同接两网的电源与负载位号，volts 为 V，low、peak 为 A，thickness 为板厚 mm，copper_um、via_um 为铜厚和孔铜 µm。每次核对首个同网焊盘是否适合作为单点端口。额外供电路径用 extra 数组，每项 [网络,起点位号,终点位号]。
按需传入 cap_uf 和 esr（Ω）检查阶跃。热分析传入 ambient（°C）、heaters 数组，每项 [位号,持续瓦数,宽mm,高mm] 以及 sensor 观察位号。差分预检传 pairs 数组，每项 [正网,负网]，height 为介质厚度 mil，er 为相对介电常数。记录参数来源，估算值明确标为工况假设。超出训练范围的值只提示复核。
开漏总线传 buses 数组，每项 [网络,上拉电阻位号,电阻Ω,总负载pF数组]，对照实际通信速率判定。快速档仅供电与回流。标准档执行所选检查。冗余档增加网格对照、中心线独立复算及差分制造文件预处理。每批操作前用任务卡标明具体对象。缺少电磁端口或天线模型时说明覆盖范围。
读取 runBoardSimulation 返回的 detail，核实负载端电压、温升及适用条件。成功后以“PCB 仿真成果｜”开头，简述是否可以继续、对用户的影响和建议。详细数据与图片已归档。等待用户审查。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 pathDrops(result,amps) 输入 result.json 对象和按网络指定的电流 A，逐路径计算 mV，缺少电流留空。只在输入齐全时调用，沿用本阶段原有验收要求。
