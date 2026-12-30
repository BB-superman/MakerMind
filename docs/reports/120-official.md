# 120 嘉立创官方三个 Skill 的平台策略与接入边界

本次只读核对 easyeda 组织三个仓库。侧重原生工程语义、证据和编辑流程。与社区版 [120-layout](120-layout.md) 分开记录，未对商业工具作排他性判断。未运行上游脚本或更改用户工程，脚本列提供复用起点，不表示 MakerMind 已接入。JSON 含 232 条策略、248 个 PCB 表项索引、55 条确定性规则、306 个审图检查点索引。各组重叠，不能相加当验收数。

|仓库|提交及日期|版本|许可|
|---|---|---|---|
|[easyeda-enhanced-pcb-skill](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md)|2b890f45198f82c07c5e8ae7408d6e978fb16f31 · 2026-12-30|未标语义版本|[Apache-2.0](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/LICENSE#L1-L3)|
|[easyeda-schematic-review-skill](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md)|e025efc9dae1bd7018b4184426a0ee234ba2f811 · 2026-12-16|0.0.2|[Apache-2.0](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/LICENSE#L1-L3)|
|[easyeda-enhanced-schematic-skill](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md)|0c4b9a0ad94d532923dee5c828a6efa7444f4506 · 2026-07-31|1.2.0|[MIT（元数据声明，无独立许可文件）](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L8-L11)|

审图版本来自 SKILL 第 12 行，扇出版本来自第 11 行。PCB 按提交锁定。扇出示例元数据不能替代完整许可文本。此轮未引入依赖，后续分发应保留相应许可、署名和修改说明。EDA 桌面端、器件库与用户工程另行管理。

## 建议优先顺序

1. **先补当前 C3 诊断。** 按 PCB route-style 第 54–69 行验证 J2 是否实有同面四个数据盘，核对正反插极性和完整主干。只有满足端点、唯一汇接、局部路径与孔数要求时才单列 USB 局部换层。此例外不涉及 CC1/CC2，也不豁免断线或制造间距。用审图 R048 独立检查配置脚，区分原理图缺件和 PCB 未连。
2. **再补原生证据。** 按 workflow 第 104–107、126、156、197、201 行绑定板页、层序及备份身份，核对规则选择器真实成员。重开逐项比对线弧、孔和支路，DRC 要有本轮结束记录及完整飞线。双面地铜用铜连通与重铺变化交叉检查，两个铺铜区域不证明地岛连通。
3. **让审图结果能回到具体页面。** screenshot-api 第 35–42 行要求联合页、uid 与位号定位。无可靠匹配时保留文本。对改件操作使用实例身份核对残留端口和短线，坐标只作查找线索。扇出示例的同极按键脚序仅对核实的封装使用。
4. **将参考板用于独立评估。** PCB SKILL 第 51 行按走线和网络组识别同源样本，仍需按工程族隔离。审图 SKILL 第 264 行的合成夹具只能做规则回归。

## 策略逐项定位

### easyeda-enhanced-pcb-skill

|来源及行号|策略|上游脚本入口或文档复核|
|---|---|---|
|[SKILL L14](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L14)|存储器先核字节组|文档|
|[SKILL L15](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L15)|参考板先分辨可迁移条件|文档|
|[SKILL L16](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L16)|先估算全板空间|文档|
|[SKILL L17](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L17)|局部也查整条高速链|文档|
|[SKILL L18](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L18)|只审模式隔离写入|文档|
|[SKILL L20](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L20)|使用当前授权的原生入口|文档|
|[SKILL L24](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L24)|工程板页和装配组合一起锁定|文档|
|[SKILL L25](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L25)|从原理图反查接口成员|[net_naming.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\net_naming.py)|
|[SKILL L26](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L26)|用支路预算定通道|[channels.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\channels.py)|
|[SKILL L27](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L27)|高速组比较孔深与参考面|[hs_review.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\hs_review.py)|
|[SKILL L28](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L28)|手工改线也跑候选检查|[preflight.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\preflight.py)|
|[SKILL L29](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L29)|保存重开再量实际几何|[verify_readback.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\verify_readback.py)|
|[SKILL L33](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L33)|备份同版复核器件丝印边界|[silk_outlines.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\silk_outlines.py)|
|[SKILL L34](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L34)|从两端按盘边找最近可行孔|[near_fanout.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\near_fanout.py)|
|[SKILL L35](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L35)|原生差分极性及装配方向盘点|[pair_inventory.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\pair_inventory.py)|
|[SKILL L36](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L36)|双BGA比较多组相对位置|文档|
|[SKILL L37](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L37)|控制器与通道编号参与网名解析|[net_naming.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\net_naming.py)|
|[SKILL L38](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L38)|同组同层按自动和显式两套输入核对|[same_layer.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\same_layer.py)|
|[SKILL L39](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L39)|最坏并联分流决定线宽|[current_width.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\current_width.py)|
|[SKILL L40](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L40)|按物料核实四线采样对象|[kelvin.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\kelvin.py)|
|[SKILL L41](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L41)|相邻同网长盘防跨缝短搭|[pad_edges.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\pad_edges.py)|
|[SKILL L42](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L42)|以弧切线而非弦检查接角|[acute_angles.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\acute_angles.py)|
|[SKILL L43](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L43)|全层检查直线方向|[track_angles.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\track_angles.py)|
|[SKILL L44](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L44)|枚举接点的所有同层线对|[acute_angles.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\acute_angles.py)|
|[SKILL L45](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L45)|旋转焊盘按本地边界判出口|[escape_shape.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\escape_shape.py)|
|[SKILL L46](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L46)|补长使用相切圆弧|[round_tune.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\round_tune.py)|
|[SKILL L47](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L47)|电源铜区检查凹角与外尖角|[copper_corners.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\copper_corners.py)|
|[SKILL L51](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L51)|先按走线后按网络组去重|[reference_set.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\reference_set.py)|
|[SKILL L53](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L53)|区分离线、写入和重开证据|文档|
|[workflow L52](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L52)|已开PCB先用选定客户端会话取快照|[cli_snapshot.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\cli_snapshot.py)|
|[workflow L73](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L73)|窗口和工程双重定位|[eda_session.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\eda_session.py)|
|[workflow L87](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L87)|独立板声明须先排除关联原理图|文档|
|[workflow L98](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L98)|快速盘点与含DRC及导出的采集分开|文档|
|[workflow L104](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L104)|原始mil转Plan毫米，焊盘数组另辨单位|文档|
|[workflow L105](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L105)|原生层ID与从顶计数分开|文档|
|[workflow L106](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L106)|CAM偏移用三处非共线特征复核|[foil.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\foil.py)|
|[workflow L107](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L107)|板厂层叠版本须可定位|[stackup.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\stackup.py)|
|[workflow L111](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L111)|现有工程跳过创建阶段|文档|
|[workflow L118](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L118)|创建结果不明先核回执再决定重试|[new_design.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\new_design.py)|
|[workflow L126](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L126)|类间矩阵和区域须另建，脚本不包办|文档|
|[workflow L149](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L149)|离线编译后再逐条提交|[network_rules.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\network_rules.py)|
|[workflow L156](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L156)|检查NET、DIFF_PAIR和DIFFER_ENTAIL真实绑定|[network_rules.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\network_rules.py)|
|[workflow L178](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L178)|octo无避障，fill与pour分开|文档|
|[workflow L179](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L179)|圆弧保留图元标识和中心线参数|文档|
|[workflow L182](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L182)|绑定候选与配置摘要，待审状态不当通过|[preflight.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\preflight.py)|
|[workflow L183](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L183)|精简写入仍须查铜相关项目|[apply_plan.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\apply_plan.py)|
|[workflow L197](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L197)|对齐意图、应用、保存和复验四份证据|[verify_readback.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\verify_readback.py)|
|[workflow L201](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L201)|克隆可复用PCB标识，备份身份还要比对焊盘与铜|文档|
|[workflow L226](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/workflow.md#L226)|未建模封装延迟和孔段独立列缺口|文档|
|[route-style L30](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L30)|显式组与识别组并查|文档|
|[route-style L31](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L31)|USB两根数据线同组|文档|
|[route-style L32](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L32)|同端口同Lane匹配收发极性|文档|
|[route-style L33](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L33)|串行总线识别同组|文档|
|[route-style L34](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L34)|DDR以字节为单位|文档|
|[route-style L37](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L37)|跟踪实际端点与弧|文档|
|[route-style L54](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L54)|Type-C先试同层，局部跨接须有原因|[typec_escape.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\typec_escape.py)|
|[route-style L56](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L56)|核实同面四个数据盘和端口|文档|
|[route-style L57](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L57)|两臂与公共段覆盖全部线孔，拒绝额外支路|文档|
|[route-style L58](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L58)|局部限两个普通过孔|文档|
|[route-style L59](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L59)|两种插向分别过窗口，局部例外不扩展到主干|[pair_windows.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\pair_windows.py)|
|[route-style L67](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L67)|跨脚两臂默认总长上限4mm|文档|
|[route-style L68](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L68)|汇合再绕层默认近脚至回孔上限4mm|文档|
|[route-style L69](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L69)|异层总长只在显式配置时限制|文档|
|[route-style L77](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L77)|正负取样按器件引脚成对声明|文档|
|[route-style L83](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L83)|同网窄间隙须各自出盘再汇合|文档|
|[route-style L89](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L89)|镜像比较逐层铜及孔位置|文档|
|[route-style L95](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L95)|方向偏差超过0.1°列阻塞|[audit_routes.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\audit_routes.py)|
|[route-style L120](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L120)|以线与真实轮廓交点衡量出线|文档|
|[route-style L129](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L129)|未拆段三通也参与检查|文档|
|[route-style L131](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L131)|优先移动接点再改变走线|文档|
|[route-style L143](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L143)|补偿窗记录首末肩弧ID并重开核实|文档|
|[route-style L172](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L172)|差分共用一条补偿中心线|文档|
|[route-style L181](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L181)|折线假弧单列复核|文档|
|[route-style L203](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L203)|串阻前后分段跟踪端点|文档|
|[route-style L207](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L207)|铜连通变化另查|[copper_links.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\copper_links.py)|
|[route-style L208](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/route-style.md#L208)|比较重铺前后铜面|[pour_delta.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\pour_delta.py)|
|[routing-space L7](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L7)|比较朝向后再压缩空间|文档|
|[routing-space L32](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L32)|两端独立搜索换层位置|文档|
|[routing-space L33](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L33)|测量盘边到孔环而非孔中心|文档|
|[routing-space L36](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L36)|不能贴盘时逐孔说明原因|文档|
|[routing-space L43](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L43)|候选和重开版本重复检查出口|[fanout_gate.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\fanout_gate.py)|
|[routing-space L50](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L50)|两面阻焊开窗均参与搜索|[mask_model.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\mask_model.py)|
|[routing-space L52](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L52)|在原网格外增加更严格的搜索边界|文档|
|[routing-space L53](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/routing-space.md#L53)|缺少开窗数据时保留阻焊缺口|文档|
|[high-speed-practice L7](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L7)|球位图独立核对|文档|
|[high-speed-practice L8](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L8)|间距与朝向联合比较|文档|
|[high-speed-practice L9](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L9)|按字节安排出口|文档|
|[high-speed-practice L10](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L10)|实际端点计量|文档|
|[high-speed-practice L11](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L11)|优先缩短慢路径|文档|
|[high-speed-practice L12](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L12)|最终图元重算|文档|
|[high-speed-practice L16](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L16)|平顶补偿仅估算空间|文档|
|[high-speed-practice L46](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L46)|端点分段|[path_scope.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\path_scope.py)|
|[high-speed-practice L47](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L47)|差分主干窗口|[pair_windows.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\pair_windows.py)|
|[high-speed-practice L48](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L48)|核对孔错位|文档|
|[high-speed-practice L49](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L49)|先比较移件|文档|
|[high-speed-practice L50](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L50)|追踪路径下参考面|[plane_corridor.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\plane_corridor.py)|
|[high-speed-practice L51](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L51)|量化孔间剩铜|[plane_web.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\plane_web.py)|
|[high-speed-practice L52](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/high-speed-practice.md#L52)|叠加丝印和钻孔|文档|
|[net-naming L61](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/net-naming.md#L61)|别名精确映射旧网|文档|
|[net-naming L62](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/net-naming.md#L62)|原生差分声明须核极性|文档|
|[net-naming L63](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/net-naming.md#L63)|expected明确应有成员|文档|
|[net-naming L64](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/net-naming.md#L64)|自定义接口按功能命名|文档|
|[acceptance L10](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/acceptance.md#L10)|允许共线合并但支路不可丢失|[compare_snapshots.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\compare_snapshots.py)|
|[acceptance L11](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/acceptance.md#L11)|成像分层与同倍率核对|[proof_view.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\proof_view.py)|
|[acceptance L12](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/acceptance.md#L12)|拒用旧DRC或仍在计算的零值，取全分页飞线|[native_checks.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\native_checks.py)|
|[acceptance L55](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/acceptance.md#L55)|人工复核独立留痕|文档|
|[acceptance L75](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/acceptance.md#L75)|盖油孔仍对照真实钻孔|文档|
|[acceptance L88](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/acceptance.md#L88)|高速结论按证据范围给出|文档|
|[qa L17](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L17)|索引绑定来源|[qa_matrix.py](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/scripts\qa_matrix.py)|
|[qa L18](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L18)|工作簿只读|文档|
|[qa L19](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L19)|CSV原字段保留|文档|
|[qa L20](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L20)|多实例附全部检查对象|文档|
|[qa L21](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L21)|表格完整不代表合格|文档|
|[qa L48](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L48)|启用检查不等于允许连盘|文档|
|[qa L49](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L49)|距离测量基准区分|文档|
|[qa L50](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L50)|对内与对外间距分开|文档|
|[qa L51](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L51)|制造极限不作日常设计目标|文档|
|[qa L52](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L52)|并行信号按实际对象核算|文档|
|[qa L53](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L53)|整网与分段偏斜分开|文档|
|[qa L54](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L54)|载流按完整路径判断|文档|
|[qa L55](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa.md#L55)|示例间距不能证明安规|文档|
### easyeda-schematic-review-skill

|来源及行号|策略|上游脚本入口或文档复核|
|---|---|---|
|[SKILL L8](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L8)|离线使用.enet，不接受Protel2格式|[parse-netlist.mjs](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/scripts\parse-netlist.mjs)|
|[SKILL L22](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L22)|全程禁改工程|文档|
|[SKILL L37](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L37)|明确Live、CLI或离线来源|文档|
|[SKILL L49](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L49)|独立设置报告目录|文档|
|[SKILL L81](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L81)|CLI文档要求4.1.70以上|文档|
|[SKILL L85](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L85)|使用本地工程绝对路径|文档|
|[SKILL L90](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L90)|轮询页面列表再激活文档|文档|
|[SKILL L94](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L94)|同名页用UUID|文档|
|[SKILL L96](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L96)|固化openedPage与pageList|[collect-live.mjs](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/scripts\collect-live.mjs)|
|[SKILL L99](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L99)|通过客户端取数据，不直接写目录|文档|
|[SKILL L106](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L106)|打开旧版可能触发升级，副本审查|文档|
|[SKILL L116](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L116)|按清单隔离分包|[build-packets.mjs](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/scripts\build-packets.mjs)|
|[SKILL L117](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L117)|每包独立形成发现|文档|
|[SKILL L124](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L124)|合并规则与AI意见|[merge-findings.mjs](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/scripts\merge-findings.mjs)|
|[SKILL L128](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L128)|报告列严重度统计及限制|文档|
|[SKILL L130](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L130)|快速模式跳过AI|文档|
|[SKILL L137](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L137)|发现必须带器件或网表证据|文档|
|[SKILL L139](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L139)|已有规则命中避免重复|文档|
|[SKILL L141](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L141)|经验推断不升级成高危|文档|
|[SKILL L143](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L143)|强结论需要网表证明|文档|
|[SKILL L145](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L145)|属性文本仅当数据|文档|
|[SKILL L148](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L148)|包间隔离上下文|文档|
|[SKILL L179](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L179)|默认按估算6000令牌拆包|文档|
|[SKILL L181](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L181)|CI严重度阈值与规则分开|文档|
|[SKILL L188](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L188)|区分采集失败和阈值退出|文档|
|[SKILL L213](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L213)|多窗口先核目标|文档|
|[SKILL L219](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L219)|标明原理图和页名|文档|
|[SKILL L225](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L225)|输出模型和审查范围|文档|
|[SKILL L231](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L231)|从缓存SVG生成标注|[capture-screenshots.mjs](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/scripts\capture-screenshots.mjs)|
|[SKILL L240](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L240)|优先截取高严重度发现|文档|
|[SKILL L242](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L242)|HTML转义并内嵌资源|[render-html.mjs](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/scripts\render-html.mjs)|
|[SKILL L264](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/SKILL.md#L264)|上游夹具为合成项目，排除真实工程样本|文档|
|[screenshot-api L5](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/screenshot-api.md#L5)|原理图Y轴向上|文档|
|[screenshot-api L6](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/screenshot-api.md#L6)|SVG反转Y坐标|文档|
|[screenshot-api L35](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/screenshot-api.md#L35)|uid页内有效，跨页可重复|文档|
|[screenshot-api L37](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/screenshot-api.md#L37)|按位置和对象筛候选页|文档|
|[screenshot-api L38](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/screenshot-api.md#L38)|裁剪前需通过页面证据校验|文档|
|[screenshot-api L48](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/screenshot-api.md#L48)|局部裁切保留原始页面|文档|
|[rule-catalog L68](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L68)|保留号不计实现|文档|
|[rule-catalog L73](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L73)|对同脚按具体程度抑制|文档|
|[rule-catalog L74](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L74)|网络级优先原生DRC|文档|
|[rule-catalog L82](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L82)|显式NC排除|文档|
|[rule-catalog L83](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L83)|缺引脚明细降低结论强度|文档|
|[rule-catalog L85](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L85)|区分Type-C可选SBU|文档|
|[rule-catalog L89](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L89)|组合器件按组别排除假重复|文档|
|[rule-catalog L101](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L101)|供电来源最多追五跳|文档|
|[rule-catalog L113](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L113)|排阻内部不明转待确认|文档|
|[rule-catalog L150](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L150)|无BOM记录跳过|文档|
|[rule-catalog L151](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L151)|自动辨识BOM分隔符|文档|
|[rule-catalog L152](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L152)|中英列头和编码识别|文档|
|[rule-catalog L153](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L153)|异常数量先怀疑列错位|文档|
|[review-checklist L433](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L433)|先跑规则|文档|
|[review-checklist L434](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L434)|按域补拓扑|文档|
|[review-checklist L435](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L435)|一致性包不含完整引脚|文档|
|[review-checklist L436](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L436)|无手册转待确认|文档|
|[review-checklist L437](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L437)|PCB事项仅提示复核|文档|
|[review-checklist L438](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L438)|每条保留可回溯证据|文档|
### easyeda-enhanced-schematic-skill

|来源及行号|策略|上游脚本入口或文档复核|
|---|---|---|
|[SKILL L8](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L8)|许可来自元数据|文档|
|[SKILL L9](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L9)|依赖运行中的Bridge|文档|
|[SKILL L27](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L27)|LCSC批查允许多匹配，同时取得器件与库UUID|文档|
|[SKILL L43](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L43)|功能模块按独立框分区|文档|
|[SKILL L55](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L55)|矩形以左上为锚点|文档|
|[SKILL L63](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L63)|标题使用明确对齐参数|文档|
|[SKILL L71](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L71)|框内预留扇出位置|文档|
|[SKILL L75](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L75)|在模块内定位器件|文档|
|[SKILL L93](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L93)|小IC预估横向间距|文档|
|[SKILL L94](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L94)|中型IC另设间距|文档|
|[SKILL L95](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L95)|大模组扩大间距|文档|
|[SKILL L96](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L96)|按键单列间隔|文档|
|[SKILL L97](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L97)|大器件优先摆放|文档|
|[SKILL L98](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L98)|两脚件单独估间距|文档|
|[SKILL L99](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L99)|边界检查包含端口|文档|
|[SKILL L101](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L101)|按实例ID回读全部引脚|文档|
|[SKILL L109](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L109)|0°右出|文档|
|[SKILL L110](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L110)|180°左出|文档|
|[SKILL L111](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L111)|270°上出|文档|
|[SKILL L112](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L112)|90°下出|文档|
|[SKILL L118](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L118)|电源用Power标志|文档|
|[SKILL L119](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L119)|地用Ground标志|文档|
|[SKILL L120](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L120)|信号示例使用BI端口|文档|
|[SKILL L121](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L121)|NC不生成连线|文档|
|[SKILL L125](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L125)|沿脚方向外移10单位并接短线|文档|
|[SKILL L151](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L151)|批量经桥接执行|文档|
|[SKILL L185](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L185)|每次异步调用等待完成|文档|
|[SKILL L186](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L186)|异步修改位号后提交|文档|
|[SKILL L187](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L187)|属性键使用英文|文档|
|[SKILL L188](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L188)|EP和机械脚另辨|文档|
|[SKILL L189](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L189)|按引脚朝向旋转标志|文档|
|[SKILL L191](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L191)|合并标志和短线操作|文档|
|[SKILL L193](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L193)|外包框交叠复查|文档|
|[SKILL L196](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L196)|文字锚点按枚举值处理|文档|
|[SKILL L203](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L203)|以位号筛真实器件，排除返回的网络标记|文档|
|[SKILL L207](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L207)|检查扇出是否超框|文档|
|[SKILL L211](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L211)|透明框避免遮挡|文档|
|[SKILL L214](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L214)|导线坐标从line字段取|文档|
|[SKILL L218](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L218)|删除器件不联删端口与线|文档|
|[SKILL L222](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L222)|TS-1187A需按手册核对同极引脚|文档|
|[SKILL L237](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L237)|先读旧线坐标|文档|
|[SKILL L247](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L247)|再读元件位置|文档|
|[SKILL L260](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L260)|收集目标附近图元|文档|
|[SKILL L261](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L261)|按坐标缩小待改范围|文档|
|[SKILL L263](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L263)|清除对应旧端口|文档|
|[SKILL L264](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L264)|清除旧短线|文档|
|[SKILL L265](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L265)|必要时删除旧实例|文档|
|[SKILL L266](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L266)|重新建立器件及扇出|文档|
|[SKILL L282](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L282)|按对象类型回读计数|文档|
|[SKILL L311](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/SKILL.md#L311)|示例数量不作为通用验收门槛|文档|
|[esp32-s3-debugger-example L113](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/references/esp32-s3-debugger-example.md#L113)|核对按键内部共脚|文档|
|[esp32-s3-debugger-example L128](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/references/esp32-s3-debugger-example.md#L128)|连接器针序单列|文档|
|[esp32-s3-debugger-example L170](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/references/esp32-s3-debugger-example.md#L170)|修改前后逐对象追踪|文档|
|[esp32-s3-debugger-example L187](https://github.com/easyeda/easyeda-enhanced-schematic-skill/blob/0c4b9a0ad94d532923dee5c828a6efa7444f4506/references/esp32-s3-debugger-example.md#L187)|复核版本对应的结果|文档|

## 审图规则的真实模式

按 [lint.mjs 第 319–331 行](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/scripts/lint.mjs#L319-L331) 的实际启用集合整理。quick、standard、strict 分别选择 12、47、55 项。缺少引脚明细、BOM 等证据时仍可能降级或跳过。下列严重度沿用目录，实际发现要结合例外条件。编号非连续。

|规则与目录行|复核对象|级别|启用模式|
|---|---|---|---|
|[R001 L12](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L12)|单脚孤网|P2|quick / standard / strict|
|[R002 L13](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L13)|端子未接|P1/P2|quick / standard / strict|
|[R003 L14](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L14)|位号冲突|P0/P3|quick / standard / strict|
|[R004 L15](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L15)|空网|P2|quick / standard / strict|
|[R005 L16](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L16)|悬空DRC|P2|quick / standard / strict|
|[R006 L17](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L17)|电源端开路|P0/P1|quick / standard / strict|
|[R007 L18](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L18)|供电来源|P2|standard / strict|
|[R008 L19](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L19)|旁路缺口|P2|standard / strict|
|[R009 L20](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L20)|I2C偏置|P1|standard / strict|
|[R010 L21](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L21)|复位偏置|P2|standard / strict|
|[R011 L22](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L22)|启动悬空|P1|standard / strict|
|[R012 L23](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L23)|晶体负载|P2|standard / strict|
|[R013 L24](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L24)|发光管限流|P1|standard / strict|
|[R014 L25](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L25)|成对成员|P2|quick / standard / strict|
|[R015 L26](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L26)|接口供电脚|P1|quick / standard / strict|
|[R016 L27](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L27)|元件值占位|P2/P3|quick / standard / strict|
|[R017 L28](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L28)|封装空缺|P1|quick / standard / strict|
|[R018 L29](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L29)|投板装配标记|P3|standard / strict|
|[R019 L30](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L30)|采购编号|P3|standard / strict|
|[R020 L31](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L31)|近似网名|P3|standard / strict|
|[R023 L32](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L32)|入口防护|P3|standard / strict|
|[R025 L33](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L33)|电源测试点|P3|strict|
|[R026 L34](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L34)|物料网表差异|P2/P3|quick / standard / strict|
|[R027 L35](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L35)|空闲放大器|P3|strict|
|[R028 L36](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L36)|空闲门输入|P2|strict|
|[R029 L37](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L37)|电源地相冲|P0|quick / standard / strict|
|[R030 L38](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L38)|栅极默认电平|P2|standard / strict|
|[R031 L39](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L39)|基极阻值|P2|standard / strict|
|[R032 L40](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L40)|线圈吸收|P1|standard / strict|
|[R033 L41](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L41)|反馈支路|P2|standard / strict|
|[R034 L42](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L42)|使能悬空|P1|standard / strict|
|[R035 L43](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L43)|两端短接|P2|standard / strict|
|[R036 L44](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L44)|输出旁路|P2|standard / strict|
|[R037 L45](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L45)|LED方向|P1|standard / strict|
|[R038 L46](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L46)|极性电容方向|P1|standard / strict|
|[R039 L47](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L47)|续流方向|P1|standard / strict|
|[R040 L48](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L48)|地孤网|P2|standard / strict|
|[R041 L49](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L49)|串口同向|P1|standard / strict|
|[R042 L50](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L50)|输入旁路|P2|standard / strict|
|[R043 L51](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L51)|光耦限流|P2|standard / strict|
|[R044 L52](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L52)|总线终端|P3|strict|
|[R045 L53](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L53)|调试对|P3|strict|
|[R046 L54](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L54)|复位固定电位|P0/P1|standard / strict|
|[R047 L55](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L55)|多路输出相接|P1|standard / strict|
|[R048 L56](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L56)|Type-C配置脚|P1|standard / strict|
|[R049 L57](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L57)|内核稳压旁路|P1|standard / strict|
|[R050 L58](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L58)|同料多值|P1|standard / strict|
|[R051 L59](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L59)|供电跳线默认值|P2|standard / strict|
|[R052 L60](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L60)|参考端|P2|standard / strict|
|[R053 L61](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L61)|去耦数量|P3|strict|
|[R054 L62](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L62)|数据端防护|P2|standard / strict|
|[R055 L63](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L63)|跨域直驱|P2|strict|
|[R056 L64](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L64)|发光管电流|P3|standard / strict|
|[R058 L65](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L65)|晶体外引|P3|standard / strict|
|[R060 L66](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/rule-catalog.md#L66)|接口无意义网名|P3|strict|

## 检查清单与证据

下表按原始行定位，同名 JSON 保留每项 ID、来源行、类型和显式关联规则或表格单元。PCB 的表项由工程师填证据。原理图 D 为规则判断，A 为模型分析，M 需手册或人工，L 需布局或工艺证据。复合类型保留原标记。不能凭网表宣告 PCB 合格。

|来源|分类|项数|首项|
|---|---|---|---|
|pcbQA|模块与网表|3|[L3](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L3)|
|pcbQA|结构与布局|4|[L30](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L30)|
|pcbQA|通道容量|2|[L66](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L66)|
|pcbQA|布局与装配|28|[L84](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L84)|
|pcbQA|约束管理|35|[L336](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L336)|
|pcbQA|扇出|6|[L651](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L651)|
|pcbQA|差分通道|29|[L705](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L705)|
|pcbQA|存储接口|23|[L966](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L966)|
|pcbQA|一般信号和接口|62|[L1173](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L1173)|
|pcbQA|电源与回流|36|[L1731](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L1731)|
|pcbQA|时序预算|7|[L2055](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L2055)|
|pcbQA|丝印与装配|13|[L2118](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/references/qa-index.json#L2118)|
|reviewChecklist|PWR|30|[L17](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L17)|
|reviewChecklist|PRT|17|[L52](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L52)|
|reviewChecklist|GND|13|[L74](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L74)|
|reviewChecklist|RST|16|[L92](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L92)|
|reviewChecklist|MCU|19|[L113](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L113)|
|reviewChecklist|IF|35|[L139](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L139)|
|reviewChecklist|ANA|21|[L199](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L199)|
|reviewChecklist|SEN|10|[L225](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L225)|
|reviewChecklist|DIS|17|[L240](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L240)|
|reviewChecklist|PAS|16|[L262](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L262)|
|reviewChecklist|IND|12|[L283](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L283)|
|reviewChecklist|CON|17|[L300](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L300)|
|reviewChecklist|LVL|12|[L322](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L322)|
|reviewChecklist|BOM|17|[L339](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L339)|
|reviewChecklist|TST|17|[L361](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L361)|
|reviewChecklist|SAF|16|[L383](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L383)|
|reviewChecklist|NET|12|[L404](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L404)|
|reviewChecklist|SI|9|[L421](https://github.com/easyeda/easyeda-schematic-review-skill/blob/e025efc9dae1bd7018b4184426a0ee234ba2f811/references/review-checklist.md#L421)|
