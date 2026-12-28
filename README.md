# MakerMind 0.2 · Windows 硬件工作台

#嘉立创EDA AI生态热身赛

MakerMind 使用项目品牌图标（desktop/resources/build/icon.ico）。

采用 [ORCA v1.4.316](https://github.com/stablyai/orca/tree/2c4d6387ff75d332e5c5189f6b1e575cd877dfef) 完整桌面源码。保留 [MIT 许可](desktop/LICENSE)。Windows x64 技术验证版，嘉立创 EDA 工程只读查询已在独立测试副本通过。详见 [实测记录](docs/reports/07-官方CLI与工程验证.md)。

## 开始使用

解压 Windows 包后启动 MakerMind-0.2/MakerMind.exe。也可在解压目录运行 Install.ps1 复制到当前用户的 Programs 目录。安装脚本遇到同名目录会退出。配置保存在 %APPDATA%/MakerMind，保留整个程序目录。

1. 原版引导选择聊天界面和 Pi。打开设置 → 通用 → MakerMind，输入供应商、含版本路径的 Base URL、模型 ID 和密钥。测试发送一条短消息，保存后新建 Pi 对话。新增配置可在原生模型选择器中切换。密钥由 Electron safeStorage 加密，Pi 使用本机临时代理令牌。其他原版 Agent 独立配置。
2. 本机验证用 Ollama，工具对话选 qwen3-vl:4b，gemma3:4b 仅聊天。PowerShell 运行下列命令并保留进程。配置使用 http://127.0.0.1:11439/v1 和占位密钥 ollama。不会自动安装模型。
   
   ~~~powershell
   $env:OLLAMA_HOST='127.0.0.1:11439'
   ollama serve
   ~~~
3. 打开专业版 4.1.70+ 的原理图或 PCB，从通用设置选择 EDA 窗口并测试连接。使用官方 CLI，无需安装扩展。
4. 在 Pi 中选择支持工具的模型，询问 U3 型号或 PCB 网络。远程发送前确认工程摘录。回环代理视作本地服务。

## 工程与验收

- [V0.2 官方 CLI 接入与实测](docs/07-官方CLI与工程验证.md) · [技术方案增补](docs/MakerMind-V0.2-技术方案增补.pdf)
- [总体方案](docs/MakerMind-项目方案书-V4.0.pdf) · [开发路线](docs/01-开发顺序.md) · [开源参考](docs/02-功能参考.md)
- desktop 为上游源码及接入改动，runtime/mm 为连接服务。legacy/v0.1 是旧版归档，旧版案例不进入新工作台。
- 构建环境为 Windows x64、Node.js 24、npm 和已安装的同版本 ORCA。根目录运行 .\build.ps1。脚本使用锁文件和校验过的 Electron 45.6.1，复用本机 ORCA 同版本 Windows 原生依赖。关闭工作台后在干净输出目录构建。仅桌面端，未签名。
- 连接测试可运行 node --test runtime/mm/test.mjs。请勿提交个人配置、安装包及测试日志。


