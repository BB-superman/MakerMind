# MakerMind 0.2 · Windows 硬件工作台

#嘉立创EDA AI生态热身赛

采用 [ORCA v1.4.316](https://github.com/stablyai/orca/tree/2c4d6387ff75d332e5c5189f6b1e575cd877dfef) 完整桌面源码。保留 [MIT 许可](desktop/LICENSE)。Windows x64 技术验证版，工程读取尚未验收。

## 开始使用

解压 Windows 包后启动 MakerMind-0.2/MakerMind.exe。也可在解压目录运行 Install.ps1 复制到当前用户的 Programs 目录。安装脚本遇到同名目录会退出。配置保存在 %APPDATA%/MakerMind，保留整个程序目录。

1. 原版引导选择聊天界面和 Pi。打开设置 → 通用 → MakerMind，输入供应商、含版本路径的 Base URL、模型 ID 和密钥。测试发送一条短消息，保存后新建 Pi 对话。新增配置可在原生模型选择器中切换。密钥由 Electron safeStorage 加密，Pi 使用本机临时代理令牌。其他原版 Agent 独立配置。
2. 本机验证用 Ollama，需已安装 gemma3:4b。PowerShell 运行下列命令并保留进程。配置使用 http://127.0.0.1:11439/v1 和占位密钥 ollama。不会自动安装模型。
   
   ~~~powershell
   $env:OLLAMA_HOST='127.0.0.1:11439'
   ollama serve
   ~~~
3. 设置 → 通用 → 嘉立创 EDA → 打开 EDA。确认专业版 [Run API Gateway](https://jlc-ext.com/item/oshwhub/run-api-gateway) 已启用且允许外部交互，在顶部菜单重连。仅在可信本机环境开启该扩展，使用后可停用。打开原理图或 PCB，多窗口先选目标。先用设置页的三个只读按钮核对结果。
4. Pi 文本查询按关键词匹配「当前工程」「统计当前原理图有多少个电阻、电容和芯片」「PCB 里面有哪些电源网络」。本地统计按 R/C/U 位号去重，仅当前页或板。原始工程摘录发送前需确认，取消会终止本轮。已回复的文字可能进入会话历史，切换服务商前请新建会话。请勿手动粘贴敏感内容。

## 工程与验收

- [V0.2 实测记录和限制](docs/06-V0.2.md)
- [总体方案](docs/MakerMind-项目方案书-V4.0.pdf) · [开发路线](docs/01-开发顺序.md) · [开源参考](docs/02-功能参考.md)
- desktop 为上游源码及接入改动，runtime/mm 为连接服务。legacy/v0.1 是旧版归档，旧版案例不进入新工作台。
- 构建环境为 Windows x64、Node.js 24、npm 和已安装的同版本 ORCA。根目录运行 .\build.ps1。脚本使用锁文件和校验过的 Electron 45.6.1，复用本机 ORCA 同版本 Windows 原生依赖。关闭工作台后在干净输出目录构建。仅桌面端，未签名。
- 连接测试可运行 node --test runtime/mm/test.mjs。请勿提交个人配置、安装包及测试日志。
