# ngspice 47 来源说明

- 上游：<https://ngspice.sourceforge.io/>、<https://github.com/ngspice/ngspice>
- 下载版本：ngspice-47 64-bit Windows
- 官方文件：`ng-spice-rework/47/ngspice-47_64.7z`
- 下载日期：2026-12-29
- 下载归档 SHA-256：`59225971BD68CDD1199443649AA4615A9E6D684933F205AB49006A3942518F5A`
- 许可证：modified BSD 为主，少量文件采用文档中列出的其他兼容许可证；原文见同目录 `COPYING`

二进制未提交 Git，保存在被忽略的 `local-data/Tools/ngspice-47/Spice64/`。打包时从本机该目录复制 `bin/` 与 `COPYING` 到安装副本 `resources/ngspice/`，使安装版可通过独立外部进程运行固定仿真测试台。MakerMind 不链接 ngspice 库，不向模型开放任意 `.cir` 文件、Tcl、`.control` 命令或文件路径。

取舍见 `docs/reuse-decisions/M7-电路仿真验证.md`。
