# R2 预研 · 几何碰撞与制造检查

仅查冻结来源。依据 [h2-files.json](h2-files.json) 定位 local-data/h2-text 中的压缩对象，解压后核对 Git blob 摘要。以下两份源码及其 LICENSE 均与清单匹配。结论来自静态核读，未执行外部脚本、引入依赖或写入工程。两项均建议按第二优先级适配核心算法，接入与效果待测。

## 几何碰撞 · 优先适配 zsy-smu/easyeda-pcb-design

固定提交 1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c。[scripts/check_placement_collision.py](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/check_placement_collision.py#L56-L175) 的 blob 为 cdf1759adfb747ad099eeb9dc6931ee0f05aacc5。[LICENSE 第 1–13 行](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/LICENSE#L1-L13) 为 MIT，Copyright (c) 2026 zsy-smu and contributors。移植时保留版权声明与许可全文。

- 第 2–13、56–114 行使用 Python 3.10+ 标准库，以毫米合并全部焊盘和显式外形包围盒，再扩张各自余量。第 117–141 行区分同面与贯穿件，按四个方向计算完全分离所需位移，覆盖小器件被大器件包住的情况。相比 [jackwang988 的简单重叠判断](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/scripts/geometry_audit.py#L30-L35)，这个位移能够直接生成修复候选。
- 建议移植到现有 JS 运行时，保留上游 placement-collision/v1 作为离线对照格式。第 168–175 行枚举所有对且逐对线性找对象，大批候选应预建 ID 映射和空间索引。板级坐标先处理旋转、翻面和 mil 到 mm 的换算。双边余量之和才是器件间距。引脚包络缺少本体信息时标记装配未知。
- 包围盒只做粗筛，旋转异形件、非矩形禁布区需轮廓复核。移动前排除锁定件，重新验证板边、螺柱净空和去耦服务引脚距离。四处 Ø2.2 mm NPTH 的孔径无法确定螺柱外径。回归至少覆盖完全包含、异面重叠、贯穿件、贴边、异形件包围盒误报、两件均锁定。

## 制造检查 · 选择性适配 aklofas/kicad-happy

固定提交 84dd153ff6bb4f9489d8d2d1876bdc94b338bda1。[skills/kicad/scripts/pcb/dfm.py](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/dfm.py#L198-L307) 的 blob 为 6377b3cfac8d458ce5f38bdc425d90874b929aa1。[LICENSE 第 1–13 行](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/LICENSE#L1-L13) 为 MIT，Copyright (c) 2025 Andrew Klofas。移植时保留版权声明与许可全文。

- 第 8–9 行依赖平台专属解析器。仅取第 198–211、232–307 行槽孔短轴、过孔与封装内孔的最小孔径来源归属，以及第 550–562 行同心圆过孔环宽计算。输入限定嘉立创 V4 回读数据。按 PTH、NPTH、槽孔及过孔工艺分组，保留对象 ID 和位号。缺失孔尺寸保留未知，阈值比较前不采用上游三位小数舍入。偏心孔、异形铜环须测最小实际铜边距。
- [第 380–411 行](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/dfm.py#L380-L411) 每层最多取前 2000 段，每段只比较后续最多 49 段的端点，且忽略负间距。拒绝作为铜距验收算法。替代路线为复用本地 repair-bends.mjs 第 27 行起的障碍物数据，补全同层异网线段内部交叉、焊盘和真实铜面检查，再对照原生 DRC。封装内部固有间距与新增布线违规分别归因，保留原生报告。阻焊桥和装配间隙需独立证据。
- [上游测试第 44、130 行](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/tools/tests/test_pcb_dfm.py#L44-L130) 可作最小孔归因和规则差异的对照。另测孔长宽互换、四个 NPTH 不参与过孔环宽、临界环宽、线段中点相交和输入顺序打乱。所有用例均待执行。
