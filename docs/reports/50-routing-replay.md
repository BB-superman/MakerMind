# S3～S5 专属 Hardware Skill 0.2.0

沿用 48 号报告固定的 zsy-smu/easyeda-pcb-design MIT 版本，外部调用 normalize 和 replay，不分发第三方源码。新增脚本从源板重建约束，逐项对照策略请求、完整端点、线宽回退、回放指标。按成本、过孔、拐角依次选优，平局保留先到方案。失败不降规则。

复现时将上游 scripts 加入 PYTHONPATH。按 48 号报告生成四份 KEY-MODE.json，与 KEY.brd 放在同一目录。运行 python resources/easyeda/skills/makermind-hardware/scripts/compare_routes.py 目录 blind，开发组参数为 development。模式顺序与下表一致。详见[逐项记录](50-routing-replay.jsonl)。

|策略|开发组候选|上游留出组候选|留出组搜索展开数|留出组进程耗时之和（秒）|
|---|---:|---:|---:|---:|
|baseline|14/16|5/8|48727|7.88|
|adaptive|15/16|6/8|56692|8.59|
|pin-first|15/16|7/8|33492|6.97|
|pin-pair|15/16|7/8|33069|6.79|
|四路回放选择|15/16|7/8|171980|30.23 加复核|

开发组回用已有 64 份结果，无求解耗时。留出组新跑 32 次，五进程并发，耗时之和不能当作墙钟时间。相同七块留出成功板上，组合 nominalCost 合计 390.598，pin-first 392.594，仅改善约 0.51%，搜索量增加到约 5.1 倍。默认优先研究 pin-first，四路暂用于质量比较。开发组 ESP32-C3 和留出组 CAN BFF 均有 RX、TX 未解。留出组现已公开，后续仅作回归。

仅评估固定位置下的指定普通网络。没有整板验收、独立原生 DRC、云模型费用或人工干预数据。此脚本尚未接入桌面自动调度。49 号新增盲测集未参与调优。
