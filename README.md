# MakerMind 0.2 · Windows 硬件工作台

MakerMind 正在从通用代码工作台适配为嘉立创 EDA 工程与 AI 对话工具。当前版本仍处于开发验证阶段。

## 当前能力

- 欢迎页提供打开嘉立创 EDA 工程和新建工程入口。
- MakerMind 本地服务通过嘉立创官方 CLI 检测客户端、发现会话并读取受限工程信息。
- 设置页将“模型”和“嘉立创 EDA”拆分为独立页面。模型页采用供应商卡片与当前模型切换模式，嘉立创 EDA 页单独负责客户端、窗口与工程读取。
- “打开嘉立创工程”改为 MakerMind 内部工程选择器，通过嘉立创 EDA 官方工作区接口列出当前账号可见的团队、文件夹和工程，点击后直接打开并建立聊天工作区；本地文件选择只作为兜底。
- 左下角账号头像集中承载登录和个人功能。未登录显示默认用户头像与灰色状态点，已登录显示嘉立创账号首字母与绿色状态点；点击后展开登录、里程碑、设置、快捷键和重启入口。
- 头像菜单中的“登录”会在必要时通过官方 CLI `open --headless` 静默启动嘉立创 EDA 后台服务，再由桌面客户端自己的 `window.electronAPI.openWindowSelf('/login?from=editor&agreementSwitch=true')` 打开嘉立创桌面登录窗口。登录结果留在嘉立创 EDA 桌面客户端，不会用外部浏览器进入网页版编辑器。
- MakerMind 不维护第二套嘉立创账号。客户端已登录时，选择器会显示官方接口返回的账号昵称、工作区和工程列表，直接沿用该登录会话与个人工程。
- 模型页支持一键读取本机 CC Switch 数据库，导入 OpenAI Chat Completions 兼容的供应商与模型；无法直接使用的原生协议和图片模型会列明跳过原因。
- 嘉立创 EDA 与 CC Switch 的位置均在本机自动发现，支持注册信息、环境变量、PATH、运行进程、安装目录与受限磁盘扫描，不以某个固定盘符或安装目录为前提。
- Agent 交互以聊天为唯一可选表面，只显示具备 Chat 能力的 Agent。
- 个人工程、模型凭据、授权信息和本机配置不纳入项目仓库。

## 已知限制

- 真实工程打开、创建和重连尚未在本轮用独立测试工程完成复验。以 [工程入口适配记录](docs/reports/08-嘉立创工程入口适配.md) 为准。
- 模型配置与实际聊天会话的完整连通性尚未通过最终联合验收。
- CC Switch 导入只接收 OpenAI Chat Completions 兼容配置。Anthropic、Gemini、OpenAI Responses 和图片模型不会被伪装成可用聊天模型；导入摘要不会向渲染进程返回密钥，实际密钥由主进程写入系统加密配置。
- Pi 仅作为聊天外壳运行，启动参数强制关闭内置代码工具、MCP 与扩展工具。模型只能使用 MakerMind 服务端定义的只读 EDA 工具，无法调用 `bash`、终端、文件写入或任意脚本。
- 聊天页的终端切换、继续到终端及终端模式设置入口已隐藏，新 Agent 启动仅显示支持聊天的选项。旧配置中的终端默认值仍保存在内部，但 MakerMind 的用户入口不使用它。底层共享工作区容器和终端会话恢复代码仍在，尚未完成架构级拆分。
- 新建终端菜单、浮动终端入口、终端专用快捷操作和普通代码工作区新建弹窗入口已阻断。旧保存终端标签可能继续恢复显示，尚未迁移。
- 嘉立创账号登录由嘉立创 EDA 客户端管理。MakerMind 的“打开嘉立创 EDA”入口只启动客户端，不代表已登录或已同步。
- 官方工程创建接口存在 Beta 标识。未经实机核验的创建结果不能作为稳定能力承诺。

## 本地构建

项目源码位于 `desktop/` 和 `runtime/mm/`。当前验证构建位于可重新生成的 `desktop/out/`；正式安装包由 `build.ps1` 创建到 `dist/`。`upstream/electron.zip` 仅作为离线 Electron 构建缓存保留。

```powershell
.\build.ps1
node --test runtime/mm/test.mjs
```

构建会复用已准备的 Electron 文件、桌面依赖以及 `local-data/Install/` 下的运行时资源。修改桌面页面后，应运行对应的类型检查与组件验证，再打包并启动 MakerMind 复核。不要从构建产物反向修改正式源码。

## 目录边界

- `desktop/`：MakerMind 桌面端完整源码，当前上游基线仍为 ORCA 1.4.316。
- `runtime/mm/`：MakerMind 本地模型代理、嘉立创 EDA CLI 适配、官方工作区工程列表、CC Switch 只读导入、自动发现和安全存储。
- `resources/easyeda/`：嘉立创官方 CLI、API、Skill 与许可资料。
- `third_party/`：必须保留的第三方版权与许可证材料。
- `packaging/`：打包依赖与安装脚本。
- `local-data/`：本机安装副本、运行数据和嘉立创 EDA 备份。该目录已被 Git 忽略，不属于源码，也不应上传 GitHub。
- `upstream/`：只保留 `electron.zip` 构建缓存；临时解包和打包阶段目录在每次打包后应清理。
- `desktop/out/`、`desktop/.cache/`、`dist/`：生成物。其中 `desktop/out/` 当前保留为最近一次验证构建，其余旧产物已删除。

## 项目资料

- [开发顺序](docs/01-开发顺序.md)
- [开源功能参考](docs/02-功能参考.md)
- [嘉立创工程入口适配记录](docs/reports/08-嘉立创工程入口适配.md)
- [全应用页面与功能审计](docs/reports/09-MakerMind全应用页面与功能审计.md)
- [CC Switch 导入与自动发现验证](docs/reports/10-CCSwitch导入与自动发现.md)
- [真实工程联调与账号工程选择](docs/reports/11-真实工程联调与账号工程选择.md)
- [账号头像与设置页布局修复](docs/reports/12-账号头像与设置页布局修复.md)
- [嘉立创 EDA 界面与工程模型适配方案](docs/proposals/MakerMind-V0.3-嘉立创EDA界面与工程模型适配方案.md)
- 第三方版权与许可证资料位于 `third_party/` 和相关资源目录。
