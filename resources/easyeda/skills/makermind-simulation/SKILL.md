---
name: makermind-simulation
description: 在原理图确认后使用 MakerMind 后台网表和 ngspice 做供电、复位及总线上升时间的局部瞬态仿真，展示实算波形和适用边界。
metadata:
  version: 3.1.0
---
# 原理图仿真

1. 延续已确认的工程和图页。读取最新设计说明和原理图重开记录，核实电源、地、使能、开漏总线网名、额定电压及阻容。不得修改原理图。
2. 默认使用 runSheetSimulation(binding,plan)。从网表确认 rail、ground、volts。日常检查用 scope:'daily' 自动识别供电、复位、SDA/SCL。修改单件用 scope:'change',changed:'实际位号'。只查通信用 scope:'bus',networks:['实际总线名']。loadsPf 数组按实际总线负载或明确标注的估算值给出。单项不扩大范围。手动指定支路时省略 scope，填写 rc、buses、loadsPf 数组。
3. 供电必须提供 conditions:{vin,feed,esr,idle,load}，依次为输入 V、供电路径 Ω、输出电容 ESR Ω、静态 A、负载 A。优先沿用已确认项目条件，记录假设。AP2112K-3.3TRG1 有内置近似模型，其他线性稳压器按手册及设计条件给出 ldo:{part,output,limit,drop,resistance,source}，型号严格一致，单位 V/A/V/Ω，source 写明资料及假设。检查输入输出、使能、额定负载和接地，禁止套用到开关电源。仅在明确请求时加入 supply 的降容 50%、并发峰值（peak）、输入跌落与恢复（sag），或 edges 数字边沿、temperature 温漂（100 pF）、tolerance 复位容差及统计、storage 储能（stepMa、holdUs）。分析依据见 model-guidance.md。
4. 查看 report.detail 与 traces。主对话以“原理图仿真成果｜”开头，先明确“可以继续做 PCB”“建议先修改”或“还需要确认”，再用日常语言说明正常使用效果、要不要改电路。仅在确有问题时说清具体影响和解决方法。60 字以内，省去参数、工况、术语和套话。仅做单项检查时限定结论范围。数值和依据自动归档到右侧。等待用户同意。

## 工程核验

调用 models，传 pcb 和可选的 library（模型索引 JSON 数组，每项为 code、mpn、file、name、sha256、pins、source）。按料号、型号、引脚顺序与来源核对；二端阻容按标称值复算。电池方案调用 power，传 capacityMah、usable（0 到 1）、days、states（完整周期内互斥的电池侧 ma 和 seconds 数组），单列峰值、低温和老化假设。仅在已连接且用户要求测量时传 PPK2 的 port 和 sampleSeconds。
按阶段提供的 engineering 入口执行，输入使用工程内相对路径。将详细结果保存到文档层，主对话只显示结论和需要决定的事项。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 compareRuns(before,after) 按网络、分析类型和负载电容对照两版 summary，返回变化工况及缺失工况。只在输入齐全时调用，沿用本阶段原有验收要求。
