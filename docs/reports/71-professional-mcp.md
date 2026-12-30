# M19.2 专业工具连接复用决策

桌面依赖已采用 @modelcontextprotocol/sdk 1.32.2（MIT）。独立 mm-runtime 不能依赖 desktop 的 pnpm 链接或打包后的应用内部路径，因此在 runtime 锁定同一版本，复用 SDK 的 Client、Server 与 stdio transport。保留 Replicad/OpenCascade 进行本地 STEP 核查。拓竹 Studio 仅调用本机 CLI，不分发其程序或配置，不连接打印机。

## 运行时实现

采用绑定版本目录的独立进程，SDK 通过 stdio 初始化、发现并调用 cad_inspect_step 和 bambu_slice_local。聊天卡片只传版本 ID 与动作，由主进程核对会话与结构检查点后再确定目录。CAD 使用现有 OpenCascade 读取装配 STEP。拓竹的命令参数按 [官方 CLI 文档](https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage) 的 STL 示例，程序及机型、工艺、耗材配置由本机文件选择器指定。工作目录独立，要求输出 3MF 内含分盘 G-code 和挤出路径。没有设备地址、发送、打印或上传工具。

## 验证

本机独立 MCP 工具进程实际启动成功。通过组合板操作处理器调用工具，使用本地真实工程和替代会话存储。V1 读得 60.68 × 47.98 × 17.4 mm、41 个面，V2 同尺寸、42 个面。两版外形与 CAD 任务参数匹配，不能据此认定元件装配通过。只讨论模式拒绝切片。九项定向测试通过，两处界面组件 TSX 转译成功。

常见安装目录和软件注册表未找到拓竹 Studio，本轮未运行真实切片或打印。未验收安装版、第三方任意 MCP 服务调度、外部商业 CAD 会话和打印机型号配置兼容性。SDK 与传递依赖版本保存在 runtime/package-lock.json，未引入额外打印客户端。
