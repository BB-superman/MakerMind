# M15.1 自有双层布线器的整板顺序对比

[逐轮证据](114-rail-order.json)保留输入几何指纹、每轮优先焊盘、全部未通端点、短路、试线段数、试过孔数、搜索扩展与时间。两个真实嘉立创布局均从空白铜重新求解，未启动客户端，未使用内置布线。复用项目内 Shapely、自有布线器和原 MIT 来源的铜连通性分析，不增加依赖。

## 约束与方法

按原矩形焊盘包络处理，保留重复脚号的不同物理端点、无网焊盘、通孔及两面天线禁布区。3V3 与 GND 走线宽 20 mil，其余 10 mil，间距 10 mil。过孔直径 24 mil、孔径 12 mil。每种策略每网的直接布线 A* 扩展上限 4800、每条边 1200，双过孔下穿 A* 每网上限 4800、每条边 2400。直接连接和过孔入口几何枚举不计为 A* 扩展。单次最多三轮，完整通过即停止。

1. 信号优先沿用 e155e7d 默认排序，先保留受限脚出口，再按短边优先连接信号，最后处理两条电源网。
2. 孤立端点优先从首轮未通网络提取只剩一个焊盘的铜岛。对尚有合法出口的孤立端点，优先连接最近的可尝试端点，随后沿用首轮顺序。此处不按位号或板名匹配。
3. 地线最后保留同一批孤立端点，将 3V3 提前至与信号同组，最后再排 GND。

每轮从相同布局独立重建，不拼接不同轮次铜。先比较整板完成、短路、未通网络、缺少的最少连接数，再比较过孔数量。所有轮次失败时仅保留最好的诊断记录，输出走线与过孔数组为空。

## 实测

| 布局 | 顺序 | 未通网 | 缺连接 | 直接扩展 | 下穿扩展 | 毫秒 |
|---|---|---:|---:|---:|---:|---:|
| 带键 145 焊盘 18 网 | 信号优先 | 5 | 7 | 22443 | 2943 | 1298 |
| 同上 | 孤立端点优先 | 4 | 6 | 22372 | 2943 | 1315 |
| 同上 | 地线最后 | 6 | 8 | 29353 | 7743 | 1680 |
| 无键 139 焊盘 17 网 | 信号优先 | 6 | 8 | 21021 | 4800 | 1219 |
| 同上 | 孤立端点优先 | 6 | 8 | 21021 | 4800 | 1218 |
| 同上 | 地线最后 | 8 | 10 | 21730 | 4800 | 1293 |

带键首轮孤立的 C3.1 在第二轮优先完成，3V3、GND 同时连通。仍有 CC1、CC2、DN、DP 共四网未通，涉及 J2，见报告 111。第三轮另有 BOOT 与 NRST 未通。无键版前两轮仍有上述四网及 NRST、STRAP2，第三轮又增加 GND 和 SDA。两板累计搜索时间各为 4294、3729 毫秒。额外搜索只改善了一块板的部分连通，整板完成 0/2，不能进入制造或原生走线验收。

## 复现

开发机使用 Python 3.13、Shapely 2.2、PowerShell 7。带键版使用现有 routing-input.json，无键版从已保存的空白布局和天线区域提取同格式输入。两条命令均只输出诊断摘要，删除投影即可获取完整 JSON。13 项单元测试通过，涵盖顺序调整后从空板重建成功、失败证据与预算、禁布区、通孔和重复端点。

~~~powershell
python -B runtime/mm/copper-check.test.py
python -B runtime/mm/copper-escape.test.py
python -I -X utf8 runtime/mm/copper-check.py local-data/c3-independent-m21md4/routing-input.json --route | ConvertFrom-Json | Select-Object -ExpandProperty search
node --input-type=module -e "import {placedInput} from './runtime/mm/c3-independent-route.mjs';import fs from 'node:fs';import path from 'node:path';const d=path.resolve('local-data/c3-placed-vgZGuP');const zone=JSON.parse(fs.readFileSync(path.join(d,'placement.json'))).antennaKeepoutMil;console.log(JSON.stringify(placedInput(path.join(d,'C3Climate.eprj3/pcb/PCB1.epcb2'),zone)))" | python -B -I -X utf8 -c "import json,runpy,sys;print(json.dumps(runpy.run_path('runtime/mm/copper-check.py')['route_all'](json.load(sys.stdin))['search']))"
~~~
