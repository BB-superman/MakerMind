# 开发与预览发布

1. 使用 Windows x64、Node.js 24 x64、pnpm 和干净的源码副本。[构建脚本](../../build.ps1)还需本地配套的 `local-data/Install/MakerMind-0.2/resources`，Git 不含该目录。
2. 从仓库根目录运行 `./build.ps1`。构建会安装依赖、校验 Electron、构建桌面端并执行运行时测试，输出位于 dist。构建失败时保留首个错误，禁止使用旧包替代。
3. 在独立环境检查启动、工程切换、模型接入、缺少 PlatformIO 的提示和外部工具检测。按[验收指南](../../ACCEPTANCE.md)验证工程副本与恢复路径。
4. 核对第三方再分发条款、隐私信息和安装/卸载结果。仅上传实际验证的安装程序或便携包，使用 `Get-FileHash -Algorithm SHA256` 核对每个附件并生成 SHA256SUMS.txt。
5. 按[发布说明](../RELEASE_TEMPLATE.md)记录系统要求与未测项。使用 GitHub 预发布分发附件，确认访客可下载后再更新双语首页。

[第三方清单](../第三方依赖与许可证清单.md) · [桌面端许可证](../../desktop/LICENSE) · [历史工程记录](../reports/)
