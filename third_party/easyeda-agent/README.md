# easyeda-agent 来源说明

- 上游：<https://github.com/zhoushoujianwork/easyeda-agent>
- 固定提交：`568b54373ee99efe3813911213ef2f5a879b81ef`
- 核验日期：2026-12-29
- 许可证：MIT，Copyright (c) 2026 zhoushoujianwork and contributors
- 许可证原文：同目录 `LICENSE`

M5 仅参考上游 README 中公开的工程检查流程：原理图 `layout-lint → check → bridge-check → DRC`、PCB `layout-lint → check → 官方 DRC`，以及 BOM、网表、制造文件、截图和审计日志的交付组织。MakerMind 的规则配置、检查流水线、本地签核和发布包门禁为独立实现，没有复制上游 Agent、CLI daemon、任意脚本执行或制造导出代码。

详细取舍见 `docs/reuse-decisions/M5-检查流水线审查签核与发布包.md`。
