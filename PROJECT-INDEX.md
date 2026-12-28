# MakerMind 工作交接入口

## 日常从哪里开始

- `docs/00-最终目标与完成定义.md` 是项目最终验收锚点。V0.2 的桌面外壳、模型聊天和只读工程查询只是接入层，最终产品必须完成需求、选型、电子改版、外壳、固件、变更审查和条件化交付闭环。
- `README.md` 是当前版本能力和限制的简要说明。
- `docs/01-开发顺序.md` 是项目阶段安排。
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
- `docs/proposals/` 保存产品方案。
- `resources/easyeda/` 保存嘉立创官方 CLI、API、Skill 与许可资料。
- `desktop/` 是 MakerMind 桌面应用源码。
- `runtime/mm/` 是 MakerMind 本地服务、EDA CLI 适配、模型代理、`discovery.mjs` 本机自动发现和 `cc-switch.mjs` 只读导入。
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
- 模型配置、真实对话接入和聊天主视图仍在联合验证与适配中。
- 模型页与嘉立创 EDA 页已分开。模型页可从本机 CC Switch 一键导入 OpenAI Chat Completions 兼容配置，返回的导入摘要不包含任何密钥。
- MakerMind 使用嘉立创 EDA 官方工作区接口展示当前登录账号可见的工程，并在应用内直接选择打开。MakerMind 没有独立账号系统，登录与云端同步由嘉立创 EDA 客户端管理。
- Pi 代码工具已在 MakerMind 运行环境中关闭，模型只允许调用服务端定义的只读 EDA 工具；不要重新启用 `bash`、终端或任意脚本执行。
- 用户可见的 Agent 表面已收敛到聊天。历史配置的终端默认值仍在内部保留，MakerMind 的新 Agent 启动不会采用它。共享工作区容器和终端会话恢复代码仍保留，不能称为终端实现已全部删除。
- 新建终端、浮动终端及代码工作区创建入口已在 MakerMind 侧隐藏或拦截。历史会话恢复行为仍待迁移策略与实机验收。
- 个人工程、模型密钥、EDA 配置和备份保存在仓库外。

## 交接前检查

先阅读 `README.md` 与最新 `docs/reports/`，再运行 `git status --short`。保留当前工作区改动，不使用重置命令覆盖已有工作。
