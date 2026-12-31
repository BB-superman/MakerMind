# MakerMind 工作交接入口

## M10 工程导航验证版 · 2026-12-29

最左侧导航栏新增对话、变更、任务、检查和模块。切换左侧面板保留三栏工作台，检查入口打开原检查台。更多菜单提供工程操作和设置。详见 [导航验收](docs/reports/37-navigation.md)。


## 日常从哪里开始

- `docs/00-最终目标与完成定义.md` 是项目最终验收锚点。V0.2 的桌面外壳、模型聊天和只读工程查询只是接入层，最终产品必须完成需求、选型、电子改版、外壳、固件、变更审查和条件化交付闭环。
- `README.md` 是当前版本能力和限制的简要说明。
- [项目方案书 V4.1](docs/proposals/MakerMind-项目方案书-V4.1-产品与开发流程.pdf) 规定产品交互、开发顺序和比赛验收要求。
- `docs/02-功能参考.md` 是开源功能与资料来源。
- `docs/reports/` 保存阶段验证与功能审计记录。
- `docs/reports/08-嘉立创工程入口适配.md` 记录 CLI 能力和未完成的实机验证。
- `docs/reports/09-MakerMind全应用页面与功能审计.md` 记录页面去留、发现问题和实施顺序。
- `docs/reports/10-CCSwitch导入与自动发现.md` 记录模型页拆分、CC Switch 一键导入和运行时自动发现的实现与验证结果。
- `docs/reports/11-真实工程联调与账号工程选择.md` 记录官方账号/工作区读取、MakerMind 内部工程选择、Pi 代码工具关闭和真实工程问答联调结果。
- `docs/reports/12-账号头像与设置页布局修复.md` 记录左下角账号头像、统一个人入口和设置页全高布局修复。
- `docs/reports/13-工程库侧边栏与批量导入.md` 记录多工程本地索引、工作区多选导入、本地批量导入、搜索筛选、固定和批量管理。
- `docs/reports/14-MakerMind启动自动静默启动嘉立创EDA.md` 记录启动期自动发现、headless 静默启动和已有客户端复用。
- `docs/reports/15-隐藏Pi品牌并统一MakerMind对话界面.md` 记录空对话页、会话标签、模型选择器、图标和错误文案去除 Pi 可见品牌，以及安装版实机核对结果。
- `docs/reports/16-V0.3-M1受控工程读写.md` 记录本地 `.eprj3` 副本的真实修改、保存重开回读、原件保护、回滚、Agent 确认链路和在线账号会话修正。
- `docs/reports/17-工程树与实时设计工作区.md` 记录板、原理图和 PCB 工程树，官方实时画面、器件与网络实时数据以及安装版切换验证。
- `docs/reports/18-可调整工作台精确引用与EDA交叉跳转.md` 记录三栏和检查区调整、聊天精确引用、外部发送确认、官方选择回显、器件定位与网络交叉探测。
- `docs/reports/19-工程静默打开与预览画布缩放.md` 记录工程库点击不再弹出嘉立创 EDA、显式定位仍可打开可见客户端，以及只读预览画布的拖动平移、滚轮缩放和复位验证。
- `docs/reports/20-聊天拆分与全在线EDA定位修复.md` 记录聊天拆分空窗格居中与关闭、全在线账号和在线工程复用、本地 `.eprj3` 单会话半离线例外以及真实 4.1.140 定位验证。
- `docs/reports/21-高清预览与在线定位状态修复.md` 记录原理图 2400px 与 PCB 2D 预览 2160×1782 高清输出、在线定位精确镜像窗口、后台会话绑定保护以及官方 `openDocument` 激活顺序修复。
- `docs/reports/22-打开工程与切页响应性能优化.md` 记录高清图与实时数据拆分、低优先级轮询让路、切页和定位的串行调用压缩以及真实耗时。
- `docs/reports/23-AI许愿生成与官方Skill证据链.md` 记录官方 Skill 实测取舍、新建草稿后在聊天中许愿生成原理图与 PCB、三次修正、校验门禁、草稿保护和运行时接入。
- `docs/reports/24-基于开源Skill重构原理图与网表闭环.md` 记录对本地开源调研资料中 easyeda-agent、daishuge/pcb-skill、官方增强原理图 Skill 与 recipe 工作流的取舍；许愿生成改为官方 recipe 拓扑、真实几何、标准扇出原理图和写后回读。
- `docs/reports/25-开源USB-C板复刻对照.md` 记录使用 SparkFun USB-C Breakout 作为公开参考板进行实机复刻的结果。逻辑、板框与受电拓扑接近参考，USB-C 细间距 DRC 和重试摆放仍失败，未发布候选。
- `docs/reports/26-工程切换空白与交互响应修复.md` 记录取消账号 CLI 轮询、合并工程读取、避免切工程返回旧缓存、工作区空/错/草稿状态、真实阶段进度条、折叠布局修复以及 PCB 2D 改为官方编辑器电路视图的实机结果。
- `docs/reports/27-官方MCP常驻与极致响应优化.md` 记录官方 MCP HTTP 常驻传输、快速首屏与高清后台升级、预览分缓存、跨重启热会话接管、重复会话清理以及真实调用耗时。
- `docs/reports/28-M0-M1全工程读取与体检.md` 记录官方能力矩阵基线、三套真实工程的全工程读取、原工程 SHA-256、证据化工程体检、自动测试和 Windows 构建结果。
- `docs/reports/29-M2多步受控变更与检查点恢复.md` 记录最多 8 个不同目标的 ChangeSet、逐项回读语义差异、检查点分页与按 ID 恢复、部分失败和损坏基线保护。
- `docs/reports/30-M3持久任务取消继续与审计.md` 记录 TaskManager 持久状态、真实进度、操作间取消、从已完成边界继续、失败重试、重启不自动重跑、幂等重新应用和白名单审计。
- `docs/reports/31-M4-BOM数据手册证据与交叉高亮.md` 记录证据化 BOM、DNP/排除项、缺失料号、未知价格、kicad-happy 质量规则、结构化数据手册导入和嘉立创官方多对象高亮。
- `docs/reports/32-M5检查流水线本地签核与发布包.md` 记录 RuleProfile、显式流水线状态矩阵、本地问题台账、按报告签核、发布清单、截图、审计和制造导出未运行门禁。
- `docs/reports/33-M6官方标准模块组合与跨工程回读.md` 记录 18 个官方 recipe 的 BlockManifest、参数与网络约束、官方合并重命名、两工程三模块复用和真实 EDA 回读。
- `docs/reports/34-M7-ngspice固定测试台与手算对照.md` 记录官方仿真网表 Beta 边界、ngspice 47 独立进程、分压器 DC/RC 低通 AC/瞬态测试台、手算误差和引擎缺失状态。
- `docs/reports/35-M8-跨专业版本结构与固件协同.md` 记录真实 EDA 4.1.140 板框与器件回读、Replicad/OCCT WASM STEP/STL 生成与回读、PlatformIO 固件编译、开孔/固定柱干涉修复、锁定拒绝、回滚和发行包哈希。
- `docs/reports/36-M9-最终案例与交付.md` 记录三套可复现案例、真实 EDA 读取与仿真、固件编译、生产导出拒绝门禁、演示视频和最终 Windows ZIP 哈希。
- `docs/reuse-decisions/` 保存每个长期里程碑的开源候选、固定提交、许可证、复用方式、排除原因和验证结果；开发前先读对应 `Mx-*.md`。
- `docs/proposals/` 保存现行方案的 PDF 和 Word 文件。旧版 V4.0 仅作[工程规格、来源与预算参考](docs/reference/MakerMind-项目方案书-V4.0.pdf)。
- `resources/easyeda/` 保存嘉立创官方 CLI、API、Skill 与许可资料。
- `desktop/` 是 MakerMind 桌面应用源码。
- `runtime/mm/` 是 MakerMind 本地服务、EDA CLI 适配、模型代理、`discovery.mjs` 本机自动发现和 `cc-switch.mjs` 只读导入。
- `fixtures/cases/` 是三套可复现案例的设计声明、官方 Skill 构建脚本和共享布局工具。
- `scripts/demo-m9.mjs` 可一键生成三套案例并复跑仿真；`scripts/render-m9-demo-video.mjs` 可重渲染证据演示视频。
- `third_party/` 保存第三方来源和许可说明。
- `packaging/` 保存安装与 ASAR 打包依赖。
- `resources/easyeda/` 保存嘉立创官方开发资料。
- `local-data/` 保存本机安装副本、运行数据和 EDA 备份；已被 Git 忽略，不属于源码。
- `desktop/out/` 是当前最近一次验证构建，可重新生成。
- `upstream/electron.zip` 是离线 Electron 构建缓存。
- `dist/` 只在执行正式打包时生成，不长期保留旧安装包。

历史旧原型、空目录、重复安装包、类型检查缓存和打包临时阶段目录已经删除。旧代码可从 Git 历史恢复。

## 开发命令

使用 Node.js 24 x64 和 PowerShell。在本机首次构建前，需准备 `local-data/Install/MakerMind-0.2/resources/` 下的运行时资源副本。该目录在 D 盘项目树内，不应把个人工程、模型密钥或授权信息放入其中。

```powershell
.\build.ps1
node --test runtime/mm/test.mjs
```

脚本复用 `upstream/electron.zip` 和本地运行时资源，不从 C 盘安装目录读取文件。修改后从 `desktop/` 与 `runtime/mm/` 的源码重新构建，不从构建产物反向改源码。

## 当前体积基线

- 项目目录约 6.3 GB。
- `local-data/` 约 4.7 GB，包含正在使用的安装副本、MakerMind 用户数据以及 `EDA-backup-20261227`，不要当作源码缓存删除。
- 其余源码、当前验证构建、依赖和离线缓存合计约 1.6 GB。
- 本轮清理移除了约 5 GB 的旧 `dist` 安装包、重复 Electron 解包、`stage-*` 临时目录、类型检查缓存、空目录和废弃原型文件。

## 当前基线

- 本机嘉立创 EDA 专业版记录为 4.1.140，版本可能随本机升级变化。
- MakerMind 工程查询适配器基于官方 CLI，实机验收状态以最新报告为准。
- 账号菜单只负责打开嘉立创 EDA。没有宣称 MakerMind 已实现账号登录或云端同步。
- 模型配置、真实对话接入和聊天主视图持续用真实供应商和工程验证。AI 许愿生成首版已经通过官方 Skill 与固定生成器跑通被动器件基准，在线模型实机许愿和复杂系统库器件仍待用凭据与 4.1.140 复核。
- 新建工程入口创建 MakerMind 用户目录下的本地 `.eprj3` 草稿。聊天中的 `wish_generate` 只接受这个空白草稿，不能覆盖已有工程；生成器输出以官方 `easyeda-eprj3-skill` 为准，错误最多回传修正三次。
- `resources/easyeda/skills/evaluation.json` 记录每个官方 Skill 的版本、许可、本地证据和用途。`easyeda-format-skill` 独立校验器与当前生成器输出存在 Schema 差异，只保留为参考，不作为阻断门禁。
- 模型页与嘉立创 EDA 页已分开。模型页可从本机 CC Switch 一键导入 OpenAI Chat Completions 兼容配置，返回的导入摘要不包含任何密钥。
- MakerMind 使用嘉立创 EDA 官方工作区接口展示当前登录账号可见的工程，并在应用内直接选择打开。MakerMind 没有独立账号系统，登录与云端同步由嘉立创 EDA 客户端管理。
- 点击工程库或工程选择器中的工程只创建或复用隐藏的官方 CLI 会话，不弹出或激活嘉立创 EDA。只有用户显式执行“在嘉立创 EDA 中编辑/定位”时才打开可见客户端。
- 实时预览画布支持拖动平移、滚轮和按钮缩放、键盘移动与复位，范围 50%–800%。画布只读，不承担器件移动、连线或工程写入。
- 原理图预览优先使用官方 2400px 宽 PNG；PCB 2D 读取真实 PCB 编辑标签的官方渲染区域，呈现铜层、焊盘、丝印和板框，不使用蓝色实物板预览。PCB 3D 独立使用官方 3D 预览。
- 账号状态、工程打开、图页切换和工作区进度以最新报告 `26-工程切换空白与交互响应修复.md` 为准：账号不再周期轮询 CLI，工程与图页读取合并缓存，已访问图页即时回显并由官方回读替换。
- 运行时 EDA 通信以最新报告 `27-官方MCP常驻与极致响应优化.md` 为准：主进程托管官方 `--mcp http` 常驻服务并保留一次性 CLI 回退，快速预览先显示、高清图后台替换，最近 2 个本地隐藏会话跨重启接管。
- 在线定位必须在已登录隐藏在线会话内完成对象定位，再打开携带精确工程与文档 ID 的可见镜像窗口。定位不得切换 MakerMind 内部 `selected` 会话，也不得因定位失败改写当前工程和账号状态。
- AI 对话“向右拆分”后的空窗格必须铺满窗格并居中，且可由窗格内按钮关闭。新空窗格不得贴顶或溢出到相邻窗格。
- M0 能力矩阵和 M1 工程体检已完成：当前运行时通过固定只读工具读取完整工程，并生成带证据的 `ReviewReport`。体检只在用户点击时运行；官方 DRC Beta 的失败、未运行或受限状态必须原样保留，不得写成通过。
- M1 规则结构参考 MIT 许可的 kicad-happy 提交 `84dd153ff6bb4f9489d8d2d1876bdc94b338bda1`，许可证与来源说明在 `third_party/kicad-happy/`。
- M2 已完成多操作 `ChangeSet`、`ProjectCheckpoint`、`SemanticDiff`、确认记录和检查点恢复；M3 已完成持久 `TaskManager`、协作取消、继续/重试/重新应用和 `AuditEvent`，二者参考 MIT 许可的 easyeda-copilot 提交 `86a3d434b981427174e0ef5d7b6eb68ad2961a98`，许可证在 `third_party/easyeda-copilot/`。
- M4 已完成证据化 BOM、DNP/排除项、缺失料号、结构化数据手册证据、质量分和 EDA 多对象高亮；参考 MIT 许可的 kicad-happy 与 InteractiveHtmlBom，许可证在 `third_party/kicad-happy/` 和 `third_party/InteractiveHtmlBom/`。
- M5 已完成 RuleProfile、显式检查流水线、本地问题状态、签核清单和条件化发布包；参考 MIT 许可的 easyeda-agent，许可证在 `third_party/easyeda-agent/`，KiBot AGPL 仅作报告组织参考。
- M6 已完成官方标准电路模块注册、BlockManifest、参数/网络白名单、候选组合与真实 EDA 回读；直接复用官方 easyeda-eprj3-skill 2.2.13 MIT recipes，tscircuit 仅作版本化思路参考。
- M7 已完成官方仿真能力检测、ngspice 47 独立外部进程、三个固定白名单测试台、手算对照和仿真结果卡；官方 Beta 网表接口未返回文件时保持 `unverified`。
- M8 已完成 `ProjectVersion`、结构化外壳/固件/锁定约束、Replicad 1.2.2 + OCCT WASM 1.2.1 的 STEP/STL 生成与回读、PlatformIO 显式编译、检查台“协同”标签、开孔/固定柱冲突自动修复候选、锁定对象拒绝、基线回滚和重启持久化；真实 EDA 4.1.140 验收原工程 SHA-256 不变。
- M9 已完成无主控分压器、官方 `rc-lowpass` recipe、温湿度计跨专业三套可复现案例；真实 EDA 4.1.140 回读、分压/RC 仿真、STEP/STL 回读、固件编译全部通过，三套原工程 SHA-256 均不变；生产导出资格门禁因固件未上板和官方制造导出未实机验收保持关闭；最终 Windows ZIP、演示脚本、24.76 秒证据视频、复现文档、交接说明和许可证总表已交付。
- 嘉立创账号、在线工程浏览与在线工程定位使用全在线会话。只有本地 `.eprj3` 使用单会话半离线模式，禁止把该局部模式选择描述为全局默认模式。
- Pi 代码工具已在 MakerMind 运行环境中关闭，模型只允许调用服务端定义的只读 EDA 工具；不要重新启用 `bash`、终端或任意脚本执行。
- 用户可见的 Agent 表面已收敛到聊天。历史配置的终端默认值仍在内部保留，MakerMind 的新 Agent 启动不会采用它。共享工作区容器和终端会话恢复代码仍保留，不能称为终端实现已全部删除。
- 新建终端、浮动终端及代码工作区创建入口已在 MakerMind 侧隐藏或拦截。历史会话恢复行为仍待迁移策略与实机验收。
- 个人工程、模型密钥、EDA 配置和备份保存在仓库外。

## 交接前检查

先阅读 `README.md` 与最新 `docs/reports/`，再运行 `git status --short`。保留当前工作区改动，不使用重置命令覆盖已有工作。
