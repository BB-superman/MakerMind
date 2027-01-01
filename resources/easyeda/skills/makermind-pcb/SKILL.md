---
name: makermind-pcb
metadata:
  version: 1.6.0
description: 在已确认原理图的工程中同步器件、规划板框与布局、布线、覆铜、复核并保存重开。
---
# MakerMind PCB 设计

为 jointLayout 提供 route.incremental(board,buses,dirty,{reduceVias})。dirty 是待重布网络 Set，副本已移除这些网络的旧铜线与过孔。仅对集合内的网络重新逃线、连接、补地孔，把保留的铜线和过孔当作障碍。reduceVias 为真时提高换层代价，遵守原有线宽和净距。返回格式与 route 一致。无法增量时使用完整 route。在 runs 中检查 nets、routingMs、accepted、failed，比较短折、绕行、换层、线长与未补地孔。

外层布线先调用 await jointLayout(source,rules,route)，入口 scripts/joint-layout.mjs。source 为 fromSnapshot 格式的未布线副本。rules 在精修规则上增加 anchors（固定功能核心位号）、movable（许可试移的位号，排除机械定位件、去耦和有特殊约束的器件）、bodyGap、offsets（[dx,dy,角度] 列表）、widths（允许试总线的电源网络及线宽），单位 mil。route(board,buses) 在独立副本上完整预布线，保留已写入的总线，buses 每项 pins 为已接通焊盘组；返回 {board,fail,lost}，fail 列出失败路径，lost 列出未补地孔。比较 runs 的原布局、总线、试移与交换结果。best 为空时调整约束或布局再试，保留所有硬性规则。记录获选布局及退化项，按真实焊盘、地平面和原生检查复核后采用。

在布局阶段调用 scripts/align-parts.mjs 的 alignParts(board,{movable,groups,window,keepouts,bodyGap,maxShift,snap})，使用实际旋转后的器件外框，单位 mil。每组 refs 包含可移动件和至少一个固定参照。默认同时搜索水平、竖直中心和四条边，snap 默认 4；指定 keys（left/right/top/bottom/centerX/centerY）可在 maxShift 默认 40 内按选定轴吸附。相同封装优先行列中心，不同宽度优先靠芯片的内边或外廓边缘，左右对称成对复查。冲突时更换参照或联合试移，保留引脚、布线、装配和板边约束。返回移动候选，写入后重新布线并复核实际坐标、位号和 DRC。

布线前按功能组检查元件排列。同一芯片两侧成对阻容先试同高、对称、同向或镜像，地孔和位号对应对齐，保留最短去耦回路。以焊盘中心确定供电轴线，优先微移去耦电容使电源脚垂直或水平直连，支路以 T 形汇入。先核对间距、极性和禁布区，再比较铜线；按真实焊盘和丝印复查。

平面过孔自动排布用 scripts/align-plane-vias.mjs 的 alignPlaneVias(board,{refs,planeNets,window,min,holes,keepouts,maxReach})。仅在核实双面板平面连接、器件底部约束及禁布区后传可编辑位号和网络白名单，射频、散热、锁定和多层特殊孔另审。单位 mil，maxReach 默认 125。保留原孔径与孔数，整排同时校验两侧走线、焊盘、过孔与机械净距。读取 changes 和 skipped；遇阻先核对阻挡网络，调整后重算。仅在副本应用，核对原图元身份，先删旧支路再移孔重连，重铺铜、保存重开，逐孔核对、检查残线与原生 DRC、飞线。

先用 scripts/optimize-routes.mjs 的 reviewPadEscapes(board,{min,viaDiameter}) 检查长焊盘斜出和偏心，包含 GND，候选沿长轴两端生成。逐排选择统一方向和等距过孔，检查器件底部禁布、双面净距及同网交叉。近邻去耦电容可试转向使电源焊盘落在主干上，复查地回路、极性和丝印。按键组先对齐支路再切角。移动过孔后回读线段，核对旧线清除和新接点。全板检查两个外层。优先让可移动测试点落在主干中心线上，保留探针间距；跨越大块空白区域时用横竖主干、短 45° 切角，分支靠近负载，平行总线成组检查。短引出、必要避障和受控阻抗段按电气功能保留。先优化器件与主干位置，再执行局部改线。
短折优化后调用 scripts/optimize-routes.mjs 的 straightenRoutes(board,rules)，沿用下述规则，显式提供 editableNets 数组。默认斜段双轴投影阈值 threshold=130 mil、切角 corner=40 mil、局部长度上限 maxRatio=1.35，可按密度调整。核对 changes 的增量长度、总线间距及 remaining，锁定、差分、敏感网络单列。比较候选与原图，避免碎弯和不必要绕行。
调用 scripts/optimize-routes.mjs 的 simplifyRuns(board,rules) 复查整个可编辑范围，沿无分支路径合并阶梯弯，按共线合并后的连续长度判断。对并排总线优先统一转折位置和节距；受限通道内允许保留连续平行斜段，避免为凑阈值插入短平台。写入后重读全部受影响的网络，检查重复线、断头残段、焊盘与过孔接点，重开后复核。
调用 scripts/place-legend.mjs 的 placeLegend(board,{window,holes,keepouts}) 按装配面排位号，0/90 度贴近对齐；核对 labels 和 missing。重建所有覆铜，保存重开，逐项回读焊盘网络、过孔、原生 DRC 和飞线，检查双面预览。

外层布线候选统一调用 scripts/optimize-routes.mjs 的 optimizeRoutes(board,{groups,holes,window,min,keepouts,protectedNets})。board 采用 fromSnapshot 格式，所有距离用 mil，window 为已核对的板内矩形，keepouts 为禁布矩形数组。将时钟、开关节点、阻抗控制线等列入 protectedNets。检查返回的 changes 和 remaining，逐网核对原始接点、净距与实物约束。写板使用经核准的返回 board，重开核对几何、铺铜和原生 DRC。含内层走线的板单独分层检查。

整板试排应比较功能组之间的预布线与供电回路。单件试移仅作局部优化。总线无解时先调整方向、搜索窗口或器件排列再比较。按同一焊盘数据和网络分组对比候选的非地线长、信号孔、电源孔、绕行和短折疑点。逐网复核退化项，保留必要的引出、分支和换宽短段。精修遍历受影响网络，核验返回板的连接与净距，选中的返回板用于写入。保存重开后逐网对照候选与回读。

布局前从原理图交接表、实际网表和数据手册核对每颗电容的目标器件、脚号和角色。按引脚分组锁定局部去耦，优先缩短高频供电与地回路，储能电容按瞬态路径放置。串联滤波器两侧按源端与负载端分别核验。禁止只按网名、位号或容值排序。布线后回读焊盘到目标脚的实际路径、过孔和回流，逐项记录不匹配项。目标有歧义时先查参考布局。
同网支路优先调用 scripts/power-bus.mjs 的 searchPowerBus。输入 fromSnapshot 的板数据副本，仅移除已核对 ID 的待换线段，保留全部外部锚点。job 提供 net、layer、source、end、window、width、endWidth、grid、min、pads（ref、可选 num、width、可选 load 坐标）。仅在已检查的窗口内搜索，地孔备选点须预先核对禁区及回流。返回 null 时保留原走线。核对候选未丢失任何同网接点，重开后逐段比较几何及重复线，再验收。
公共供电按整个同网器件组试排总线。先标定供电入口、主负载与去耦脚，选一条贯通各支点的直干线，依次在焊盘投影处拆分，用垂直短支路接入两侧焊盘。跨行可用一处折角衔接纵干线。用 powerSpan 逐跨检查并保留分支锚点，比较全组线长、载流线宽和去耦路径。移动地孔须复核回流、重铺与导出连通。独立信号按各自网络分开走线。
整板文字按各面正常阅读视角只用 0° 和 90°，优先横排，侧边窄位统一同向竖排。位号在上、下方对齐器件外框水平中心，在左、右侧对齐垂直中心。先试居中贴近，再换边或旋转，确需避孔才最小量错位。保存重开后统计可见属性与固定文字角度，在双面 Gerber 确认近邻间距与可读性。
位号贴近所属器件。按可见字形边缘到封装外框的净距排序，优先选择满足工厂间距且归属清楚的最近位置。沿同侧微移避开过孔或定位点，必要时换侧。对齐以相邻同组为限，避免为统一基线拉远小器件位号。用导出丝印核对文字、外框、开窗和邻件，特别检查位号是否更像属于旁边器件。
布局精修先尝试旋转串联器件对齐进出线，再按功能组平移与对齐焊盘。检查两端与相邻器件的装配间隔。改线用图元 ID、网络、层、宽度和两端坐标共同确认，逐一回读共点分支。移动后重新排位号，同行同基线、同列同轴，优先水平，留出外框与相邻文字间隔，板背文字从背面核对方向。重开后对照原始焊盘网络和导出铜层，独立检查两面丝印与开窗、孔位及板边，附同尺度局部图。
电源精修使用 scripts/refine-power.mjs 的 powerSpan。先在受控窗口内锁定焊盘、过孔、分支与变宽点，按相邻锚点逐跨传入原线宽及机械孔。仅对允许直出的起始焊盘提供 escape（mil）。优先消除斜线中间的台阶，保留绕障、焊盘引出和分流短段。若电阻或电容阻碍对齐，可试移并复核本体、丝印、地回路与所有关联网络。候选为空时保留原线。写入前核对同网支路及禁区，重铺后检查 DRC、飞线、网表、导出铜层和局部图。
布线精修读取 references/refine-signal.md，调用 scripts/refine-signal.mjs。先保护有用途的短线，再尝试拉直、换位和局部拆线重布。比较实际重开结果，保留恢复副本。
分级布线前读 references/routing-priority.md。按真实焊盘网络执行 scripts/routing-priority.mjs 的 routingPasses，试排传入机械孔，预写入与重开后分别运行 routingAudit。
布局优化先读 references/trial-placement.md，使用 scripts/trial-placement.mjs 对真实焊盘试排和局部预布线。在主对话展示基线与优选图、取舍和实测变化，自动选优，用户要求选择时才询问。
每次评审、布局试布及布线修改先读 references/path-review.md。对基线、每个试布候选及保存重开版本执行 scripts/path-review.mjs，按网络记录变化。使用 boardQuality 返回的 pathReview 或脚本报告传给 evaluateCandidate。几何分只表示已测约束。可布线性和具体疑点待复核时，暂停综合评分和自动定稿。
1. 仅操作宿主绑定 PCB。先读原理图网表和板上对象，空板优先使用官方原理图转 PCB 或网络导入能力，核对每个封装、唯一标识及逐焊盘网络。保护锁定对象。存基线和每轮结果于项目设计层。
2. 读取 references/strategy.md、references/routing.md，按需查提供的 PCB 布局布线规则。单位按 SDK 核实。以实际焊盘、外形、接口及禁布区设计紧凑板框。比较候选，先定接口与天线，传感器通风远离热源，去耦靠近电源脚。
3. 优先规划 USB 差分、电源与回流；按制造能力设置线宽、间距、孔径。基于实际焊盘和障碍自动搜索其余线路。先本地算完整候选，再批量写入，保留可恢复快照。避免碎折、绕行和无意义换层。最后复核地平面、天线净空、丝印和边缘间距。
4. scripts 下 measure-placement、measure-routing、measure-process、evaluator-v2、board-quality 用于评估，whole-board、usb-escape、shorten-pairs、repair-bends、ground-bridge、copper-review 用于布线比较和修复。按其接口转换实际数据。禁止复用任何旧板坐标或专用生成器。
5. 重建覆铜后执行原生 DRC、未布通及逐脚检查，保存重开复核导线、过孔、铺铜和图像。归档可打开工程、高清图和检查记录。未通过时继续定位修复，明确剩余问题。只有实际完成才用“PCB 成果｜”开头汇报。停在本阶段等用户检查。

## 工程核验

新建多层板前读取铜层数、层表与锁定状态，设置后保存重开验证层数、内层网络及 Gerber。调用 routing，传 pcb、layers、rails（net、amps、rise、copperUm）及 pairs（nets、toleranceMm）。仅在有可信间距与介质参数时填写 spacingMil、heightMil、er、copperUm。可传 dsn 求解布线候选，回导副本复核飞线与原生 DRC 后再采纳。
按阶段提供的 engineering 入口执行，输入使用工程内相对路径。将详细结果保存到文档层，主对话只显示结论和需要决定的事项。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 routingDelta(before,after) 对比两份原生板快照，按网络统计长度、过孔和长斜线变化，第三参数为斜线长度阈值（原始单位）。只在输入齐全时调用，沿用本阶段原有验收要求。
