# R2 开源算法接入记录

以修订计划 §6.2 的 11 类为范围。沿用冻结来源，不增加运行依赖。早期 [复用决策](r2-review.md) 和 R1 的 426 个实施单元保留为历史快照。本页记录共享 PCB 引擎的新增实现，未逐项证明 426 个单元的实际收益。

## 生产调用与验证

通用许愿和转接板由 recipe-pcb-loop 进入 runPcbLoop，温湿度计由 runC3Candidate 转换毫米输入后进入同一入口。旧版 placeC3 种子路径本身没有这些能力。以下文件除特别说明外位于 runtime/mm。

|类别|复用来源及处理|运行位置和测试证据|
|---|---|---|
|二维排样|nengjiazhi-stack 货架排样适配|placement-frames 调用 shelfPack，避让锁定件和禁区，产生尺寸种子。placement-community.test 检查超宽与障碍。|
|图布局|Zane456 公开思路，独立实现|placement-graph 调用 propagateModules，双端网络逐轮投票，平票不强制归组。placement-community.test 反序复核。|
|布局优化|zsy-smu 退火及双池|placement-search 调用 guardedRefinement，先比较几何和滤波距离，再等预算试布。placement-community.test 覆盖布线退化回退。|
|阵列识别|nengjiazhi-stack 行列与节距|placement-intent 分组，arrayReview 按中位线与节距变异检查，placement-search 生成居中试摆点。placement-community.test 覆盖过松、显式节距。|
|几何处理|zsy-smu 分离向量|Skill measure-placement 在包含碰撞时计算完整脱出距离，placement-search 将其作为备选位置重新校验。r2-geometry.test 覆盖双锁、禁区和旋转。|
|路径搜索|v0id-byte 焊盘多入口|path-search 在同一搜索预算下比较矩形贴片落点，route-cleanup 和 Skill measure-routing 复核触点。route-history.test 检查预算及原焊盘。|
|多端网络|zsy-smu 增量 Prim|route-tree 使用 terminal-tree，terminal-tree.test 核对 64 端点距离计算由 43680 降至 2016，同长 63。|
|拥堵优化|zsy-smu 失败区域反馈|route-tree 向 route-history 记录分层拒绝格，后续异网调整代价。route-history.test 验证跨层隔离与失败传播。|
|铜面分析|sjxbbdb 局部回流窗口|measure-copper 调用 return-corridor，plan-copper 与回读分析共用。return-corridor.test.py 覆盖远桥、狭颈、缺失共同地孔及入口中断。|
|制造检查|aklofas 槽孔短轴规则|Skill measure-process 区分刀具直径与槽长，plan-copper 和 measure-copper 按旋转槽形扣铜。r2-geometry.test、recipe-pcb-loop.test 校验数据传递及未知工艺。|
|视觉评价|nengjiazhi-stack 与独立对称性检查|arrayReview 同时用于布局成本和 board-evaluation，已有视觉分每项扣 2 分，最多 20 分，未知值不补分。pcb-loop.test 验证锁定阵列的修复分派。|

[布局源码与许可](../../runtime/mm/placement-NOTICES.md) · [图分区方法与限制](r2-layout.md) · [路由与铜面固定版本](r2-route.md) · [几何与制造署名](../../resources/easyeda/skills/makermind-hardware/provenance/r2-geometry.md)。MIT 适配在上述文件或源码内保留许可。限制性许可项目未复制源码。

## 复查方式与边界

运行 node scripts/check-r2-integration.mjs。使用环境变量 MM_C3_SOURCE 指向带 design.json 与 geometry.json 的本地历史副本。报告中的 summary.json 可逐候选检查 algorithms.pools、visual、congestion 和 corridors。未执行的阶段可能没有对应字段。

- 双池试布最多选三个优先网络，每网至多六个端点，每段最多展开 512 次。探测铜不写入正式结果。仅降低几何成本不足以替换基准。
- 阵列间距为软建议，显式节距优先。滤波服务对由工程关系归一化后保护。回流证据不足保留未知，分派修复不代表修复已经成功。
- 温湿度计历史输入测试检查四种布局、锁定与输入不变。合成板验证通用闭环。未经嘉立创原生重建、保存重开、DRC 或同条件上游整板竞争，不能推断温湿度计七个断网已解决或制造合格。
