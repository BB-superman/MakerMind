# R2 复用与许可

冻结来源复核覆盖 11 类。各专项报告为移植前记录，实际接入以下表为准。

|记录|决策|
|---|---|
|[布局](r2-layout.md)|排样、阵列、双池优化待 R6，图布局沿用现有图，视觉基准供 R4。限制性许可不复制。|
|[几何与制造](r2-geometry.md)|R4 核对槽孔与制造语义，R6 评估分离向量，排除端点抽样放行。|
|[布线与铜面](r2-route.md)|多端树本轮接入，逃逸、拥堵及铜面分析待 R7。|

已移植 zsy-smu/easyeda-pcb-design 1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c 的 scripts/plan_board_routes.py 第 98–119 行，MIT 全文与署名随 runtime/mm/terminal-tree.mjs 保留。runtime/mm/route-tree.mjs 调用增量 Prim，保留反向起点，重合端点仍交给路径搜索，不推定跨层导通。未新增依赖。备选为 4f635f41 的全量重扫。

对照 8×8 单位网格，旧版 x 属性读取 87360 次，新版 4096 次（含 64 次稳定键构造），对应 43680 和 2016 次距离计算，均 63 边总长 63。此项不证明实际走线长度或耗时改善。node --test runtime/mm/terminal-tree.test.mjs runtime/mm/route-offline.test.mjs runtime/mm/route-policy.test.mjs 通过 12 项。
