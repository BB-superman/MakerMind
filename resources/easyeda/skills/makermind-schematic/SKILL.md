---
name: makermind-schematic
description: 在 MakerMind S1–S6 中优化嘉立创原理图的分区、供电符号、连线、文字和图签。用于原理图初绘、审图及保留电气连接的改版。
metadata:
  version: "1.1.1"
---
# MakerMind 原理图设计

初绘调用 composeSheets(modules,formats)，modules 按信号流排序，每项 {title:中文功能名,summary:参数,bounds:{minX,maxX,minY,maxY},plan:{P,W,G,T,pins},repeatCount:重复功能单元数}，计入器件、文字与接线边界，重复数按完整单元统计，排除通用阻容。formats 为实测 {sheet,titleBlock} 数组，两者均用左上角 {x,y,w,h}，Y 向上。按返回的 {plan,reason,sharedNets} 核对分页与跨页信号，逐页 initialEdit(plan)。绑定 page UUID 后整板调用 verifySheetPlans(call,pages,版本目录,process.execPath)，重开后第五参传首次返回值。已有多页局部编辑用 auditPages 全工程复核。

按内容分页。多个关联小模块合页，按信号流排列，优先同页实线直连。大量重复单元或占地过大的功能块可独立成页。比较合理纸幅、可读性与跨页连线，避免巨幅拼图、每模块一页或预建空页。已有布局合适时保留。跨页信号标注同名网络和去向，核对位号、封装、逐脚网络、NC、PCB 关联，保存重开检查整页导图与 DRC 后清理本次空页。

## 初绘批处理
直接导入 scripts/design.mjs 的 inspectPlan 和 initialEdit。每页 plan 格式为 P 器件数组 {d:位号,dev:{uuid,libraryUuid},x,y,r:SDK旋转角度,n:脚号到网络的映射,name:仅供规划显示}，pins 为 [位号,脚号,网络,x,y] 数组，明确 NC 的网络填 "-"。W 为 [网络,[x1,y1,x2,y2,...]] 数组，G 为地符号 [x,y] 数组，T 为文字 [x,y,内容] 数组。使用实测库引脚和旋转后坐标。inspectPlan(plan) 回传开路引脚、异网接触与非法线段，集中修正后由 initialEdit(plan) 生成单页 SDK 编辑串。先保存基准，空页批写后核对实际引脚、网络、连接连续性与图面。失败时回读，禁止重放。初绘保留库 Name 表达式，显示别名单独放置文本。局部新建正交导线也先用 design.mjs 的 wireGroups(W) 合并同网相接路径，每组仅写一次网名。移动器件后先运行 design.mjs 的 splitBranches(before,after) 对照两版计划的同网分支数，发现新增孤岛先检查干线两端能否覆盖移动后的全部支路。异网交叉和同名孤立支路分别核对。不要另写同类检查器或批写器。

## 沿电流路径读图
接地使用原生 createNetFlag('Ground','GND',x,y,0,false)，隐藏导线自动生成的重复 GND 文字，保留芯片引脚原名。相邻同网接地脚、并联电容地端、成组按键尽量共用短干线和一个地符号；分属不同地网、绕行或穿过信号时分开。优先让上拉电阻、按键触点与信号节点直接相连，连续多组共享电源与地干线，信号各保留一个跨模块标签。远置的电池端子、排针等允许短引线加明确端名，避免绕框拉线。仅本地使用的设定电阻可隐藏重复网名。导出后检查地符号与邻线、标注的间距，分支优先使用错开的三通节点，禁止用四向交叉表达模糊连接。
每页交付前按模块列出同网引脚，找出同模块中只有网名相同、几何上分离的支路。逐一检查电感两端、滤波组、上拉下拉、使能、反馈与接口。能直接连的改为实线。禁止将未处理的引脚批量退化为带标签的短桩。先检查候选线是否穿过异网引脚、端点或节点，再写入。移动器件后重读网表，发现自动并网立即修正并复查。每页单独核对实际导出图。
同模块优先正交实线，输入在左、输出在右、地朝下。连接器、分压、滤波、反馈和使能网络尽量就近连到引脚；跨页、跨模块或连线交叉严重时才用同名标签。保留电气网名，隐藏重复文字，分支必须有真实节点。不要把各路电容集中排成独立标签阵列。
按数据手册把输入旁路、输出储能、电池端稳定电容和各电源脚去耦分别画在对应支路，串联滤波器两侧不可混网。向 PCB 交接电容位号、目标器件和脚号、网络、角色及回流约束。并联电容的图上顺序不能替代实际距离与回路检查。逐脚比对修改前后的全工程网表，重开后检查 DRC 和导出图。

首轮按图页读取图签真实占位，预留完整表格及间距，模块、线、标注和自定义页脚均需避让。多图页按 sheet 图元 ID 匹配导出表格，未解析到表格时必须核对官方整页 PNG。

同页同类编辑合并到一次受保护调用；每页只在调整确需回读时使用 capture(call,pageUUID,{draft:true}) 获取几何、引脚与可见属性。后台自动选页，省去单独的 return pageId 探测。修改前基准、送审和重开必须使用完整 capture。多页 PNG 一次导出后按页拆分。

继承 MakerMind S1–S6 与宿主后台接口。用户要求美化时，锁定最新已保存版本的工程、图页、器件身份、引脚网络、NC 及直连要求。在独立版本目录保留修改前快照、计划、实际操作日志、官方导图和重开快照。初绘则以核准的 S2 目标及首次落图核验为基准。

先按 references/design-flow.md 的 S1–S6 工作。以已确认的功能、供电、接口和原厂引脚表建立各模块、位号、引脚到网络、明确 NC 与直连表。用器件与成本技能核查型号和封装。功能模块按信号路径分区，先放置再连接。统一电源地与水平网络名，短线段按用途逐条检查，避免无效折返。只使用本轮工程引擎绑定的后台会话。
通过 scripts/design.mjs 调用 capture、checkSheet 和 refineLabels，修改前保存连接基准。自动修正只覆盖竖排网络名，其他冲突结合测量结果局部修改并复查。工程引擎负责保存和重开，断点续作时回读最新图纸。

1. 读取 references 下 layout.md、power.md、wiring.md、typography.md、visual-review.md。依据实测尺寸做离线布局、连线、碰撞预演，先解决空间冲突。
2. 仅调整涉及的图元。优先保留元件实例，使用原生符号，禁止改变器件及接线来迁就布局。操作失败先回读，局部修复，保留可恢复快照。
3. 快照使用 scripts/design.mjs 中 capture(call,pageUUID) 返回的 JSON，含 project、page 和 result。result 提供 parts、pins（按位号）、bbox（按图元 ID）、rects、wires、attrs、netlist、drc、overlaps、errors。使用宿主 Node 执行 scripts/geometry-check.mjs 快照、scripts/layout-check.mjs 快照、scripts/connectivity-diff.mjs 基准快照 当前快照。将结果写入版本目录。审阅所有提示，重叠、缺测及连接差异须处理。
4. 导出官方 PNG，实际查看整图和局部，按视觉审图规范最多三轮局部修正。每轮重新核对网络、直连、几何和 DRC。通过后保存、关闭重开、再执行三项检查。失败时禁止送审，说明限制。
5. 展示更新后的原理图与主要变化，等待用户审查。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 auditPages(shots,target) 全页比对，shots 是完整快照数组，target 为位号到 {id 可选,nets:脚号到网络} 的映射，NC 用 -。已有图纸用 repairPlan(shot,devices) 生成修复清单，devices 为位号到原库记录的映射。确认当前图元与快照相符后，逐个核实 bindings 的显示值再恢复库表达式，branches 按原分段整组重建，保留样式与可见标注位置，manual 单独审查。重读对比逐脚网络、NC 和 DRC。groupDrc(rows) 归并原生警告，spreadParts(shot,refs,{axis,limit,keepouts}) 根据实际包围盒提出行列间距，limit 为递增方向图框上限，keepouts 传图签等禁放矩形。移动后重接相关导线并复核。只在输入齐全时调用，沿用本阶段原有验收要求。
