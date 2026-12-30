# 117 地网留给原生铺铜的布线预览

仅输入 ground_plane 为字符串 GND 时启用。地焊盘保留为障碍物，地网不参与寻路、预算和信号评分。report.opens 记录全部断点，signalOpens 单列其余网络。每轮 search.passes 中的 opens、missingLinks 只统计非地网。即使信号全部连通也保留 groundPending，complete 固定为 false，正式 tracks 和 vias 为空。previewTracks 和 previewVias 只用于后续原生测试。

沿用报告 114 的两份独立放置输入、天线禁布区、10 mil 间距与搜索预算。按上游 lceda-rules.yaml RT-11B，预览优先水平垂直主干和 0.508 mm 单轴切角，合并同向共线点后限制单条斜线 3 mm。未引入依赖。

| C3 输入 | 焊盘 / 网 | 走线 / 过孔 | 水平垂直段 / 45° 段 | 最长斜线 mm | 除 GND 外仍未通 |
|---|---|---|---|---|---|
| 带键 | 145 / 18 | 49 / 10 | 91 / 58 | 2.874 | CC1、CC2、DN、DP、EN |
| 无键 | 139 / 17 | 41 / 8 | 69 / 45 | 2.069 | BOOT、CC1、CC2、DN、DP、NRST、SDA、STRAP2 |

两份预览几何检查均未发现短路、零长度段或非 45° 斜线。相较报告 114，带键版新增 EN 未通，无键版新增 BOOT 和 SDA 未通。未做原生铺铜或 DRC，不具备整板交付资格。原始指标、断点、输入指纹和搜索计时见同名 JSON。

运行 copper-escape.test.py 11 项、copper-check.test.py 5 项均通过。新增测试覆盖地焊盘阻挡、预览回放、失败信号保留和共线斜线合并。
