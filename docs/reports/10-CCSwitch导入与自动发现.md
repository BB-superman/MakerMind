# CC Switch 导入与自动发现验证

## 目标

模型页采用类似 CC Switch 的供应商卡片模式，并支持从本机 CC Switch 一键导入。MakerMind 是通用硬件工作台，运行时代码不以固定盘符、固定安装目录或个人目录为前提。

## 实现

### 通用本机发现

`runtime/mm/discovery.mjs` 负责自动扫描并记住已经确认的位置。

- 嘉立创 EDA：环境变量覆盖、上次确认位置、Windows 卸载注册信息、PATH、运行进程、安装目录和受限磁盘扫描。
- CC Switch：环境变量覆盖、上次确认位置、用户目录快速扫描、APPDATA / LOCALAPPDATA、安装目录和受限磁盘扫描。
- 扫描结果只包含本机路径和候选列表，不读取或记录模型密钥。
- 手动选择路径可以覆盖自动结果；客户端移动后重新扫描，不写死某个厂商安装地址。

### CC Switch 导入

`runtime/mm/cc-switch.mjs` 使用 `node:sqlite` 只读打开 `cc-switch.db`，支持已观察到的 Claude、Codex、GrokBuild、Hermes、mCode 与 OpenCode 配置结构。

- 只导入 OpenAI Chat Completions 兼容配置。
- 将 `base_url` / `api` / `baseURL` 统一为 MakerMind 请求层需要的基础地址，去掉末尾的 `/chat/completions`。
- 多模型供应商拆分为 MakerMind 模型条目。
- 按规范化地址和模型去重，再次导入更新已有条目的密钥与名称，保留已有条目 ID。
- 优先排列 CC Switch 当前供应商标识对应的条目，并优先使用其默认模型。
- Anthropic、Gemini、OpenAI Responses、非 HTTPS / 非本机 HTTP、无密钥远程配置、图片模型和缺少接口地址的条目均计入跳过项并返回原因。
- 渲染进程只接收数量、来源类型、当前模型摘要和跳过原因，不接收任何 API Key。
- 生成的模型条目通过现有 `safeStorage` 加密写入 MakerMind 配置，密钥不进入项目文件、Git 或日志。

### 页面

设置导航中“模型”和“嘉立创 EDA”是两个独立页面。

模型页左侧为供应商卡片列表，右侧为当前条目的编辑、测试与切换操作；顶部提供“从 CC Switch 导入”按钮。自动发现失败时提供手动选择数据库入口。导入后会显示导入、更新和跳过数量，并可展开查看跳过原因摘要。

嘉立创 EDA 页只保留客户端、CLI、窗口、工程读取和连接状态，不混入模型表单。

## 验证结果

- `runtime/mm/test.mjs`：15 项测试通过。
  - 合成 SQLite 数据覆盖 Codex、GrokBuild、Hermes、mCode、OpenCode、Claude、Gemini 和本机无密钥地址。
  - 验证多模型拆分、URL 规范化、当前项排序、重复导入去重、不支持协议跳过和摘要不含密钥。
  - 验证自动发现按运行时注册信息和目录扫描结果工作，不依赖固定地址。
- 渲染端类型检查：6,237 个文件无错误。
- Electron Vite 生产构建、ASAR 打包、ZIP 生成和运行时测试均通过。
- 本机实机只读验证：
  - 嘉立创 EDA 通过注册信息发现实际安装位置，官方 CLI 版本为 4.1.140。
  - CC Switch 数据库通过用户目录扫描找到。
  - 运行态点击导入后显示“已从 CC Switch 导入 26 项，更新 0 项，跳过 69 项”。
  - 再次点击显示“导入 0 项，更新 26 项，跳过 69 项”，未产生重复条目。
  - 嘉立创 EDA 页面可独立显示官方 CLI、当前窗口和工程读取入口。

## 边界

- 本记录验证了导入流程和真实本机文件发现，没有在本次操作中重新发起各家模型的在线计费请求。模型可用性仍取决于对应供应商的余额、限流与服务状态。
- CC Switch 若更改数据库结构或存放整份数据库的位置，自动扫描可能找不到；模型页会提示手动选择数据库，导入器会按真实表结构给出错误，不使用假成功结果。
- 该导入器不把 OpenAI Responses 或 Anthropic 配置伪装成 Chat Completions。后续若直接支持其他协议，应单独增加适配器并逐家验证。
