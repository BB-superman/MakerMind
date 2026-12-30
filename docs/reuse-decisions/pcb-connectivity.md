# PCB 连通性预检复用决策

对比官方构建报告、staystrongluo-eng/lceda-layout-skill 和 https://github.com/v0id-byte/lceda-pcb-automation 的 lib/pcbgeo.py。取 8edf100a2abbc4928f33e6a9d5257c7d7bd1c307 的 islands 函数，MIT 声明随源码保留。使用本机已有 Shapely 2.x（BSD-3-Clause），不分发 Python 环境。针对双层、矩形焊盘和无铺铜候选，改为毫米坐标，移除铺铜跨间隙容差。按同层交叠补充异网短接检查，不代替在线官方 DRC。

## 同板对照

本地 ThermoCarrier V2 共 24 个矩形贴片焊盘。仅修改测试副本。

| 输入 | route_score.py 成本 | 几何检查 |
|---|---:|---|
| 原 33 段 | 5052.07 | 无断网或异网接触 |
| 删除 L0 | 5044.45 | 3V3 分成 J1.1、R1.1 和 J2.1、J3.1 两组 |
| 增加 3V3 至 SDA 跨接 | 5754.61 | L2 与 bridge 接触 |

布线成本不能作为连通性依据。默认并用几何预检、布线评分和官方检查。未测其他板型、自动修复或制造可行性。
