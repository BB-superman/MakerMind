# M18.1 · 在线阻容审计与地焊盘断连诊断

复用现有嘉立创原生回读、差异比较和双层铺铜脚本。未引入依赖。版本审计对照任务中保存的阻容选型、design.json 与 native-placement.json。若原生仅报未连接 SMD 焊盘且每个位置都能在 0.1 mil 内唯一对应地焊盘，列出具体位号及焊盘号。

实测 c3-route-i40hoS 的 19 项选型一致。原生未连接为 U1.9、R3.2。显式 repairGround 诊断模式只在独立副本试铺，默认流程仍要求原生检查通过。副本 c3-pour-X4WwKK 重开核实两层填充、禁布区和源 PCB 哈希。上界 1455 mil，U1.9 在 1540 mil。两项未连接依旧存在，未采用该副本。后续应重布地回路并检查天线禁布区，不能以填充存在判定连通。

运行 node --test runtime/mm/c3-audit.test.mjs runtime/mm/c3-pour.test.mjs runtime/mm/c3-flow.test.mjs，共 17 项通过。
