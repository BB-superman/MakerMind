# S1 通用硬件设计与 PCB 审查参考清单

静态核对 11 个仓库的 65 份 Skill、11 份角色说明和 2 份 Python 源码。以固定提交为版本，逐文件核对 Git blob，详见 [JSON](120-general.json)。编号来自原始取样顺序，许可文件单列。未安装或执行第三方代码，未跑板，不能据此排名。

## 嘉立创 V4 试验顺序

1. M15 先按 56 记录当前工程生效的制造规则，预筛间距和环宽，再与原生 DRC 逐项对照。规则来源缺失时标为未知。
2. 按 57 从铺铜后回读获取实际多边形和层叠，重点测试跨槽、窄缝和换层。记录疑点坐标和漏报，采样结果仅作辅助。
3. 按 13 对比电源板换流环路面积、栅极回路及 Kelvin 独立性。锁定同一板框和网络，仍需全板连通与原生检查。
4. M16 按 42 对照空载分压比和一阶 RC 截止频率，再加入负载与公差。仿真与解析结果分开存证。

仅向现有单 Agent 提供策略候选，不移植其他 EDA 接口。MIT 复用需保留许可和版权声明，CC BY 需署名、链接许可并注明修改。仅 README 声明或许可未确认的项目均未发现根许可文件，不复制资源。PolyForm 非商业项目仅作竞品观察，不移植代码、提示词或资源。相似主题不累计独立优势，也不推断派生关系。

## tsukimori-dev/kicad-pcba-engineering-skills

53d4c42365646e48b96a729562f9aaf83b39c94d · [MIT](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/LICENSE#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|1|交付|[Skill L27-L35](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-cli-automation/SKILL.md#L27-L35)|每次导出独立目录和清单|重跑清理策略待定|候选|
|2|修复|[Skill L27-L34](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-debug-repair/SKILL.md#L27-L34)|根因定位后最小改动复测|无V4修复器|候选|
|3|复用|[Skill L26-L34](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-demo-miner/SKILL.md#L26-L34)|记录电路来源版本和结构|未核样例许可|候选|
|4|高速|[Skill L26-L34](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-high-speed-and-power-review/SKILL.md#L26-L34)|USB扇出和参考面切换审查|缺实际层叠|候选|
|5|封装|[Skill L27-L35](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-library-engineer/SKILL.md#L27-L35)|引脚类型与封装过滤|缺云库映射|候选|
|6|布局|[Skill L28-L36](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-pcb-layout-engineer/SKILL.md#L28-L36)|按工艺分区并锁定位置|无坐标求解|候选|
|7|规划|[Skill L47-L60](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-pcba-engineering-suite/SKILL.md#L47-L60)|单Agent按需求选择审查项|无执行证据|候选|
|8|发布|[Skill L27-L35](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-pcba-release-engineer/SKILL.md#L27-L35)|ERC及DRC后比对网表|缺官方回读|候选|
|9|立项|[Skill L27-L35](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-requirements-architect/SKILL.md#L27-L35)|生成功能块接口表和电源树|未验证器件参数|候选|
|10|原理图|[Skill L27-L36](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-schematic-engineer/SKILL.md#L27-L36)|检查层级网络与字段|V4层级语义待核|候选|
|11|审查|[Skill L26-L34](https://github.com/tsukimori-dev/kicad-pcba-engineering-skills/blob/53d4c42365646e48b96a729562f9aaf83b39c94d/kicad-senior-review-board/SKILL.md#L26-L34)|BOM与CPL及Gerber联审|未解析导出包|候选|

## ChengminLi/AI-PCB-layout

e1b9a64ac9ac306647fa30094932fb792d17e373 · [CC-BY-4.0](https://github.com/ChengminLi/AI-PCB-layout/blob/e1b9a64ac9ac306647fa30094932fb792d17e373/LICENSE#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|13|电源|[Skill L104-L129](https://github.com/ChengminLi/AI-PCB-layout/blob/e1b9a64ac9ac306647fa30094932fb792d17e373/power-pcb-design/SKILL.md#L104-L129) [Skill L130-L186](https://github.com/ChengminLi/AI-PCB-layout/blob/e1b9a64ac9ac306647fa30094932fb792d17e373/power-pcb-design/SKILL.md#L130-L186) [Skill L187-L190](https://github.com/ChengminLi/AI-PCB-layout/blob/e1b9a64ac9ac306647fa30094932fb792d17e373/power-pcb-design/SKILL.md#L187-L190)|换流环与栅极环优先布局、Kelvin单独引出并记录跨区例外|缺实板寄生参数|优先试验|

## Seahan1/hardware-agency-agents

1883924e40e0a99287718e801dade88027b71a7c · [MIT](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/LICENSE#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|15|DFA|[角色 L38-L44](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/DFA%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L38-L44)|极性钢网贴装及混装审查|缺产线参数|候选|
|16|DFM|[角色 L38-L44](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/DFM%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L38-L44)|核对孔径铜厚线距与铜平衡|缺工艺版本|候选|
|17|布局|[角色 L38-L44](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/PCB%20Layout%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L38-L44)|结构锁定先于功能分区|缺求解器|候选|
|18|封装|[角色 L26-L32](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/PCB%E5%B0%81%E8%A3%85%E5%BA%93%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L26-L32)|原点公差与Pin1和散热焊盘核对|缺封装实测|候选|
|19|电源|[角色 L38-L44](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/PCB%E7%A1%AC%E4%BB%B6%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L38-L44)|最小化功率环路|缺实际回路提取|候选|
|20|高速|[角色 L38-L44](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/SIPI%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L38-L44)|通道及定时预算|缺仿真模型|候选|
|21|射频|[角色 L33-L39](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/%E5%B0%84%E9%A2%91%E7%A1%AC%E4%BB%B6%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L33-L39)|天线净空参考地匹配检查|缺射频验证|候选|
|22|选型|[角色 L34-L41](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/%E7%94%B5%E5%AD%90%E5%85%83%E5%99%A8%E4%BB%B6%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L34-L41)|标准阻容值回算公差|缺温漂数据|候选|
|23|DFT|[角色 L20-L27](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/%E7%A1%AC%E4%BB%B6%E5%8F%AF%E6%B5%8B%E8%AF%95%E6%80%A7%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L20-L27)|测试点可达性与寄生评估|缺探针几何|候选|
|24|DFA|[角色 L26-L32](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/%E7%A1%AC%E4%BB%B6%E5%B7%A5%E8%89%BA%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L26-L32)|混装热窗口提示|不执行制造|候选|
|25|高速|[角色 L31-L54](https://github.com/Seahan1/hardware-agency-agents/blob/1883924e40e0a99287718e801dade88027b71a7c/hardware-agency-agents-cn/PCB%20%E4%B8%8E%E6%9D%BF%E7%BA%A7%E5%AE%9E%E7%8E%B0%E6%96%B9%E5%90%91/%E9%AB%98%E9%80%9FPCB%E5%B7%A5%E7%A8%8B%E5%B8%88.md#L31-L54)|时钟跨槽作为失败用例|虚构案例无实测|候选|

## Toaster496/PCB-design

0a57782db10982912b87c9e7631dd033f53bdea4 · [README 声明 MIT](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/README.md#L71-L73)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|26|层叠|[Skill L51-L65](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-board-format/SKILL.md#L51-L65)|按需求选择层数|缺叠层厂规|仅概念|
|27|BOM|[Skill L70-L80](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-bom/SKILL.md#L70-L80)|标注生命周期和替代关系|替代件待确认|仅概念|
|28|规则|[Skill L26-L39](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-design-rules/SKILL.md#L26-L39)|按网络类别派生约束|不套默认值|仅概念|
|29|立项|[Skill L53-L69](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-flow/SKILL.md#L53-L69)|将问题清单转为模型补全项|仅追问阻塞项|仅概念|
|30|布局|[Skill L67-L90](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-layout/SKILL.md#L67-L90)|去耦按回路面积排序|缺路径提取|仅概念|
|31|审查|[Skill L73-L94](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-pitfalls/SKILL.md#L73-L94)|分阶段汇总失败样本|缺真实样本|仅概念|
|32|版本|[Skill L54-L68](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-project-continuity/SKILL.md#L54-L68)|变更日志绑定检查点|排除自动上传|仅概念|
|33|布线|[Skill L42-L73](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-routing/SKILL.md#L42-L73)|沿线核对参考地连续性|缺铺铜回读|仅概念|
|34|复测|[Skill L89-L101](https://github.com/Toaster496/PCB-design/blob/0a57782db10982912b87c9e7631dd033f53bdea4/pcb-skill-creator/SKILL.md#L89-L101)|按失效机制改进规则|排除记忆板级答案|仅概念|

## davlug3/pcb-design-skill

6bf06bed9b9b7ac08f757f4c929a06708fce0596 · [MIT](https://github.com/davlug3/pcb-design-skill/blob/6bf06bed9b9b7ac08f757f4c929a06708fce0596/LICENSE#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|36|复用|[Skill L104-L141](https://github.com/davlug3/pcb-design-skill/blob/6bf06bed9b9b7ac08f757f4c929a06708fce0596/SKILL.md#L104-L141) [Skill L142-L156](https://github.com/davlug3/pcb-design-skill/blob/6bf06bed9b9b7ac08f757f4c929a06708fce0596/SKILL.md#L142-L156)|生成前检索并复核封装和外观|缺引脚级验证|候选|

## SPREsxm/claude-pcb-designer

d808009800f78fa37bc13c009cf6070301d34c23 · [MIT](https://github.com/SPREsxm/claude-pcb-designer/blob/d808009800f78fa37bc13c009cf6070301d34c23/LICENSE#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|38|布局|[Skill L100-L115](https://github.com/SPREsxm/claude-pcb-designer/blob/d808009800f78fa37bc13c009cf6070301d34c23/SKILL.md#L100-L115)|根据密度与EMC安排层叠审查|无整板结果|候选|

## cforcomputer/build-hardware-with-ai

0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55 · [MIT](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/LICENSE#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|40|DFA|[Skill L8-L13](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/skills/hand-assembly/SKILL.md#L8-L13)|区分手工和工厂装配|不涉及实作|候选|
|41|审计|[Skill L37-L52](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/skills/hardware-project/SKILL.md#L37-L52)|每项结论关联验收证据|缺工程版本绑定|候选|
|42|仿真|[Skill L25-L36](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/skills/hardware-simulation/SKILL.md#L25-L36)|分压器与RC先用解析解校准|缺模型偏差实测|优先试验|
|43|光学|[Skill L27-L32](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/skills/optical-instruments/SKILL.md#L27-L32)|光学专项|不在当前范围|排除|
|44|选型|[Skill L57-L65](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/skills/part-sourcing/SKILL.md#L57-L65)|库存变化不得覆盖锁定器件|库存时效未知|候选|
|45|布线|[Skill L28-L45](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/skills/pcb-fab/SKILL.md#L28-L45)|按实际检查结果比较布线尝试|未验证整板|候选|
|46|结构|[Skill L42-L63](https://github.com/cforcomputer/build-hardware-with-ai/blob/0cfd58bd7c2deec7910b1a8f0fafd326f4fb4b55/skills/printed-parts/SKILL.md#L42-L63)|核对模型和外形|不打印|候选|

## fl4p/kicad-design

aaab6d0e4008450f4cfdd27e3d8293463d97fdc4 · [未确认](https://github.com/fl4p/kicad-design/blob/aaab6d0e4008450f4cfdd27e3d8293463d97fdc4/README.md#L1-L5)（README 入口，无明确授权）

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|47|版本|[Skill L105-L135](https://github.com/fl4p/kicad-design/blob/aaab6d0e4008450f4cfdd27e3d8293463d97fdc4/SKILL.md#L105-L135)|区分设计源和生成副本|未核V4写回|仅概念|

## aklofas/kicad-happy

84dd153ff6bb4f9489d8d2d1876bdc94b338bda1 · [MIT](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/LICENSE#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|49|BOM|[Skill L200-L220](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/bom/SKILL.md#L200-L220) [Skill L309-L318](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/bom/SKILL.md#L309-L318)|核对极限条件并复查发布清单|缺真实降额曲线|候选|
|50|选型|[Skill L25-L34](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/datasheets/SKILL.md#L25-L34)|按型号整理规格|缺数据页版本|候选|
|51|检索|[Skill L86-L94](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/digikey/SKILL.md#L86-L94)|关键词分组|不扩DigiKey|排除|
|52|检索|[Skill L63-L72](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/element14/SKILL.md#L63-L72)|区分料号和泛查|不扩element14|排除|
|53|EMC|[Skill L51-L80](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/emc/SKILL.md#L51-L80)|分析绑定当前设计输入|缺认证实测|候选|
|54|BOM|[Skill L45-L60](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/jlcpcb/SKILL.md#L45-L60)|核对装配表与工程位号|缺V4导出验证|候选|
|55|审查|[Skill L55-L73](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/SKILL.md#L55-L73)|记录各检查面覆盖率|无实际通过证据|候选|
|56|DFM|[源码 L68-L110](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/dfm.py#L68-L110) [源码 L380-L413](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/dfm.py#L380-L413) [源码 L550-L565](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/dfm.py#L550-L565)|追溯生效规则并预筛线距与环宽|近似间距不能替代官方DRC|优先试验|
|57|回流|[源码 L153-L219](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/routing.py#L153-L219) [源码 L357-L377](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/routing.py#L357-L377) [源码 L639-L695](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/kicad/scripts/pcb/routing.py#L639-L695)|结合图距离和层叠参考层沿线采样实际铺铜|采样可能漏掉窄缝|优先试验|
|58|选型|[Skill L29-L35](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/lcsc/SKILL.md#L29-L35)|关联立创供应商号|仍需封装核对|候选|
|59|检索|[Skill L46-L53](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/mouser/SKILL.md#L46-L53)|关键词查询|不扩Mouser|排除|
|60|DFA|[Skill L44-L52](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/pcbway/SKILL.md#L44-L52)|区分装配要求|不扩PCBWay|排除|
|61|仿真|[Skill L56-L83](https://github.com/aklofas/kicad-happy/blob/84dd153ff6bb4f9489d8d2d1876bdc94b338bda1/skills/spice/SKILL.md#L56-L83)|按子电路分解验证|无整机验证|候选|

## Dropio12/Cherry-Hardware-Agent

879167e04bb4e49dadde2045a88cb0dddab77354 · [README 声明 MIT](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/README.md#L409-L411)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|62|BOM|[Skill L55-L65](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/bom/SKILL.md#L55-L65)|梳理物料分类|与49主题重合|仅概念|
|63|选型|[Skill L12-L20](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/datasheets/SKILL.md#L12-L20)|记录数据页|与50主题重合|仅概念|
|64|检索|[Skill L86-L94](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/digikey/SKILL.md#L86-L94)|关键词检索|与51主题重合|仅概念|
|65|检索|[Skill L63-L72](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/element14/SKILL.md#L63-L72)|区分检索类型|与52主题重合|仅概念|
|66|EMC|[Skill L50-L60](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/emc/SKILL.md#L50-L60)|工程输入核查|与53主题重合|仅概念|
|67|BOM|[Skill L44-L52](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/jlcpcb/SKILL.md#L44-L52)|装配字段检查|与54主题重合|仅概念|
|68|审查|[Skill L54-L64](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/kicad/SKILL.md#L54-L64)|审查覆盖列表|与55主题重合|仅概念|
|69|交付|[Skill L53-L65](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/kidoc/SKILL.md#L53-L65)|按文档类型生成硬件报告|模板未核|仅概念|
|70|选型|[Skill L29-L35](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/lcsc/SKILL.md#L29-L35)|供应商编号|与58主题重合|仅概念|
|71|检索|[Skill L46-L53](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/mouser/SKILL.md#L46-L53)|关键词搜索|与59主题重合|仅概念|
|72|DFA|[Skill L40-L48](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/pcbway/SKILL.md#L40-L48)|装配输入|与60主题重合|仅概念|
|73|仿真|[Skill L56-L69](https://github.com/Dropio12/Cherry-Hardware-Agent/blob/879167e04bb4e49dadde2045a88cb0dddab77354/skills/spice/SKILL.md#L56-L69)|子电路检查|与61主题重合|仅概念|

## Zane456/PCB-Agent-Teams

299d0d5a8764e3a2344a8757542844811ea391bb · [PolyForm Noncommercial 1.0.0](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/LICENSE.md#L1-L5)

|编号|类别|固定行号|适用于嘉立创的思路|未覆盖或限制|决策|
|---|---|---|---|---|---|
|74|审查|[Skill L13-L35](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/check-pcb/SKILL.md#L13-L35)|PCB检查输入|无V4执行证据|仅竞品观察|
|75|原理图|[Skill L29-L45](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/check-schematic/SKILL.md#L29-L45)|仿真交叉审查|缺模型|仅竞品观察|
|76|立项|[Skill L48-L62](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/circuit-design/SKILL.md#L48-L62)|功能转方案|无真实项目|仅竞品观察|
|77|选型|[Skill L56-L78](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/component-preparing/SKILL.md#L56-L78)|核对候选适用性|缺规格复核|仅竞品观察|
|78|选型|[Skill L24-L38](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/component-selecting-CN/SKILL.md#L24-L38)|批量筛选并列出异常|缺云库实测|仅竞品观察|
|79|渠道|[Skill L26-L39](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/component-selecting-JP/SKILL.md#L26-L39)|区别地区限制|不扩渠道|仅竞品观察|
|80|布局|[Skill L92-L100](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/draw-pcb/SKILL.md#L92-L100)|单列布局与布通状态|未证明布通|仅竞品观察|
|81|原理图|[Skill L49-L58](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/draw-schematic/SKILL.md#L49-L58)|电学值与MPN分列|缺网表验证|仅竞品观察|
|82|立项|[Skill L40-L49](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/project-init/SKILL.md#L40-L49)|工程初始化|未核工程绑定|仅竞品观察|
|83|发布|[Skill L60-L71](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/release/SKILL.md#L60-L71)|显式记录渠道偏好|不执行发布|仅竞品观察|
|84|渠道|[Skill L46-L53](https://github.com/Zane456/PCB-Agent-Teams/blob/299d0d5a8764e3a2344a8757542844811ea391bb/.claude/skills/setup/SKILL.md#L46-L53)|地区不支持时提示|不替换渠道|仅竞品观察|
