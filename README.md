# MakerMind 0.1　通用硬件工作台

#嘉立创EDA AI生态热身赛

MakerMind 面向不同芯片平台的硬件项目。0.1 版可离线体验 RC 滤波器计算、板壳净高检查和引脚一致性检查，支持导入 BOM 排查物料问题。AI Agent 和 EDA 接入仍在规划中。

![工作台实测截图](docs/workspace.png)

## 快速体验

1. 下载并解压仓库，用浏览器打开本地 `src/index.html`。
2. 从左侧选择案例，修改参数，在右栏查看差异。关闭前导出 JSON，下次可重新导入。
3. 如需 Windows 桌面版，在仓库根目录用 PowerShell 执行 `.\build.ps1`，构建完成后双击 `dist/MakerMind.exe`。仓库不包含预编译程序。

## 项目文档

- [项目方案书 V4.0](docs/MakerMind-项目方案书-V4.0.pdf)

- [开发顺序](docs/01-开发顺序.md)
- [功能与参考仓库](docs/02-功能参考.md)
- [验证步骤](docs/03-验证步骤.md)
- [复用边界](docs/04-来源与许可.md)

当前不连接 EDA 或模型，不执行脚本、布线、烧录或推送。所有数据仅用于验证工作区。
## 导入与构建

左侧“导入 CSV / JSON”可导入 UTF-8（含 BOM 或不含 BOM）表格。第一行至少有位号、数量两列，支持 Reference / Designator 和 Qty / Quantity。每行一个物料，多位号用双引号包围并用逗号隔开。支持最多 10000 行、4 MB 以内。导出文件包含物料数据。
- [故障样例](examples/BOM-demo.csv) 应显示重复位号与数量不符。
- [正常样例](examples/BOM-ok.csv) 应显示 0 条提示。
- [原型实测记录](docs/05-初版验证.md)

Windows x64 需要 .NET Framework 与 Edge WebView2 Runtime。源码目录运行 PowerShell 脚本 build.ps1，自动获取固定版本 WebView2 SDK 并构建 dist。桌面版请保留整个 dist 目录。前端复测使用 node verify.cjs，需安装 Playwright 和 Chrome。浏览器可直接打开 src/index.html。
