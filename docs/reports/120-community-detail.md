# 120 补充 · 入口策略逐段索引

30 份固定版本入口，388 组动作，其中 118 组注明限制。按入口行序逐段提取动作，合并同一决策的连续规则或表格行。部分长行只读到动作及对象，未覆盖的条件须回原文核对。限制标记只对应已提炼的否定或范围要求，未标记不意味着可自由执行。不将案例参数、客户端模式、安装方法或订单流程当成项目规则。仅见工具入口的内容按上游描述登记，没有据此判定实现可用。

本轮限定入口文件。附属文档、脚本、资源、样例、测试和其他语言版本只查目录，未逐文件核内容或执行。按固定提交的 Git 文件树统计，扣除选读入口和已核对的根许可文件，合计 1981 个未读文件，跨仓库不去重。每节依次列文档、代码和其他文件数。JSON 中 unmappedNonemptyLines 列出没有归入下表的非空行，含标题、示例、步骤索引与遗漏。

## 使用时需区分的条件

- 相邻同网矩形盘的短边扇出见 easyeda 第 41 行。Jerry-LI-2026 第 36 行另区分功率并联和逻辑细脚。两者应在对应封装及焊接条件下对照。
- orangeburger-wang 第 39 行仅在上游离线预演允许预设平面，不能由此判定 MakerMind 实铜连通。
- v0id-byte 采用旧工程格式，Mouren-Lee 采用半离线流程。仅作为方法线索，不改变嘉立创全在线优先和禁用客户端布线的选择。

## jackwang988/jlceda-pcb-ai-workflow

[4d7068f24274](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md) · MIT（数据例外） · 未读 66 个（文档 21、代码 25、其他 20）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [17](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L17) | 验证 | 段落 | 退出成功仅代表覆盖内通过 |
| [21–25](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L21-L25) | 布局 | 段落 | 按拓扑分区预留通道并测量外框 |
| [28–30](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L28-L30) | 边界 | 列表 | **限制** 禁止下单、上传和已知阻塞调用 |
| [31–32](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L31-L32) | 规则 | 列表 | **限制** 缺来源或证据不放行，不能改网删件规避问题 |
| [33–34](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L33-L34) | 回读 | 列表 | 保存后按统一单位和层号对账 |
| [35–36](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L35-L36) | 变更 | 列表 | **限制** 未经确认和备份禁止清板，留原始确认记录 |
| [42–43](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L42-L43) | 选型 | 表格 | 量化需求与工艺后核实料号、脚号及封装 |
| [44–45](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L44-L45) | 布局 | 表格 | 原理图先过电气检查，机械与方向约束进入布线 |
| [46–49](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L46-L49) | 交付 | 表格 | 复核铜层、物料和坐标，记录依据与人工项 |
| [60–71](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L60-L71) | 验证 | 段落 | 导出与检查分离，跟踪规范变化 |
| [74](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L74) | 规则 | 段落 | **限制** 阈值按来源集中维护，禁止散落常量 |
| [78](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L78) | 规则 | 段落 | 区分工艺超限和建议性告警 |
| [82–85](https://github.com/jackwang988/jlceda-pcb-ai-workflow/blob/4d7068f242749087e3c1ace6b6d3469946756026/SKILL.md#L82-L85) | 验证 | 列表 | **限制** 粗筛不能代替原生检查，文件存在不能证明正确 |

## Mouren-Lee/jlceda-board-design

[a0b15fd49133](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md) · 根目录未见许可 · 未读 70 个（文档 17、代码 40、其他 13）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [21](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L21) | 回读 | 段落 | **限制** 按具体签名查询，不整库倾倒接口定义 |
| [25–26](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L25-L26) | 回读 | 列表 | 按上游半离线流程整工程备份并保存 |
| [27–29](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L27-L29) | 布线 | 列表 | **限制** 禁止内置布线，先离线验证再分块落板 |
| [33](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L33) | 变更 | 段落 | **限制** 局部任务不扩展到全部阶段 |
| [37–38](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L37-L38) | 规则 | 表格 | 核会话并冻结供电和层数 |
| [39–40](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L39-L40) | 原理 | 表格 | 根据复杂度调纸幅，逐区检查网表与选型 |
| [41–42](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L41-L42) | 布局 | 表格 | 分模块布置，按负载选择电源线宽 |
| [43–44](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L43-L44) | 铺铜 | 表格 | 按层数设计内缩与缝合并复查几何 |
| [45–47](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L45-L47) | 铺铜 | 表格 | 限定泪滴对象，反查导出孤岛和各面丝印 |
| [48–52](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L48-L52) | 布局 | 表格 | 同条件评选整板候选并从真实工程取几何 |
| [56–61](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L56-L61) | 验证 | 列表 | **限制** 只查快照，不写工程，未覆盖项不算通过 |
| [70–72](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L70-L72) | 原理 | 列表 | 按器件规模和接口分页准备原理图 |
| [73–75](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L73-L75) | 原理 | 列表 | 标空脚保留坐标，移动保留镜像，按实际引脚接线 |
| [76–77](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L76-L77) | 回读 | 列表 | 另次调用核网表，按版本处理导入 |
| [78–81](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L78-L81) | 规则 | 列表 | 按层识别通孔，重核规则并分页读飞线 |
| [82–86](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L82-L86) | 回读 | 列表 | 按激活文档导出，删除与重建分步执行 |
| [87](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L87) | 规则 | 列表 | 分开标注盘径和孔径并核盘中孔 |
| [97–99](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L97-L99) | 布线 | 表格 | 按回流与跨分割风险分簇局部重布 |
| [100](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L100) | 变更 | 表格 | **限制** 修复前留快照，连续无改善时停止并回退 |
| [104–110](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L104-L110) | 验证 | 表格 | 对照文档索引、原理与板图快照及导出层 |
| [111–113](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L111-L113) | 布局 | 表格 | 衡量模块聚合度，按并查集归并冲突 |
| [114–116](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L114-L116) | 布线 | 表格 | **限制** 保护关键网，教学单层算法不能当全板方案 |
| [117–118](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L117-L118) | 铺铜 | 表格 | 核对填充替代泪滴和导出死铜 |
| [119–124](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L119-L124) | 验证 | 表格 | 用回归板及版本升级后的只读样本检查证据 |
| [128](https://github.com/Mouren-Lee/jlceda-board-design/blob/a0b15fd4913301423f9ca7b8c5b1eae33ccef3b9/SKILL.md#L128) | 交付 | 段落 | 按器件、网络、引脚和铜对象量化状态 |

## guo87g9/jlceda-project-design

[5e0c731ebdb3](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md) · MIT · 未读 70 个（文档 39、代码 26、其他 5）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [10](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L10) | 边界 | 段落 | **限制** 项目产物不写进技能目录 |
| [12](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L12) | 回读 | 段落 | **限制** 仅文件检查不启编辑器，审查不改板，执行须真实回读 |
| [16–17](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L16-L17) | 需求 | 表格 | 分轮确认方案并复用已核实会话 |
| [18–19](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L18-L19) | 电源 | 表格 | 遍历开关组合，检查反灌和启动脚 |
| [20–21](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L20-L21) | 电源 | 表格 | 分段核浪涌和复位，双向核插头与负载分流 |
| [22–23](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L22-L23) | 原理 | 表格 | 核同步采样、首样及射频干扰 |
| [24–26](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L24-L26) | 布局 | 表格 | 比较铜损、耐压、偏斜和阶跃压降 |
| [27–29](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L27-L29) | 原理 | 表格 | 换封装逐脚复查，核变更及装配标记 |
| [30–31](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L30-L31) | 电源 | 表格 | 核实铜颈分流，仅有晶振时加专项核查 |
| [32–34](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L32-L34) | 验证 | 表格 | 仿真和实际制造数据分别核验，使用项目规则 |
| [38–42](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L38-L42) | 需求 | 列表 | 新建先确认，改版先对版本，只读审查按风险排序 |
| [46–47](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L46-L47) | 回读 | 列表 | 核对客户端、工程、板和图页身份 |
| [48–49](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L48-L49) | 回读 | 列表 | 小批写入核实真实对象后应用变更 |
| [50–51](https://github.com/guo87g9/jlceda-project-design/blob/5e0c731ebdb3eff0110886c301d3fa64db34f89d/zh-CN/jlceda-project-design/SKILL.md#L50-L51) | 交付 | 列表 | 按同版文件清单记录证据及未覆盖项 |

## LuweiLiao/jlceda-skill

[7c3bf1b428ad](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md) · MIT · 未读 25 个（文档 15、代码 5、其他 5）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [12](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L12) | 变更 | 段落 | **限制** 不将局部修线扩大为整板重做 |
| [16–20](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L16-L20) | 边界 | 列表 | **限制** 只读任务不写入，不自行安装、授权或采购 |
| [24–26](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L24-L26) | 原理 | 段落 | 按任务阶段核每个模块引脚 |
| [30–31](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L30-L31) | 选型 | 表格 | 核电流、上电状态、信号作用域和不装件 |
| [32–34](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L32-L34) | 布局 | 表格 | 依据本体预留通道，逐支路核回流及同版输出 |
| [36](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L36) | 规则 | 段落 | **限制** 通用值不得覆盖工程约束 |
| [40–46](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L40-L46) | 变更 | 列表 | 记下允许动作和原板基线，区分强制与偏好 |
| [52–53](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L52-L53) | 布局 | 列表 | 按脚序和服务对象比较成组方向与路径 |
| [54–56](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L54-L56) | 回读 | 列表 | 轮廓检查后成组移动与重接，重开核连通 |
| [57](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L57) | 交付 | 列表 | **限制** 未完成事项不得随阶段推进消失 |
| [61–64](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L61-L64) | 验证 | 列表 | 按器件、线路、重复模块和持久化分别核对 |
| [68–72](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L68-L72) | 交付 | 段落 | 区分计划、写入、重开、连通和视觉结果 |
| [76](https://github.com/LuweiLiao/jlceda-skill/blob/7c3bf1b428ad28224d98bc971328ec8eb66d39a4/skills/jlceda-pcb/SKILL.md#L76) | 验证 | 段落 | 记录问题根因与改进复测方法 |

## MaNiaFans/jlceda-preflight

[f694e41d1fe2](https://github.com/MaNiaFans/jlceda-preflight/blob/f694e41d1fe29afb8ab52d609e10639f8b1c7bee/SKILL.md) · 根目录未见许可 · 未读 6 个（文档 2、代码 1、其他 3）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–10](https://github.com/MaNiaFans/jlceda-preflight/blob/f694e41d1fe29afb8ab52d609e10639f8b1c7bee/SKILL.md#L8-L10) | 需求 | 列表 | 先核客户端，分别记录约束与器件 |
| [11–13](https://github.com/MaNiaFans/jlceda-preflight/blob/f694e41d1fe29afb8ab52d609e10639f8b1c7bee/SKILL.md#L11-L13) | 原理 | 列表 | 分模块网表落盘后布线和核对导出 |
| [16–18](https://github.com/MaNiaFans/jlceda-preflight/blob/f694e41d1fe29afb8ab52d609e10639f8b1c7bee/SKILL.md#L16-L18) | 变更 | 列表 | **限制** 用户确认差异后仅改受影响部分，不动锁定项 |
| [21](https://github.com/MaNiaFans/jlceda-preflight/blob/f694e41d1fe29afb8ab52d609e10639f8b1c7bee/SKILL.md#L21) | 需求 | 段落 | **限制** 要求冲突时停止写入并列备选 |

## Lorin1470/jlceda-pcb-agent-skill

[663c7d88bc76](https://github.com/Lorin1470/jlceda-pcb-agent-skill/blob/663c7d88bc761623eef458908ba1c14ccb483531/SKILL.md) · MIT · 未读 10 个（文档 5、代码 2、其他 3）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–15](https://github.com/Lorin1470/jlceda-pcb-agent-skill/blob/663c7d88bc761623eef458908ba1c14ccb483531/SKILL.md#L8-L15) | 回读 | 列表 | **限制** 先解析原包并定位真实对象，不改原件 |
| [16–22](https://github.com/Lorin1470/jlceda-pcb-agent-skill/blob/663c7d88bc761623eef458908ba1c14ccb483531/SKILL.md#L16-L22) | 证据 | 列表 | 区分观测与计算，保留原坐标 |
| [26–30](https://github.com/Lorin1470/jlceda-pcb-agent-skill/blob/663c7d88bc761623eef458908ba1c14ccb483531/SKILL.md#L26-L30) | 检查 | 列表 | **限制** 不能仅凭悬空、名称或距离判电气故障 |
| [40–44](https://github.com/Lorin1470/jlceda-pcb-agent-skill/blob/663c7d88bc761623eef458908ba1c14ccb483531/SKILL.md#L40-L44) | 回读 | 段落 | 先探测陌生格式再生成结构化摘要 |

## Xulijun180/jlceda-pcb-workflow

[1103ece67f49](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md) · MIT · 未读 91 个（文档 14、代码 43、其他 34）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [10](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L10) | 边界 | 段落 | **限制** 审查时禁止同步、写入及采购 |
| [14–16](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L14-L16) | 布线 | 段落 | 保留内层，关键网先行，合并线路与电源规格 |
| [20](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L20) | 原理 | 段落 | 先定网格再分开落件与接线 |
| [24–30](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L24-L30) | 验证 | 段落 | 先查仿真环境，独立规格对照几何与缺项 |
| [32](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L32) | 选型 | 列表 | 按固件和手册核逻辑电平、去耦和上拉 |
| [33](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L33) | 布局 | 列表 | **限制** 只动指定器件，在副本按真实焊盘试排 |
| [34–35](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L34-L35) | 回流 | 列表 | 核参考面、极性、偏斜及回流孔，检查与导出同配置 |
| [39–43](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L39-L43) | 回读 | 列表 | **限制** 完整备份后用隔离会话，只关闭自己开的实例 |
| [47–48](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L47-L48) | 需求 | 列表 | 对照最大负载、接口针序和指定库 |
| [49–50](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L49-L50) | 布局 | 列表 | 先排机械和碰撞，按核实铜段估算供电 |
| [51–53](https://github.com/Xulijun180/jlceda-pcb-workflow/blob/1103ece67f49d1befd19247793eb85c0777fcec8/SKILL.md#L51-L53) | 交付 | 列表 | **限制** 仅按要求导出，错误先处理再续 |

## WuXiaoMuer/pcb-craft

[ac5b94190b95](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md) · MIT · 未读 33 个（文档 12、代码 1、其他 20）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [13–16](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L13-L16) | 需求 | 列表 | 核现有资料、约束和假设后备份 |
| [17–23](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L17-L23) | 布局 | 列表 | 先锁结构，接口先于主控，关键线先于覆铜，重开核查 |
| [25–27](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L25-L27) | 验证 | 段落 | **限制** 软件结果不能证明硬件实际行为 |
| [29](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L29) | 质量 | 段落 | **限制** 整齐或效率不能弥补电气缺陷 |
| [33–44](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L33-L44) | 需求 | 列表 | 先读工程补齐电流峰值、叠层和接口条件 |
| [48–51](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L48-L51) | 选型 | 列表 | 交叉核料号、封装和被动件降额 |
| [52–56](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L52-L56) | 原理 | 列表 | 按最坏负载列电源树，查跨页标签与隐藏脚 |
| [60–62](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L60-L62) | 回流 | 列表 | 逐层记参考面并预留配电空间 |
| [66–70](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L66-L70) | 布局 | 列表 | 固定基线，四组独立摆位按模块试走 |
| [71–75](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L71-L75) | 验证 | 列表 | 整板同条件试布并等比例展示选版 |
| [81–84](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L81-L84) | 布局 | 列表 | 锁轮廓和槽孔，接口旁放保护件，主控留扇出 |
| [85–86](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L85-L86) | 布局 | 列表 | 隔开模拟与噪声源，统一同类器件方向 |
| [90–92](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L90-L92) | 布线 | 列表 | 先留电源通道，按总线顺序和出口走折线 |
| [93–96](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L93-L96) | 回流 | 列表 | 检查连续参考和换层地孔，差分并行，晶振短环 |
| [97–105](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L97-L105) | 铺铜 | 列表 | 改线重铺去孤岛，另核开关环路及晶振 |
| [109–121](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L109-L121) | 规则 | 列表 | 模板仅作起点，依铜厚压降重算并核当前工艺 |
| [125–129](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L125-L129) | 丝印 | 列表 | 逐件核标号、极性与插头视角，切换铜层可见性 |
| [135–140](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L135-L140) | 验证 | 列表 | 核无飞线、板框闭合、器件与关键网一致 |
| [141–146](https://github.com/WuXiaoMuer/pcb-craft/blob/ac5b94190b9559aedaa2b84f5207db276ae46038/skills/pcb-craft/SKILL.md#L141-L146) | 交付 | 列表 | 同版复查重铺连通、装配变体、钻孔与采购号 |

## sang556/dvlceda-pcb-ai-workflow

[6cb81a09e8b6](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md) · MIT（数据例外） · 未读 91 个（文档 33、代码 32、其他 26）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [15–17](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L15-L17) | 交付 | 段落 | 分阶段留存决策，本地封存与平台交接分开 |
| [21](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L21) | 结构 | 段落 | 按同版坐标核插拔空间，结构变化反查板框和避铜 |
| [25–29](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L25-L29) | 布局 | 段落 | **限制** 几何快照不能代替原生检查 |
| [32–35](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L32-L35) | 边界 | 列表 | **限制** 禁止下单、猜工艺或放松规则规避问题 |
| [36–40](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L36-L40) | 回读 | 列表 | **限制** 核层号与保存结果，未经备份和用户确认不得清板 |
| [44](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L44) | 回流 | 段落 | 射频布局前查叠层，重开后核接地 |
| [50–53](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L50-L53) | 选型 | 表格 | 核连接就绪、工艺声明、料号和拓扑 |
| [54](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L54) | 回读 | 表格 | **限制** 库更新成功不能代替图纸实例及引脚复核 |
| [55–59](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L55-L59) | 交付 | 表格 | 按约束核布局及导出，明确能力范围 |
| [86](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L86) | 规则 | 段落 | **限制** 阈值必须有来源，不嵌入脚本 |
| [94–97](https://github.com/sang556/dvlceda-pcb-ai-workflow/blob/6cb81a09e8b60b4a478b31c4e6b54e86c36917e3/SKILL.md#L94-L97) | 验证 | 列表 | **限制** 粗筛不替代几何或功能验收 |

## lalala-code/pcb-eye

[c31d0541c55d](https://github.com/lalala-code/pcb-eye/blob/c31d0541c55d1ecc9da2262f0910f2d4f9eb60ff/skills/pcb-visual-review/SKILL.md) · MIT + No Capture · 未读 64 个（文档 7、代码 46、其他 11）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [12–15](https://github.com/lalala-code/pcb-eye/blob/c31d0541c55d1ecc9da2262f0910f2d4f9eb60ff/skills/pcb-visual-review/SKILL.md#L12-L15) | 回读 | 列表 | 先核路径、层数及对象规模 |
| [17–20](https://github.com/lalala-code/pcb-eye/blob/c31d0541c55d1ecc9da2262f0910f2d4f9eb60ff/skills/pcb-visual-review/SKILL.md#L17-L20) | 检查 | 列表 | 按风险级附坐标、重叠量和发现编号 |
| [22–26](https://github.com/lalala-code/pcb-eye/blob/c31d0541c55d1ecc9da2262f0910f2d4f9eb60ff/skills/pcb-visual-review/SKILL.md#L22-L26) | 布局 | 列表 | 图像确认可疑点，排除有意留空后再查移件净距 |
| [28–33](https://github.com/lalala-code/pcb-eye/blob/c31d0541c55d1ecc9da2262f0910f2d4f9eb60ff/skills/pcb-visual-review/SKILL.md#L28-L33) | 变更 | 列表 | **限制** 仅丝印允许预演后确认写回，失败回滚 |
| [37–38](https://github.com/lalala-code/pcb-eye/blob/c31d0541c55d1ecc9da2262f0910f2d4f9eb60ff/skills/pcb-visual-review/SKILL.md#L37-L38) | 交付 | 列表 | 按发现编号分开缺陷和误报 |

## jinge-oss/jlc-tapeout-guard

[db34b88f9a1f](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md) · MIT · 未读 55 个（文档 17、代码 9、其他 29）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [14](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md#L14) | 验证 | 段落 | **限制** 禁止只凭编辑器DRC认定可生产 |
| [18–21](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md#L18-L21) | 变更 | 列表 | 只读探测并按复杂度分级，修改前备份 |
| [23–25](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md#L23-L25) | 回读 | 列表 | 核稳压反馈和电流，关闭后独立复核网表 |
| [27–29](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md#L27-L29) | 结构 | 列表 | 查同网盘、本体和钻孔重叠 |
| [31–33](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md#L31-L33) | 结构 | 列表 | 以插拔向量与板外法向夹角核接口朝向 |
| [35–40](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md#L35-L40) | 连通 | 列表 | 反查导出铜连通分量，分别统计短路、断网和缺铜脚 |
| [42–44](https://github.com/jinge-oss/jlc-tapeout-guard/blob/db34b88f9a1f371af6b235c75b8875f1492302c8/skills/jlc-tapeout-guard/SKILL.md#L42-L44) | 交付 | 列表 | 核底部开口与焊膏，分离离线装配清单 |

## FrostyT0216/pcb-beginner-coach

[f3ab90afc7df](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md) · 署名与限制使用 v1.0 · 未读 23 个（文档 10、代码 6、其他 7）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [32–36](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L32-L36) | 交付 | 列表 | 按用户语言对应实际界面术语 |
| [37–46](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L37-L46) | 验证 | 列表 | **限制** 不跳过原理审查，关键料列资料依据并双单位报告 |
| [47–63](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L47-L63) | 回读 | 列表 | 复用已有会话，临时实例单独管理 |
| [69–86](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L69-L86) | 规划 | 列表 | **限制** 索引多板与占位值，无布线时不作走线结论 |
| [94–100](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L94-L100) | 选型 | 列表 | 按器件实例核脚序、压差、耐压及逻辑阈值 |
| [101–107](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L101-L107) | 原理 | 列表 | 查启动绑带、外围计算、栅驱、偏置与保护极性 |
| [116–137](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L116-L137) | 布局 | 列表 | 将板框、安装孔和天线禁区写入分步计划 |
| [142–150](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L142-L150) | 布局 | 列表 | 区分既有裸板与仅原理推演 |
| [156–171](https://github.com/FrostyT0216/pcb-beginner-coach/blob/f3ab90afc7dfb3572566422435202349f4cf491f/SKILL.md#L156-L171) | 验证 | 列表 | **限制** 只对已有线路查拐角、残桩和前后差异 |

## v0id-byte/lceda-pcb-automation

[8edf100a2abb](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md) · MIT · 未读 78 个（文档 7、代码 55、其他 16）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [17–20](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L17-L20) | 规则 | 列表 | **限制** 分批留快照，不调松检查消除报错 |
| [21–26](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L21-L26) | 回读 | 列表 | **限制** 调用成功非落盘凭据，先副本演练再转换单位 |
| [39–46](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L39-L46) | 回读 | 列表 | 逐文件发现标识、原点及避铜区 |
| [47–53](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L47-L53) | 布线 | 列表 | 保留平面层，逐网取孔与间距类别 |
| [61–66](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L61-L66) | 验证 | 段落 | 先取两端网表与孤岛、线宽基线 |
| [71–74](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L71-L74) | 连通 | 段落 | 先比原理变更再比同步后PCB，定位新增对象 |
| [78–82](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L78-L82) | 布局 | 列表 | 用异网盘和外框搜索合法位置，先排去耦 |
| [83–88](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L83-L88) | 布局 | 列表 | 翻面查镜像和实体轮廓，移件同步处理连线 |
| [89–95](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L89-L95) | 过孔 | 列表 | 查盘中孔和机械槽，尝试短支引出过孔 |
| [100–108](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L100-L108) | 布线 | 列表 | 按净距扩大障碍，在多层网格上搜索并核孔间距 |
| [109–115](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L109-L115) | 布线 | 列表 | 密区先比较顺序，优先大空间和限长网，端点对准盘 |
| [119–126](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L119-L126) | 铺铜 | 段落 | 重铺后定位地岛并局部缝合 |
| [129–133](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L129-L133) | 回流 | 列表 | **限制** 不在孤岛内部盲加孔，检查围堵、器件朝向和端点 |
| [139–142](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L139-L142) | 验证 | 表格 | 原规则复查并区分设计意图和两端网表差异 |
| [143–148](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L143-L148) | 验证 | 表格 | 核本体、孔径、残段、颈缩与锐角 |
| [149–155](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/SKILL.md#L149-L155) | 交付 | 表格 | 保存重开后独立审查导出和物料 |

## nengjiazhi-stack/jlc-pcb-layout-skill

[b633962856c8](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md) · MIT · 未读 53 个（文档 17、代码 8、其他 28）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [21–27](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L21-L27) | 规划 | 表格 | 分离功能块、具体芯片、计算和执行 |
| [31–36](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L31-L36) | 规则 | 列表 | **限制** 不猜参数、料号和坐标，不乱序落件或虚报未知项 |
| [37](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L37) | 验证 | 列表 | **限制** 未做原生及辅助检查不得认定完成 |
| [38](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L38) | 布线 | 列表 | **限制** 该上游同时限制自动布局与外部代布，例外须单列 |
| [39](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L39) | 变更 | 列表 | **限制** 替换前先撤旧段，逐图元记账而非按数量猜测 |
| [45–51](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L45-L51) | 规划 | 表格 | 区分只读、速查、改版与新建 |
| [71–73](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L71-L73) | 需求 | 列表 | 去掉误匹配功能块，补电流与专用参数 |
| [95–99](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L95-L99) | 原理 | 表格 | 按缺失外围、告警和待选型分级 |
| [125–128](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L125-L128) | 规则 | 列表 | 按脚密度选层，电流与热需求影响铜厚 |
| [138–141](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L138-L141) | 布局 | 列表 | 按面积及连接分区，依尺寸排布并避开锚点 |
| [153–158](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L153-L158) | 回读 | 列表 | **限制** 逐块落盘，图元按编号对账，禁止无网覆铜 |
| [165–178](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L165-L178) | 验证 | 段落 | 合并器件、板框及铜对象快照后检查过程记录 |
| [185](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L185) | 验证 | 段落 | **限制** 无线路记录不能判断走线质量 |
| [191](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L191) | 布线 | 表格 | 检查同网共线段的重叠比例 |
| [192](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L192) | 布线 | 表格 | 累计自由端到首个节点的残段长度 |
| [193](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L193) | 布线 | 表格 | 查闭合铜环及周长 |
| [194](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L194) | 布线 | 表格 | 以曼哈顿生成树评估绕行 |
| [195–196](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L195-L196) | 变更 | 表格 | 查已删图元残留和未登记增删 |
| [210–213](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L210-L213) | 变更 | 列表 | **限制** 切段单独判断，仅有基线不能完成对账 |
| [217–220](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L217-L220) | 验证 | 列表 | **限制** 区分硬错误、建议、未查和已声明例外 |
| [226–229](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L226-L229) | 布局 | 表格 | 检查阵列对齐、节距离散、旋转和线段方向 |
| [237–238](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L237-L238) | 布局 | 表格 | 核极性件及同封装首脚方向 |
| [239–240](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L239-L240) | 结构 | 表格 | 核设备高度限制和高低件间距 |
| [241–242](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L241-L242) | 结构 | 表格 | 核电感耦合方向及重心偏移 |
| [243–244](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L243-L244) | 结构 | 表格 | 核插拔空间及定位标记分布 |
| [260–263](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L260-L263) | 规则 | 表格 | 按温升、电位差区分载流、线距和爬电 |
| [264–265](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L264-L265) | 过孔 | 表格 | 结合板厚核孔径与盘径组合 |
| [266–269](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L266-L269) | 结构 | 表格 | 区分封装、安装工艺和焊盘边界净距 |
| [270–273](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L270-L273) | 结构 | 表格 | 核板边、导轨、高度、重心与插拔余量 |
| [274–277](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L274-L277) | 布局 | 表格 | 检查极性方向、非对称基准及孔周留空 |
| [278–281](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L278-L281) | 结构 | 表格 | 区分分板工艺，核定位和测试探针空间 |
| [282–285](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L282-L285) | 布局 | 表格 | 去耦靠电源脚，串阻靠驱动，晶振下避信号，核分割电位 |
| [293–296](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L293-L296) | 原理 | 表格 | 核去耦储能、复位时间和晶体杂散电容 |
| [297–301](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L297-L301) | 原理 | 表格 | 按速率核上拉，分查双CC、总线两端和偏置 |
| [302–305](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L302-L305) | 原理 | 表格 | 核限流、源阻抗、瞬态保护与线圈续流 |
| [406–410](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L406-L410) | 边界 | 列表 | **限制** 未经授权不得删件改框，禁二进制直改、自动布线和重复叠画 |
| [411–417](https://github.com/nengjiazhi-stack/jlc-pcb-layout-skill/blob/b633962856c870414288d87383fccd080e18ee28/jlc-pcb-layout/SKILL.md#L411-L417) | 验证 | 列表 | **限制** 禁止伪造料号、脚号和检查，未经同意不改网表 |

## easyeda/easyeda-enhanced-pcb-skill

[2b890f45198f](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md) · Apache-2.0 · 未读 123 个（文档 18、代码 103、其他 2）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–18](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L8-L18) | 规划 | 表格 | **限制** 核装配与参考面，审查及参考板学习仅只读 |
| [24–26](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L24-L26) | 布局 | 列表 | 冻结基线，按电流与回流通道反推位置 |
| [27–29](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L27-L29) | 回读 | 列表 | 高速组先行，审候选后重铺、保存和独立重开 |
| [33](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L33) | 结构 | 列表 | **限制** 按实际笔宽检查同面轮廓，不容许相交 |
| [34](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L34) | 过孔 | 列表 | 同层优先，必要时从两端盘边搜索换层 |
| [35–36](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L35-L36) | 差分 | 列表 | 核端点、串阻和极性，比较双阵列间隔与分层 |
| [37–38](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L37-L38) | 规则 | 列表 | 统一接口命名并检查同组对应层 |
| [39–40](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L39-L40) | 电源 | 列表 | 核最坏分流与温升，逐端检查开尔文连接 |
| [41](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L41) | 布线 | 列表 | **限制** 相邻同网矩形盘各自出短边，不跨缝直连 |
| [42](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L42) | 布线 | 列表 | **限制** 原生弧按切线检查，不以弦线替代 |
| [43–45](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L43-L45) | 布线 | 列表 | 核各段方向、分支夹角及旋转后盘边出线 |
| [46](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L46) | 差分 | 列表 | **限制** 采用连续切弧补长，拒绝折线补偿 |
| [47](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L47) | 铺铜 | 列表 | **限制** 轮廓和内孔均避免尖角或直角 |
| [51–53](https://github.com/easyeda/easyeda-enhanced-pcb-skill/blob/2b890f45198f82c07c5e8ae7408d6e978fb16f31/SKILL.md#L51-L53) | 验证 | 段落 | 按网组去重保留叠层差异，区分写入与验收 |

## LJ951/jlc-easyeda-pcb-routing

[7ba193bd087f](https://github.com/LJ951/jlc-easyeda-pcb-routing/blob/7ba193bd087f1a789f3f6aa1623b98387c4f3fb5/SKILL.md) · MIT · 未读 7 个（文档 5、代码 0、其他 2）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [12–18](https://github.com/LJ951/jlc-easyeda-pcb-routing/blob/7ba193bd087f1a789f3f6aa1623b98387c4f3fb5/SKILL.md#L12-L18) | 布局 | 列表 | **限制** 先列叠层假设，拥挤先调摆位，未复核覆铜不得报完成 |
| [24–30](https://github.com/LJ951/jlc-easyeda-pcb-routing/blob/7ba193bd087f1a789f3f6aa1623b98387c4f3fb5/SKILL.md#L24-L30) | 规则 | 列表 | 按用户安全机械、手册、计算、工艺、工程和默认值排序 |
| [34–39](https://github.com/LJ951/jlc-easyeda-pcb-routing/blob/7ba193bd087f1a789f3f6aa1623b98387c4f3fb5/SKILL.md#L34-L39) | 规则 | 列表 | **限制** 更严要求优先，密区小孔不能全板套用 |
| [40–45](https://github.com/LJ951/jlc-easyeda-pcb-routing/blob/7ba193bd087f1a789f3f6aa1623b98387c4f3fb5/SKILL.md#L40-L45) | 电源 | 列表 | **限制** 核板边、覆铜和丝印，禁止将制造极值当作常规目标 |
| [53](https://github.com/LJ951/jlc-easyeda-pcb-routing/blob/7ba193bd087f1a789f3f6aa1623b98387c4f3fb5/SKILL.md#L53) | 证据 | 段落 | **限制** 外部资料不可读时禁止编造，补读后标明适用条件 |

## luoleiyong/jlc-pcb-design-skill

[5e0429825405](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md) · MIT · 未读 7 个（文档 5、代码 0、其他 2）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [39–45](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L39-L45) | 规则 | 列表 | **限制** 架构与选型核实后再调用接口，禁止屏蔽检查 |
| [47–53](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L47-L53) | 边界 | 列表 | **限制** 留工艺余量和阶段快照，关键网复核，不自动放行 |
| [58–60](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L58-L60) | 布局 | 列表 | **限制** 不以自动结果定关键网，不改锁定结构或侵入禁区 |
| [61–64](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L61-L64) | 边界 | 列表 | **限制** 不擅自上传、覆盖已发布版、混接电源或跳过输入约束 |
| [74–80](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L74-L80) | 规则 | 表格 | 区分板厚、外形公差及不同层数的线路要求 |
| [81–90](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L81-L90) | 过孔 | 表格 | 分别审查孔距、环宽、槽宽和金属化 |
| [91–97](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L91-L97) | 规则 | 表格 | 按加工方式核铜边、孔边、阻焊桥 |
| [98–106](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L98-L106) | 结构 | 表格 | 核字符、工具边、定位点和拼板工艺 |
| [118–125](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L118-L125) | 规划 | 表格 | 按需求、方案、原理、封装、布局、布线与制造分级 |
| [129–131](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L129-L131) | 验证 | 列表 | **限制** 未过阶段前不得默认为完成，例外留档 |
| [139–146](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L139-L146) | 需求 | 列表 | 查工作模式、接口、环境和验收计划 |
| [150–152](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L150-L152) | 需求 | 列表 | **限制** 不可猜关键输入，逐项说明假设和验证方法 |
| [170–182](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L170-L182) | 回读 | 列表 | **限制** 查连接模式并绑定会话，禁止改发布版 |
| [193–206](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L193-L206) | 回读 | 列表 | **限制** 按具体接口取签名，核内层返回，修正后仍失败即停 |
| [215–224](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L215-L224) | 原理 | 列表 | 按真实库和引脚几何接线，标空脚后核网表 |
| [228–234](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L228-L234) | 原理 | 列表 | **限制** 不隐藏供电脚、不混供电轨或省去保护，统一差分命名 |
| [240–243](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L240-L243) | 原理 | 表格 | 诊断标签端点冲突、单脚网及遮挡 |
| [255–265](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L255-L265) | 布局 | 列表 | 检查导入数量、板框坐标单位与闭合唯一性 |
| [269–272](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L269-L272) | 布局 | 列表 | 固定机械和接口后分功率、数字和模拟区 |
| [273–275](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L273-L275) | 结构 | 列表 | **限制** 天线区排除器件与铜及丝印，另核高度和板边 |
| [279–285](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L279-L285) | 布线 | 列表 | **限制** 强约束先行，按电流和参考面布线，禁止非工艺盘中孔 |
| [306–310](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L306-L310) | 铺铜 | 列表 | 复查板外器件与穿槽路径，重建后清除孤岛 |
| [314–316](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L314-L316) | 铺铜 | 列表 | **限制** 双面地避开天线，孔槽周边禁走线 |
| [324–339](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L324-L339) | 交付 | 表格 | 分查层图、钻孔、物料、坐标和文档版本 |
| [348–359](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L348-L359) | 验证 | 列表 | 核启动、保护、单点网及封装采购一致性 |
| [363–377](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L363-L377) | 验证 | 列表 | 核板框、装配、阻抗、热设计与导出层完整性 |
| [385–394](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L385-L394) | 变更 | 表格 | **限制** 追查脚号、端点、混轨及原点，不压制违规 |
| [410–411](https://github.com/luoleiyong/jlc-pcb-design-skill/blob/5e0429825405fa4a13cf88b81565f00fec7fc239/SKILL.md#L410-L411) | 规则 | 段落 | 上游文档与客户端冲突时核当前签名 |

## Jerry-LI-2026/dcdc-pcb-skill

[58def91586bc](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md) · MIT · 未读 18 个（文档 3、代码 7、其他 8）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L8) | 验证 | 段落 | **限制** 仿真与几何分开，不从相邻长度推测响应 |
| [12–15](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L12-L15) | 仿真 | 列表 | 区分样例与用户模型，在副本核依赖与工况 |
| [20–26](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L20-L26) | 布线 | 列表 | 用网表确认干扰源，按同板坐标比改版 |
| [29](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L29) | 验证 | 段落 | 按网络和证据标明每项适用性 |
| [33](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L33) | 过孔 | 表格 | 错列孔位避免避空带截断载流区 |
| [34](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L34) | 结构 | 表格 | 核被动件两端热不平衡 |
| [35](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L35) | 布线 | 表格 | 区分同层穿盘缝及内层下穿 |
| [36](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L36) | 布线 | 表格 | 同网邻盘按焊接要求和引脚用途选择直连或扇出 |
| [37](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L37) | 回流 | 表格 | 查分割及换层地孔实际接网 |
| [38](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L38) | 布线 | 表格 | 核开关线与敏感线在相邻层的平行暴露 |
| [39](https://github.com/Jerry-LI-2026/dcdc-pcb-skill/blob/58def91586bc6e6063315b1414db5bb2a192f8e2/SKILL.md#L39) | 布线 | 表格 | 查尖角、缩颈和不必要绕行 |

## qiao-1f/easyeda-pcb-layout

[1c8cb4e9822e](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md) · 根目录未见许可 · 未读 13 个（文档 10、代码 1、其他 2）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–15](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L8-L15) | 规则 | 列表 | **限制** 仅适用指定双层范围，几何对称不能证明阻抗 |
| [19–28](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L19-L28) | 变更 | 表格 | **限制** 检查只读，保留未指定改动 |
| [32–38](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L32-L38) | 原理 | 列表 | 按回路排图，块内直连跨块标签，分开验收电气和图面 |
| [40–46](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L40-L46) | 回读 | 段落 | **限制** 手工精修也重开复验，不能凭单一返回认定成功 |
| [50–57](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L50-L57) | 回读 | 列表 | **限制** 核真实路径、器件、双铜层及版本，不猜工程状态 |
| [61–64](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L61-L64) | 布局 | 列表 | 工艺和原理确认后先机械再功率与外围 |
| [65–69](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L65-L69) | 回流 | 列表 | 优先热环、晶振和差分，重铺后同修订作几何回归 |
| [77–81](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L77-L81) | 变更 | 列表 | 留原图哈希，保留板关联及身份，重开交叉核验 |
| [85–96](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L85-L96) | 规则 | 表格 | **限制** 初始数值不证明达标，孔距按边缘量，阻焊桥另查 |
| [100–113](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L100-L113) | 规则 | 表格 | 个案约束仅用于指定项目，保存后核实电源类成员 |
| [123](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L123) | 电源 | 段落 | **限制** 经验估算不替代实际温升验证 |
| [125–127](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L125-L127) | 电源 | 列表 | **限制** 所有路径计最窄点、回流和辐条，电阻估算不能证明热安全 |
| [137–140](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L137-L140) | 连通 | 表格 | 查飞线、未装件、违规处置及板框包含 |
| [141–145](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L141-L145) | 规则 | 表格 | 核最小宽距、过孔、分板铜距与尖角 |
| [146–149](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L146-L149) | 回流 | 表格 | 逐处核换层、参考面割裂、实铺地与热预算 |
| [150–154](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L150-L154) | 交付 | 表格 | 核丝印、孔位、原理可读性及同版输出，列未验证项 |
| [158](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L158) | 证据 | 段落 | **限制** 必须提供量值或可定位对象，禁仅用定性形容 |
| [162–165](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L162-L165) | 证据 | 列表 | **限制** 不能只用截图、笼统判断或库来源免责 |
| [173](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L173) | 验证 | 段落 | **限制** 只有电阻推算时热项仍属未核 |
| [175–182](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L175-L182) | 规则 | 列表 | **限制** 同网不豁免孔槽及工艺距离，不作全局放宽 |
| [184–190](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L184-L190) | 变更 | 列表 | 先查替代封装，例外保留出处与实测值 |
| [192](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L192) | 变更 | 段落 | **限制** 已知封装问题不得因重复出现而忽略 |
| [194–209](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L194-L209) | 交付 | 列表 | 失败先修复再复验，决策冲突列成本和版本 |
| [215–221](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L215-L221) | 回读 | 列表 | **限制** 不凭空板或文件大小推断已导入，移动后重铺 |
| [222–227](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L222-L227) | 回流 | 列表 | **限制** 检查缩颈、跨线和双CC，不能共用下拉 |
| [228–234](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L228-L234) | 验证 | 列表 | **限制** 禁止仅用零违规或局部路径证明可制造 |
| [242–246](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L242-L246) | 原理 | 表格 | 按坐标系、打印区、支路和重叠标签定位错误 |
| [247–253](https://github.com/qiao-1f/easyeda-pcb-layout/blob/1c8cb4e9822e84bb309f058ff28136c3c2d7d4ca/SKILL.md#L247-L253) | 验证 | 表格 | 复位查储能，采样查开关噪声，插向查差分汇合 |

## wujian47/easyeda-pcb-layout-skill

[fcd646fb5e66](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/SKILL.md) · 根目录未见许可 · 未读 29 个（文档 9、代码 10、其他 10）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–14](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/SKILL.md#L8-L14) | 布局 | 列表 | 先过强约束再比绕行，拥挤时重排和旋转 |
| [18–22](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/SKILL.md#L18-L22) | 回读 | 列表 | **限制** 只读按资料范围作答，区分散热、回流和共享孔 |
| [26–33](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/SKILL.md#L26-L33) | 验证 | 表格 | 同版输入比较碰撞、差分截面、分支折角及热孔偏心 |
| [37–40](https://github.com/wujian47/easyeda-pcb-layout-skill/blob/fcd646fb5e664d7e623cd62cfedd64f94ebf4599/SKILL.md#L37-L40) | 变更 | 列表 | 写前复查人工改动，按实际铜重铺并分别报告状态 |

## orangeburger-wang/new-layout-skill

[fa444a7439b9](https://github.com/orangeburger-wang/new-layout-skill/blob/fa444a7439b95c1ab1fe010702320c4b5741f17f/SKILL.md) · 根目录未见许可 · 未读 46 个（文档 14、代码 29、其他 3）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–14](https://github.com/orangeburger-wang/new-layout-skill/blob/fa444a7439b95c1ab1fe010702320c4b5741f17f/SKILL.md#L8-L14) | 布线 | 段落 | **限制** 分模块完成，禁止直接或间接调用编辑器自动布线 |
| [16–18](https://github.com/orangeburger-wang/new-layout-skill/blob/fa444a7439b95c1ab1fe010702320c4b5741f17f/SKILL.md#L16-L18) | 规则 | 段落 | 分阶段预检并记录可改范围 |
| [22–26](https://github.com/orangeburger-wang/new-layout-skill/blob/fa444a7439b95c1ab1fe010702320c4b5741f17f/SKILL.md#L22-L26) | 布局 | 段落 | 先量降压器出口，按实际盘与回路生成候选 |
| [28–32](https://github.com/orangeburger-wang/new-layout-skill/blob/fa444a7439b95c1ab1fe010702320c4b5741f17f/SKILL.md#L28-L32) | 布线 | 列表 | 困难引脚组先试，再按网验证实际宽距和孔层 |
| [34](https://github.com/orangeburger-wang/new-layout-skill/blob/fa444a7439b95c1ab1fe010702320c4b5741f17f/SKILL.md#L34) | 规则 | 段落 | **限制** 历史参数不能直接继承为新板规则 |
| [38–40](https://github.com/orangeburger-wang/new-layout-skill/blob/fa444a7439b95c1ab1fe010702320c4b5741f17f/SKILL.md#L38-L40) | 验证 | 列表 | **限制** 芯片末段单查，假设平面与局部豁免不得扩大 |

## tangspoon66/lceda-pro-pcb-design

[9f22ede0bf7b](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md) · MIT · 未读 3 个（文档 2、代码 0、其他 1）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [21–33](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L21-L33) | 回读 | 列表 | **限制** 核客户端状态，禁止在线直接编辑工程文件或猜接口 |
| [34–45](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L34-L45) | 回读 | 列表 | **限制** 不关闭用户会话，分阶段等就绪并检查业务值及输出 |
| [52–62](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L52-L62) | 选型 | 列表 | **限制** 按料号核脚号、按键方向、插座外伸和型号后缀，不擅代料 |
| [65–68](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L65-L68) | 原理 | 列表 | 按库返回坐标绘制正交连线 |
| [69–76](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L69-L76) | 原理 | 列表 | 核启动脚、复位和调试上拉造成的误动作 |
| [77–80](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L77-L80) | 电源 | 列表 | 核下载模式下USB负载及充电分流 |
| [81–92](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L81-L92) | 电源 | 列表 | **限制** 小开关不直接承载主电流，核关断隔离和检测反灌 |
| [93–98](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L93-L98) | 结构 | 列表 | 核发光器件压差和不同插头机械防错 |
| [99–107](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L99-L107) | 原理 | 列表 | 核双CC、串阻、保护反灌和持久化检查 |
| [110–121](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L110-L121) | 布局 | 列表 | 先固定孔与接口，隔离天线，紧缩开关环路和去耦 |
| [122–125](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L122-L125) | 布线 | 列表 | **限制** 避免覆盖预布线及热孔，直接核存盘数量 |
| [126–132](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L126-L132) | 丝印 | 列表 | 核底层镜像、极性和接口标志，保护USB预走线 |
| [133–136](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L133-L136) | 铺铜 | 列表 | 避开天线后详细复查违规与未连 |
| [139–149](https://github.com/tangspoon66/lceda-pro-pcb-design/blob/9f22ede0bf7b7893494434ebca322d70af2e9c39/SKILL.md#L139-L149) | 交付 | 列表 | 交叉核网表、非法数值、层文件及装配面，目检后保存 |

## maigdgs/easyeda-pcb-rules

[d280bbe8b5fc](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md) · MIT · 未读 5 个（文档 3、代码 0、其他 2）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [12–15](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md#L12-L15) | 边界 | 列表 | **限制** 检查任务不得改配置，核目标和实际接口 |
| [19–24](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md#L19-L24) | 原理 | 列表 | **限制** 该上游禁止标题和斜线，使用公共地干线并核前后脚网 |
| [28–32](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md#L28-L32) | 规则 | 段落 | 分开记录制造能力、设计目标、配置和实测 |
| [38–41](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md#L38-L41) | 规则 | 列表 | 核网络类、区域覆盖和单位，再与实体比对 |
| [45–47](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md#L45-L47) | 变更 | 列表 | **限制** 写前重查目标和原值，不覆盖无关字段 |
| [48–50](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md#L48-L50) | 回读 | 列表 | **限制** 超时先读状态，改规则不等于已改铜形 |
| [54–58](https://github.com/maigdgs/easyeda-pcb-rules/blob/d280bbe8b5fc6742630f6d72e266b538f165eb4c/SKILL.md#L54-L58) | 交付 | 段落 | 区分建议、配置、检查与硬件验证，列操作结果 |

## sjxbbdb/easyeda-pcb-design

[1f47118541d3](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md) · MIT · 未读 240 个（文档 48、代码 161、其他 31）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–11](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L8-L11) | 选型 | 列表 | **限制** 区分额定极限和工作点，先核原厂版本再补应用说明 |
| [17–25](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L17-L25) | 变更 | 表格 | 按任务选起点，换件回到最早受影响环节 |
| [35–42](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L35-L42) | 需求 | 列表 | 仅首次建档，拆分确认项、推导、假设和延期 |
| [46–48](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L46-L48) | 选型 | 列表 | 由电源树和信号方向核预算及订货后缀 |
| [52–54](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L52-L54) | 原理 | 列表 | 按推荐电路记录改值原因，逐页复查跨页网 |
| [58–62](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L58-L62) | 回读 | 表格 | **限制** 续画先保留手动改动，逐盘核同步差异 |
| [63–66](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L63-L66) | 布局 | 表格 | 结构和层数先定，按局部供电和受限回路分批实施 |
| [70–74](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L70-L74) | 交付 | 段落 | 规划可测性，留变更、偏差及回退依据 |
| [78–80](https://github.com/sjxbbdb/easyeda-pcb-design/blob/1f47118541d3808e44e05e1397f766bc5932139a/SKILL.md#L78-L80) | 回读 | 列表 | 查保存回执并重开，列证据和遗留项 |

## lylyyy-111/easyeda-pcb-review

[e795eb288d35](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md) · Apache-2.0 · 未读 134 个（文档 15、代码 91、其他 28）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [15–17](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L15-L17) | 边界 | 列表 | **限制** 只读审查不保存、重铺或代跑原生检查 |
| [21–23](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L21-L23) | 验证 | 列表 | 复用指定结果，同板同覆盖比较改版差异 |
| [27–29](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L27-L29) | 电源 | 列表 | 按负载索引追查共用铜段或单孔失效 |
| [33–35](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L33-L35) | 连通 | 列表 | 模拟排除图元，分开原始孤岛与新增断点 |
| [39–41](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L39-L41) | 差分 | 列表 | 核两侧覆盖和偏离区段，标明缺测 |
| [45–51](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L45-L51) | 连通 | 列表 | 区分两端断开和跨网传播，查逐接点链 |
| [55–56](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L55-L56) | 回流 | 列表 | 按确定层映射检查参考面与近孔 |
| [60–62](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L60-L62) | 证据 | 列表 | **限制** 必经过孔只表示模型内的指定端点依赖 |
| [66–68](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L66-L68) | 规则 | 段落 | 工艺只使用已知项目下限并统一单位 |
| [72–78](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L72-L78) | 验证 | 列表 | **限制** 按任务分开电源频响、压降、差分和连通，不擅扩范围 |
| [89–97](https://github.com/lylyyy-111/easyeda-pcb-review/blob/e795eb288d35ab342d655f678523100d1dbaa368/SKILL.md#L89-L97) | 证据 | 列表 | 区分未指派和未建模，只用可公开型号查资料 |

## stelliakkk/easyeda-pcb-skill

[9c45f6865596](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md) · MIT · 未读 102 个（文档 37、代码 24、其他 41）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [12–16](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L12-L16) | 回读 | 列表 | **限制** 目标不唯一不猜窗口，单通道写入并保留恢复点 |
| [20–25](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L20-L25) | 验证 | 表格 | 首次接口做小样，文字变化只查相关图面 |
| [26–28](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L26-L28) | 变更 | 表格 | 局部移件核邻网，层叠等变化废止旧假设，冻结再全验 |
| [30](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L30) | 验证 | 段落 | **限制** 无新证据不重复原检查，修根因后定向复测 |
| [34–40](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L34-L40) | 布局 | 表格 | 以实料与当前工艺约束机械锚点和敏感信号 |
| [41–45](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L41-L45) | 变更 | 表格 | 按专项查铜和特殊盘，泪滴先预览后授权写副本 |
| [49–52](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L49-L52) | 铺铜 | 列表 | **限制** 不碰锁定件，仅在指定阶段重铺，核回流与孤岛 |
| [54](https://github.com/stelliakkk/easyeda-pcb-skill/blob/9c45f68655966f1ecd5b77e2068b69fb14ca122c/skills/easyeda-pcb/SKILL.md#L54) | 验证 | 段落 | 修改期局部回归，发布时集中检查 |

## xiaolimao0610/pcb-layout-routing-skill

[216bbb8b58d6](https://github.com/xiaolimao0610/pcb-layout-routing-skill/blob/216bbb8b58d6ead2b1c0e0f951c994c234f495d9/SKILL.md) · 非商业协作 1.0 · 未读 159 个（文档 25、代码 103、其他 31）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–16](https://github.com/xiaolimao0610/pcb-layout-routing-skill/blob/216bbb8b58d6ead2b1c0e0f951c994c234f495d9/SKILL.md#L8-L16) | 回读 | 段落 | 输出独立保存，失败按阶段和受影响网络续算 |
| [18](https://github.com/xiaolimao0610/pcb-layout-routing-skill/blob/216bbb8b58d6ead2b1c0e0f951c994c234f495d9/SKILL.md#L18) | 布线 | 段落 | **限制** 保留完整脚网、旧铜、固定件和间距 |
| [22–23](https://github.com/xiaolimao0610/pcb-layout-routing-skill/blob/216bbb8b58d6ead2b1c0e0f951c994c234f495d9/SKILL.md#L22-L23) | 布局 | 表格 | 模块内直接接线，板型变化后重新分区 |
| [24–26](https://github.com/xiaolimao0610/pcb-layout-routing-skill/blob/216bbb8b58d6ead2b1c0e0f951c994c234f495d9/SKILL.md#L24-L26) | 布线 | 表格 | 密脚局部重布，结合回流和逐层质量决定换法 |

## spiderman991/easyeda-pcb-craft

[1d9ac9787340](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md) · MIT · 未读 71 个（文档 29、代码 22、其他 20）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [9–13](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L9-L13) | 质量 | 段落 | 先定授权版本，分开连通性和布线形态 |
| [21–25](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L21-L25) | 回读 | 列表 | 确认宿主和会话，多窗口定位目标 |
| [31–38](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L31-L38) | 变更 | 表格 | **限制** 审查不写，局部改动保留其他布线，约束贯穿批命令 |
| [42–45](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L42-L45) | 回读 | 列表 | 临时切层后恢复显示，优先核手动摆位 |
| [47–51](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L47-L51) | 布局 | 列表 | 逐端点查封装，拥挤通道并组试走，发现新编辑重设基线 |
| [59](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L59) | 回流 | 表格 | 从边沿或接口追踪耦合路径 |
| [60](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L60) | 电源 | 表格 | 从负载供回端反推工况预算 |
| [61](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L61) | 布线 | 表格 | 以整支路投影判断能否减少换层 |
| [67–71](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L67-L71) | 原理 | 表格 | 辨识装配版本，精密采样核参考返回和保护环 |
| [72](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L72) | 差分 | 表格 | 由球号和采样源划定字节组 |
| [73](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L73) | 结构 | 表格 | 分开天线、模组和馈线的净空要求 |
| [74](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L74) | 结构 | 表格 | 温湿度核壳内气流和传热，惯性器件核应力 |
| [75](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L75) | 回流 | 表格 | 检查两个插向及防护路径 |
| [76](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L76) | 布局 | 表格 | 查时钟、负载、屏蔽与排线空间冲突 |
| [77](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L77) | 电源 | 表格 | 按开关状态取换流环及采样首次共铜位置 |
| [81–86](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L81-L86) | 布局 | 表格 | 先试最困难组，保留相邻组和返回空间 |
| [87–89](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L87-L89) | 布线 | 表格 | 比较晶振端点对称性、成组转角法向间距与换出口方案 |
| [91](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L91) | 变更 | 段落 | 沿同组端点比较改版层、孔及节距 |
| [95–100](https://github.com/spiderman991/easyeda-pcb-craft/blob/1d9ac97873409c71a5340164cab31485761d0669/SKILL.md#L95-L100) | 验证 | 列表 | **限制** 图元和脚号对账不能证明实际铜接触 |

## zsy-smu/easyeda-pcb-design

[1dcea854ca9d](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md) · MIT · 未读 179 个（文档 48、代码 112、其他 19）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–15](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L8-L15) | 需求 | 列表 | 恢复上次验证状态，标记被替代需求并复查启动与选型 |
| [17–21](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L17-L21) | 电源 | 列表 | 控制板逐脚绑旁路，开关电源先定反馈和保护点 |
| [29–35](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L29-L35) | 布线 | 表格 | 先留出口及参考面，阻塞时比较多网让位 |
| [36–42](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L36-L42) | 布局 | 表格 | 按供电与反馈约束分区，保留同网分支并对比候选 |
| [43–49](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L43-L49) | 验证 | 表格 | 分开导入、实际几何和导出铜连接 |
| [50–55](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L50-L55) | 变更 | 表格 | 核换件关联、重导入错版与局部变更范围 |
| [57–59](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L57-L59) | 电源 | 段落 | 先核共同压降和去耦回路，差分先于普通网 |
| [63–70](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L63-L70) | 验证 | 表格 | 优先复用匹配输入的检查，区分插向和保护脚 |
| [71–75](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L71-L75) | 验证 | 表格 | 按独立要求核脚网、板框、孔及朝向 |
| [76–78](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L76-L78) | 布局 | 表格 | 包络仅作粗筛，同网同宽同层才做简化候选 |
| [79–85](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L79-L85) | 布线 | 表格 | 由真实双层盘试走，定位出口障碍与余量 |
| [86–88](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L86-L88) | 布局 | 表格 | 隐藏参考板线路后比较试布和去回通道 |
| [89–92](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L89-L92) | 布线 | 表格 | 换序仍堵时联合让位，回读保存源确认 |
| [93–95](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L93-L95) | 重排 | 表格 | 按改动范围比较单件移动与同封装换位 |
| [96–99](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L96-L99) | 铺铜 | 表格 | 核外层参考覆盖、带孔洞实铜和导出逐盘连接 |
| [100–104](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L100-L104) | 验证 | 表格 | 遍历两脚件正交旋转，校验旧报告和交付清单时效 |
| [106–109](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L106-L109) | 证据 | 列表 | **限制** 同网名不证明实体相连，按工具覆盖解释退出码 |
| [111–113](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L111-L113) | 验证 | 段落 | 流程大改补充真实任务回归 |
| [117–121](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L117-L121) | 回读 | 列表 | **限制** 单编辑器不并行写入，存基线后抽核数据适配 |
| [122–125](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L122-L125) | 布局 | 列表 | 让试布反馈摆位，限定局部改动范围并按影响复测 |
| [126–128](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L126-L128) | 丝印 | 列表 | 按实际字形与开窗验证，交付包须往返复核 |
| [132–140](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L132-L140) | 验证 | 列表 | **限制** 分查功能、脚网、铜、机械及导出，不忽略未覆盖弧线 |
| [144–146](https://github.com/zsy-smu/easyeda-pcb-design/blob/1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c/SKILL.md#L144-L146) | 交付 | 段落 | 按版本保存旧问题及修复证据 |

## zhangenzhi233/easyeda-pcb-workflow

[3fb668e47177](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md) · 根目录未见许可 · 未读 110 个（文档 30、代码 19、其他 61）

| 入口行号 | 分类 | 形式 | 策略意译 |
|---|---|---|---|
| [8–16](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L8-L16) | 需求 | 段落 | 核用户正在看的板，统一写入者并记录约束来源与完整料号 |
| [18–24](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L18-L24) | 结构 | 段落 | 按整机尺度考虑线束，多层先打通代表链路 |
| [26–28](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L26-L28) | 回流 | 段落 | **限制** 逐信号孔核参考面变化，抽查不替代全板 |
| [30–34](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L30-L34) | 布线 | 列表 | 定位盘号与层后查折返、窄颈和全网形态 |
| [40–42](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L40-L42) | 布局 | 表格 | 从针序和电源规格推导分区及关键机械位置 |
| [43–46](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L43-L46) | 规则 | 表格 | 按实际工艺和接口约束整理线与标记 |
| [50–56](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L50-L56) | 结构 | 段落 | 核目标文档、插拔与夹具配合、同面可焊空间 |
| [58–64](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L58-L64) | 验证 | 列表 | 原理、板图、制造包独立取证，先审变更再同步 |
| [67](https://github.com/zhangenzhi233/easyeda-pcb-workflow/blob/3fb668e4717700838b12c05e397803d2045e1fe4/skills/easyeda-pcb-workflow/SKILL.md#L67) | 变更 | 段落 | 从被移动器件沿因果链回查回路和间距 |
