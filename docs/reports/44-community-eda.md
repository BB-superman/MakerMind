# M13.1 社区实现对照与云端建板回归

按提交固定来源，仅静态阅读所列文件。未运行第三方代码，未复制实现或新增依赖。前五项根许可证为 MIT。所查文件均不足以证明全在线重启后仍能恢复完整 PCB。

## v0id-byte/lceda-pcb-automation · 8edf100a2a

[js/import_changes.js](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/js/import_changes.js) · [js/save_all.js](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/js/save_all.js) · [js/netlist_pcb.js](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/js/netlist_pcb.js) · [LICENSE](https://github.com/v0id-byte/lceda-pcb-automation/blob/8edf100a2abbc4928f33e6a9d5257c7d7bd1c307/LICENSE)

作者提醒保存返回成功仍可能未落盘，并建议重复导入后比较网表。采用网表对比思路。云端依靠独立重开验证，导入超时先核对状态，不盲目重放。

## VLab-Software/easyeda_mcp · 474b83b3a0

[projectStructureHandlers.ts](https://github.com/VLab-Software/easyeda_mcp/blob/474b83b3a0c848ae81e3a2a930fd75d71048d7d8/extension/src/handlers/projectStructureHandlers.ts) · [pcbDrcNormalizer.test.ts](https://github.com/VLab-Software/easyeda_mcp/blob/474b83b3a0c848ae81e3a2a930fd75d71048d7d8/extension/src/handlers/pcbDrcNormalizer.test.ts) · [LICENSE](https://github.com/VLab-Software/easyeda_mcp/blob/474b83b3a0c848ae81e3a2a930fd75d71048d7d8/LICENSE)

分别读取工程、板卡、当前文档和编辑器能力，按错误类别测试 DRC。已用于改进建板前的状态核对。

## biosshot/easyeda-copilot · 86a3d434b9

[pcb-assemble.ts](https://github.com/biosshot/easyeda-copilot/blob/86a3d434b981427174e0ef5d7b6eb68ad2961a98/extension/src/eda/pcb-assemble.ts) · [LICENSE](https://github.com/biosshot/easyeda-copilot/blob/86a3d434b981427174e0ef5d7b6eb68ad2961a98/LICENSE)

PCB 组装前创建检查点，无有效编号则停止。后续写入已有设计时先验证可恢复性。

## XiangyuYue/boardwise · 4f1dba48d0

[project-cbb-placement.ts](https://github.com/XiangyuYue/boardwise/blob/4f1dba48d000dd8a6c25a9df8f2a713a023b3c4b/connector/src/project-cbb-placement.ts) · [LICENSE](https://github.com/XiangyuYue/boardwise/blob/4f1dba48d000dd8a6c25a9df8f2a713a023b3c4b/LICENSE)

按宿主回读名称在工程库查找唯一符号，结果可能被截断时停止。可用于处理同名歧义。

## GarinGao/HardwareDesign-skills · 86bee3a286

[skills/schematic-draw.md](https://github.com/GarinGao/HardwareDesign-skills/blob/86bee3a28674933e4146037847c865d0a4e2d54a/skills/schematic-draw.md) · [LICENSE](https://github.com/GarinGao/HardwareDesign-skills/blob/86bee3a28674933e4146037847c865d0a4e2d54a/LICENSE)

流程文档要求放置后查询真实引脚坐标。保留原生回读，未验证其脚本。

## zhuangzard/pcbpilot · a1137f25a7

[pin-map-acceptance.md](https://github.com/zhuangzard/pcbpilot/blob/a1137f25a72ce19aec57d375f7f34b5a486dc656/.agents/skills/pcbpilot-library/references/pin-map-acceptance.md) · [LICENSE](https://github.com/zhuangzard/pcbpilot/blob/a1137f25a72ce19aec57d375f7f34b5a486dc656/.agents/skills/pcbpilot/LICENSE)

验收文档逐脚核对符号、焊盘和手册。建议为后续选型保留证据。根许可主体 MIT，另列 beautify 的 Apache-2.0 例外。

## 本轮验证

云端新建流程在打开后读取板卡，已有板卡则复用，只有列表明确为空且再次核对工程 UUID 一致才补建。三项定向测试通过，使用替代 EDA 接口执行生成的调用代码。未新建第二个云端工程，修改后的建板逻辑仍待真实新建验证。复核报告 43 的两份 RC 快照，四个器件和八个焊盘匹配，PCB 仍有八条未连接。

## 在线许愿预检

Windows、Node 24.24.0、嘉立创专业版 4.1.140。基于 c50c9143 提取与本地生成共用的配方规划和修复逻辑。运行 node scripts/check-astra-recipe.mjs 验证 gpt_pro 的 gpt-6.3-astra 与官方几何解析。另在已绑定的隐藏在线 RC 会话通过只读 invoke 联测两例，未新建或修改工程。

- RC 低通实测 10kΩ、100nF、两组双针排针，四个位号均有候选。C124375 有两种返回名称，匹配时核对封装和规格。
- 分压器两颗 10kΩ 电阻有候选。TP0.5 未核实，搜索命中的 SPHD-002T-P0.5 不能按字符串相似度直接使用。
- 预检仅使用商城候选，保留原有多库检索。候选尚未校验完整引脚映射，不能作为自动写入授权。未接入聊天确认及在线写入。新增三项预检测试与原有三项许愿定向测试均通过。

## RC 逐引脚回读

基于 53ea72b1，执行只读回读脚本获取快照 1798589171932，与 1798588271469 对照。设置 MM_EXPECTED_RC_UUID 为已授权测试工程标识后，scripts/check-rc-persistence.mjs 验证两份快照的位号、实例标识对应关系、料号、封装、阻容值和八个网络端点，并比较布局。五项定向测试通过，包括两端同时接错、重复焊盘及缺失器件的识别。核验范围限于单板和编号一一对应的器件，不能证明手册引脚正确或布线完成。官方 PCB DRC 仍失败。未写入云端。

## 聊天卡在线预检

基于 3771b1e7 增加无工程会话的独立在线预检操作，保留显式本地草稿入口。模型选配方、核对在线会话与登录、读取商城候选、记录审计。预检不创建工程，不生成可直接执行的写入授权。

通过 Conversations.action 调用真实 gpt_pro 的 gpt-6.3-astra 和在线库，RC 预检读到 J1/J2 各一个候选、R1 五个、C1 四个。重新实例化会话服务可恢复摘要。13 项测试通过，隔离前端类型检查 20,791 文件通过。尚未验证打包后点击及完整应用重启，尚无在线生成按钮。

## 逐位号选型与确认

基于 40b74930，在线预检保存配方、器件引脚、原理图位置和候选。首项仅作推荐，确认操作绑定会话任务、模型、名称与需求。变更器件撤销确认，修改需求使清单失效。

真实 Astra 与在线会话联测在独立测试记录中把 R1 改选为 C49652949，确认后重新加载会话文件，四项清单与选择一致。未创建或修改工程。14 项定向测试通过，隔离前端类型检查 20,791 文件通过。清单确认独立于云端写入，后者尚待集成。桌面实点与安装包尚待验证。

## 在线生成入口和独立重开

基于 28e97106 实现清单确认后的独立云端生成操作。主进程使用已保存的选型，先核对在线库，再记录创建意图，取得 UUID 后绑定独立会话。按真实引脚坐标创建命名短线并检查原理图网表，单次导入 PCB、按规划位置放置、保存并独立重开核验。若创建结果不明，保留记录并拒绝同会话重复创建。写入中失败保留会话供排查。取消在 CLI 调用之间生效。

真实只读测试发现批查缺失 C49652949，单独补查后四个器件的标识检查通过。18 项定向测试和隔离前端 20,791 文件类型检查通过。写入测试使用替代接口，未新建第二个测试工程。命名短线的真实连通、整套生成和重开、界面点击及打包验收仍待验证。当前仅覆盖支持的双引脚器件，无布线和制造资格。

## Windows 隔离桌面验收

源码 dedca581，独立构建 distOnline5，后台 Electron 测试使用独立用户目录。首页输入 RC 需求后进入聊天，实际点击在线预检，使用 gpt_pro / gpt-6.3-astra 与嘉立创专业版 4.1.140 的在线库。首次测试以子串查找 R1 时也匹配到电容型号，自动化选择器失败。改用位号开头匹配，首次重启后恢复候选，实点改选电阻 C49652949 并确认清单。第二次重启后验证四个选择框、R1 料号和云端新建按钮，记录中无工程 UUID、路径或创建意图。未点击新建。日志在 local-data/desktop-choice.log、desktop-resume.log、desktop-recheck.log，仅本机留存。

阶段测试包 MakerMind-M13.1-Online-dedca581-Windows-x64.zip，385319383 字节，SHA-256 为 08CA38B4EEEFF9C77CF76405BC6C193289403ED0CF0F416FAFA75BBE34AF2DD6。归档全量解码成功，22271 个条目，主程序和 app.asar 与实测目录哈希一致。未发现测试会话文件或模型配置数据库。全在线创建后的真实写入链路仍未验收。
