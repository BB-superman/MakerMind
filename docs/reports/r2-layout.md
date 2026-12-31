# R2 布局算法复用决策

限定 H2 冻结缓存。下列 6 个 Python 文件和 3 个许可证文件已解压并按 Git blob 重新计算 SHA-1，与 [文件索引](h2-files.json) 相符。仅完成静态核读，未运行上游、引入依赖、改生产算法或做原生验收。以下为接入建议，优先级按对现有缺口的作用排序。

## 五项决策

1. **二维排样，适配核心。** [nengjiazhi-stack 的 plan.py 64–99][pack] 先按既定旋转交换宽高，再按高度、宽度和位号排序，超宽换行。建议在 `runtime/mm/placement-frames.mjs:138` 用多个可用宽度估算功能组高度，生成板框候选。上游按 mil 网格取整，首件超宽仍可能放下，fixed 字段也只随结果输出。改用 mm 实际包络向外取整，先扣除螺柱、禁区和固定接口，超宽退回不可行。去耦和宿主作为一组。货架法只给初始候选，保留现有板框估算作对照。
2. **图布局，仅吸收公开方法。** [Zane456 分区 91–110][graph] 排除拓扑噪声后以共享网络建立邻接，[158–241 行][votes] 先用锚点和网络投票，再以已归属邻居处理平票、无票节点。该模块输出分区，不求坐标。许可限制，沿用 `placement-graph.mjs:73–132` 的宿主关系及加权图，独立处理尚未归组器件，跨区总线降权，无法判定时保留未知。无需其他 EDA、Python 或 NetworkX。
3. **布局优化，适配核心。** [zsy-smu 的双候选池 43–76][pool] 保留原池结果，统计筛选池被拒原因及总搜索量。[退火、实际试布及回归保护 520–605][guard] 提供从几何预筛转入布线验证的方案。原程序依赖 Shapely、上游布线器及多份内部模块，不能作为独立 JS 函数直接加载。建议在 `placement-refine.mjs:20–53` 外层复用双池选择逻辑，接 MakerMind 独立试布。原池与新池共享总预算，保存失败和无初始解的状态。电气、锁定、去耦或真实连通退化时回退。
4. **阵列，融合检查与现有生成。** [nengjiazhi-stack 的 check.py 1082–1173][rows] 按前缀和封装分组，再按行列及间断分簇，用中位数和多数对齐比例找离群器件。[1175–1201 行][pitch] 用相邻中心距变异系数判断节距。保留 `placement-search.mjs:168–230` 的主动组合试摆，在同服务对象内使用上述检查。两颗阻容不能依靠默认至少四颗的节距统计。用包络边距和可行最小节距另查等距但松散的阵列。不得为了对齐拆散电容与供电脚。
5. **视觉评价，多家融合。** 复用上项 MIT 对齐度量，与 `resources/easyeda/skills/makermind-hardware/scripts/measure-placement.mjs:244,340–359` 的留白、方向和节距交叉核对。[Mouren-Lee 67–83][align] 允许任意另一器件近似同轴或局部斜向匹配，易对跨模块偶然共线给分，排除该全板指标。[staystrongluo 45–63][visual] 将审计样本定位到元件和线段中点，适合借鉴问题标注。它没有独立评价整体对称性，样本也不能当作全量。建议分开输出功能组基准线、可用区空白分布、同侧按钮及其偏差坐标，再给独立 AI 看整板和局部图，电气约束优先。

## 许可与离线验证

- [nengjiazhi-stack MIT][mit1] © 2026 孙崤桐，[zsy-smu MIT][mit2] © 2026 zsy-smu and contributors。移植源码时保留各自版权和许可全文，登记原文件和改动。仅抽取所列片段，不连带引入上游依赖。
- [Zane456 PolyForm Noncommercial 1.0.0][nc] 限制商业用途。Mouren-Lee、staystrongluo 的固定版本未定位适用许可，见 [许可索引](h2-licenses.json)。三者均不复制分发。
- 计划用相同输入和总预算比较原算法与各单项。排样试首件超宽、旋转、四处 Ø2.2 mm NPTH 和螺柱净空。图分区试共享电源、总线平票与锁定锚点。双池试原池失败、新池退化和无可行解。阵列试两件、交错双排、整排等距但过疏、单颗离群。视觉试相同对齐分但留白偏置、去耦变远的反例。记录板框面积、未连网络、服务焊盘距离、节距、误报和搜索量。尚无收益结论。

[pack]: https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/plan.py#L64-L99
[graph]: https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/draw-pcb/scripts/placement_v2/partition.py#L91-L110
[votes]: https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/draw-pcb/scripts/placement_v2/partition.py#L158-L241
[pool]: https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/anneal_board_placement.py#L43-L76
[guard]: https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/anneal_board_placement.py#L520-L605
[rows]: https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L1082-L1173
[pitch]: https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L1175-L1201
[align]: https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/scripts/score_pcb_layout.py#L67-L83
[visual]: https://github.com/staystrongluo-eng/lceda-layout-skill/blob/624599a7b3f3783799d01cf60315669afdef4db7/tools/visual_report.py#L45-L63
[mit1]: https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/LICENSE
[mit2]: https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/LICENSE
[nc]: https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/LICENSE.md
