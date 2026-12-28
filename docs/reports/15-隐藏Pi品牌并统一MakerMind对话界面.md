# 隐藏 Pi 品牌并统一 MakerMind 对话界面

## 目标

普通用户界面只呈现 MakerMind 产品名称和硬件工程对话语境。内部继续使用 MIT 许可的 Pi 会话运行器，模型配置、工具代理、嘉立创 EDA 只读工具和安全限制均不改变。

## 界面处理

| 位置 | 处理结果 |
|---|---|
| 空对话页 | 标题改为“开始与 MakerMind 对话”，副标题改为“询问当前嘉立创工程，分析原理图、PCB 和硬件问题” |
| 默认对话标签 | 新会话生成“MakerMind 对话”；旧工作区中保存的 `Pi Chat` 在显示层映射为同一名称，不重写用户工作区文件 |
| 对话标签图标 | MakerMind 环境中内部 `pi` 身份使用 MakerMind 应用图标 |
| 模型按钮 | 只显示当前模型和推理选项，不显示 Pi 文字、图标或无障碍名称 |
| 模型选择器 | MakerMind 下不进入上游多 Agent 切换界面，只使用当前模型与推理参数组件 |
| 错误与状态提示 | 面向用户的运行器名称统一为 MakerMind，包括无可用模型、重试、上下文压缩和对话窗口异常提示 |
| 聊天行为设置 | MakerMind 下隐藏仅适用于代码 Agent 的 Claude 空闲压缩、后台压缩和 Claude Artifact 工具设置 |

内部目录、进程、协议字段、日志类型和第三方许可证中的 Pi 名称继续保留。这些名称用于维持运行兼容性和开源合规，不作为产品功能或用户操作入口。

## 运行环境识别

新增 `desktop/src/shared/makermind/makermind-runtime.ts`：

- 渲染进程通过 preload 暴露的 `window.makerMind` 识别 MakerMind。
- 主进程通过启动时设置的 `MAKERMIND_PI_HOME` 识别 MakerMind。
- 只有识别为 MakerMind 时才替换可见名称和图标；非 MakerMind 环境保持共享组件原有行为。

主进程在创建主窗口前调用 `startMakerMind()`，因此会话标签、错误提示和恢复逻辑读取环境时已经完成品牌上下文初始化。

## 验证结果

### 自动检查

- 渲染端 TypeScript 检查通过。
- 主进程 Node TypeScript 检查通过。
- 新增界面品牌测试 3 项通过。
- 相关既有宿主文案、启动入口与模型切换选项测试 20 项通过。
- `runtime/mm/test.mjs` 21 项通过。
- Node.js 24 x64 下执行 `build.ps1` 完整通过，包括生产构建、运行时测试、ASAR 打包和 ZIP 生成。

### 安装版实机核对

已用最新构建替换 `local-data/Install/MakerMind-0.2/` 并启动实际安装副本。运行中的页面核对结果：

- 标签显示“MakerMind 对话”，并显示 MakerMind 图标。
- 空对话页显示“开始与 MakerMind 对话”及硬件工程上下文说明。
- 模型按钮显示 `DeepSeek · deepseek-flash`，辅助树和可见区域均没有 `Pi`、`Pi Chat`、代码检查或终端入口。
- 侧栏、头像、嘉立创 EDA 后台状态和用户工程库正常加载。

## 构建产物

- 安装包：`dist/MakerMind-0.2-Windows-x64.zip`
- 大小：354,057,207 字节
- SHA-256：`0FD056D155E562714B55CF794AB10D608932E0D2BE764C5DBF4F460699F8389D`
- 本机安装副本：`local-data/Install/MakerMind-0.2/`
- 仅保留一份最新 ZIP 和 `Install.ps1`；临时解包目录已经清理。
