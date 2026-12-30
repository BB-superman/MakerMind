# 122 四个社区项目的地铜、过孔、拓扑与去耦实现

对照报告 120 缓存的 Git 树，按固定提交核验 38 个文件的 Git blob，其中 8 个复用缓存，其余从固定版本补齐。以下 38 项按代码和文档区分。只读源码，不执行上游脚本，不引入依赖。边界列包含本项目的采用建议。源码许可均按根 LICENSE 核对，示例板和器件资源不在复用范围。

## 建议先做的三项对照试验

1. **地铜可达性。** 对报告 119 的同一副本，以真实供电入口地脚为锚，回读重铺后的面、描边和钻孔，按层建图，只有实际导通的镀孔才连层。分别列出无锚岛、未达地脚、最窄处和未建模图元。对未达地脚只提补孔候选，保留当前不走地线约束。没有填充数据时保持待复核。
2. **走廊排序。** 在同一空板、原始网表、相同规则和预算下，分别测试当前顺序、拥堵优先和小冲突组重排。先比较整板断点与短路，后比较长度和过孔。不能用局部全部布通宣称整板完成。
3. **去耦绑定。** 先按供电域、负载脚和返回网配对，再测三段真实路径。反例应包含更近的异电源脚、最近地孔落在孤岛、移动后堵塞信号出口。用例尚未执行。

## v0id-byte/lceda-pcb-automation

固定提交 8edf100a2abbc4928f33e6a9d5257c7d7bd1c307 · [MIT](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/LICENSE#L1)

|源文件与行|类型|可转化的判定或动作|适用边界|
|---|---|---|---|
|[add_pour.js L5–13](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/js/add_pour.js#L5-L13)|实现|按工程原点和退边生成指定层的实心铜区，逐层重建并保存图元ID|仅矩形尺寸模型。异形板、开槽和天线禁铜须另裁剪|
|[export_poured.js L4–10](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/js/export_poured.js#L4-L10)|实现|按已填充图元反查父铜区、网和层，区分面填充与有宽度的描边|重铺完成后采集。没有填充几何时地网仍待复核|
|[islands.py L7–14](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/islands.py#L7-L14)|实现|每网统计带焊盘的连通分量，缺边下界为分量数减一|未接焊盘的浮铜另列，不能从下界推断实际补孔数|
|[gnd_fix.py L19–22](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/gnd_fix.py#L19-L22)|实现|按图元数选择主岛，再取主岛中指定层的铜皮并集|不能保证主岛含地源。应由实际供电入口地脚选锚点|
|[gnd_fix.py L28–40](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/gnd_fix.py#L28-L40)|实现|以焊盘中心为起点，半径20至157.5mil步进2.5mil，每圈24向。孔环外扩2mil后须落入主铜|脚本过滤了铜区冲突。保留异网和禁区检查，候选重铺后再判定|
|[gnd_fix.py L41–56](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/gnd_fix.py#L41-L56)|实现|直达孔失败后尝试整岛接主岛，再对候选提交|当前纯地铜预览禁拉地线，此分支仅作诊断建议|
|[router.py L64–95](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/lib/router.py#L64-L95)|实现|平面层默认代价2.5，普通信号层1。过孔同时考虑板边、禁区、异网铜、同网贴片盘和钻孔|代价不构成禁令。专用平面须禁止信号走线，重雕铜例外须重铺验证|
|[stitch.py L26–44](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/stitch.py#L26-L44)|实现|对指定两层同网铜求可容纳孔环的区域，常规模式排除贴片盘|散热盘例外须先确认工艺，不因指定参数自动放行|
|[stitch.py L62–70](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/stitch.py#L62-L70)|实现|按网络类别验孔，选点后立即加入障碍并更新孔表|不照搬源码净距偏移，使用项目真实规则|
|[resize_vias.py L30–62](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/resize_vias.py#L30-L62)|实现|改孔时联查同网引线和压盘，无法安置时恢复原图元|改孔后需重建铜面，检查引线、泪滴和原生DRC|
|[necks.py L12–20](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/necks.py#L12-L20)|实现|逐层合并走线与铜区，利用收缩再膨胀找窄颈候选|几何筛查无法推算额定电流或温升|
|[route_order.py L47–66](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/tools/route_order.py#L47-L66)|实现|在全部指定网都连通的次序中最小化总长加两倍孔数|先枚举再抽样有阶乘代价，仅限小冲突组，整板另验|

## nengjiazhi-stack/jlc-pcb-layout-skill

固定提交 b633962856c870414288d87383fccd080e18ee28 · [MIT](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/LICENSE#L1)

|源文件与行|类型|可转化的判定或动作|适用边界|
|---|---|---|---|
|[rules.py L185–205](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/rules.py#L185-L205)|实现|按板厚上取整选钻径下限，再与申请孔径取大，匹配优选系列|超系列会回落末档。若小于需求必须标缺规格，不能沿用|
|[routing-rules.md L168–173](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/references/routing-rules.md#L168-L173)|文档|按负载逐支路安排去耦，输入先滤波再到负载|分地和线宽经验值不能覆盖芯片手册、叠层与实际回流要求|
|[layout-rules.md L96–103](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/references/layout-rules.md#L96-L103)|文档|双层上限150mil，四层及以上250mil并要求孔靠盘。数量参考目标阻抗|仅该项目经验。电源脚到电容的实际路径和地侧回路另测|
|[check.py L228–248](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L228-L248)|实现|识别跨电源与地的电容，以中心到最近IC供电脚的欧氏距离告警|没有要求候选脚同一电源网，可能错配。先绑定负载引脚与电源域|
|[check.py L754–770](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L754-L770)|实现|在同层同网找共线重叠，记录重叠长度及例外|不能直接删线，先保留分支和连接节点|
|[check.py L803–818](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L803-L818)|实现|从自由端累计到首个锚点或岔路的残线长度|缺少真实锚点不能判残线|
|[check.py L820–855](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L820-L855)|实现|检查冗余闭环并记录周长及豁免|并联供电、屏蔽等有意闭环需按网络用途复核|
|[check.py L856–878](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L856-L878)|实现|生成树铜长除以端点曼哈顿最小生成树长度，定位绕行|分母为零或端点不足时不可比较，不能代替时延测量|
|[check.py L902–942](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/scripts/check.py#L902-L942)|实现|用图元ID账本与当前几何交叉核查旧线未删和漏记|缺账本或ID不稳定时标未知，几何变化另比|

## zsy-smu/easyeda-pcb-design

固定提交 1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c · [MIT](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/LICENSE#L1)

|源文件与行|类型|可转化的判定或动作|适用边界|
|---|---|---|---|
|[build_ground_plane.py L101–104](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/build_ground_plane.py#L101-L104)|实现|指定必须落在目标网真实焊盘上的铜区种子|悬空线段和孤孔不能充当地源|
|[build_ground_plane.py L117–134](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/build_ground_plane.py#L117-L134)|实现|从板内缩区域中扣除带间距的障碍和禁布区|形态学过滤不能证明所有瓶颈合格|
|[build_ground_plane.py L153–197](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/build_ground_plane.py#L153-L197)|实现|按钻孔扣铜后的几何连通性保留与锚点相连且面积足够的岛，并记录丢弃原因|输出仍为候选。多个锚点未必相互连通|
|[reference_transitions.py L37–45](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/reference_transitions.py#L37-L45)|实现|换层孔分别记录参考层剩铜不足、固定投影冲突和既有孔线冲突|只在参考层数据完整时适用|
|[reference_transitions.py L142–177](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/reference_transitions.py#L142-L177)|实现|输出拟开反焊盘和参考网，发生开窗时保留回流复审标志|须再核查实际地连接和参考转换|
|[check_copper_connectivity.py L222–305](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/check_copper_connectivity.py#L222-L305)|实现|从两面成像铜扣除钻孔，核查焊盘覆盖、跨网混连、NC接触、同网断点与未归属铜岛|限受支持的双层Gerber和PTH、NPTH。孤岛是否阻塞取决于配置|
|[plan_board_routes.py L244–267](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/plan_board_routes.py#L244-L267)|实现|按端点直线在粗网格投影，优先共享走廊多的网，再按作业数降序和总长升序|只影响顺序，不能调整几何线距|
|[refine_bypass.py L74–81](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/refine_bypass.py#L74-L81)|实现|把去耦对象拆为芯片侧、馈电侧、返回侧，核对两个焊盘与电源和地网的归属|只适合角色已绑定的两端件|
|[refine_bypass.py L126–174](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/refine_bypass.py#L126-L174)|实现|移动候选检查本体、其他焊盘、板边及禁区，启用出口保护时限制拥堵增长|缺少出口配置不能声称已保护邻近脚|
|[bypass_access.py L24–39](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/bypass_access.py#L24-L39)|实现|逐个方向保留可行出口集合，记录堵塞比例|总比例相等也可能失去某个关键方向|
|[refine_bypass.py L178–195](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/refine_bypass.py#L178-L195)|实现|限半径试移，总长缩短且三段均不得变长，返回长度和新增折点另受限|长度代理不等于实测环路电感|
|[audit_power_path.py L74–89](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/scripts/audit_power_path.py#L74-L89)|实现|已知压降超预算即失败，资料不全且未超时保留不完整|不得把缺值折算为零或把部分压降当成总压降|

## Jerry-LI-2026/dcdc-pcb-skill

固定提交 58def91586bc6e6063315b1414db5bb2a192f8e2 · [MIT](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/LICENSE#L1)

|源文件与行|类型|可转化的判定或动作|适用边界|
|---|---|---|---|
|[review.py L101–130](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/review.py#L101-L130)|实现|读取单画布mil工程，仅计顶底直线和普通过孔，记录跳过项|不涵盖弧、内层或特殊孔型|
|[parallel.py L85–101](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/parallel.py#L85-L101)|实现|同层平行线投影重叠才计长度，边距为中心距减双方半宽|斜交与弧线不在模型内，平行长度不直接代表串扰强度|
|[review.py L155–179](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/review.py#L155-L179)|实现|满足最小平行长度与间隙上限时列入结果，边距非正的短段也保留。无命中保留最近排除项|线段对和候选数量有限，超限须拆分可追溯范围|
|[review.py L137–146](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/review.py#L137-L146)|实现|为每个换层孔输出指定参考网最近孔的ID、位置与距离，无候选为缺值|只量孔心距离，不证明接入同一有效地岛|
|[SKILL.md L34–37](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L34-L37)|文档|对照重铺后相邻层铜、开槽及孔的实际接地。小阻容两端同时核热平衡|属于人工审核，脚本没有据此判定连续回流|
