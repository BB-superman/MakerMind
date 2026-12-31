# easyeda-agent 来源说明

- 上游：<https://github.com/zhoushoujianwork/easyeda-agent>
- 固定提交：`568b54373ee99efe3813911213ef2f5a879b81ef`
- 核验日期：2026-12-29
- 许可证：MIT，Copyright (c) 2026 zhoushoujianwork and contributors
- 许可证原文：同目录 `LICENSE`

M5 仅参考上游 README 中公开的工程检查流程：原理图 `layout-lint → check → bridge-check → DRC`、PCB `layout-lint → check → 官方 DRC`，以及 BOM、网表、制造文件、截图和审计日志的交付组织。MakerMind 的规则配置、检查流水线、本地签核和发布包门禁为独立实现，没有复制上游 Agent、CLI daemon、任意脚本执行或制造导出代码。

详细取舍见 `docs/reuse-decisions/M5-检查流水线审查签核与发布包.md`。

## 2026-12-31 设计指导接入

从上述提交的 `.agents/skills/easyeda-agent` 引入 1.28.0 的 Markdown、JSON 和 YAML，随包保留 MIT 许可。默认由 `runtime/mm/skills.mjs` 按阶段读取 SKILL.md 和 references/pcb-routing.md 的选定规则，沿用本地机械约束、接地策略、确认和输出格式。设置进程环境变量 `MAKERMIND_DESIGN_SKILL=legacy` 可恢复原设计指导，不会回退算法。用 `node --test runtime/mm/agent-guidance.test.mjs` 复核两种模式的任务识别。

原理图导线拓扑模块由原版 TypeScript 转换为 JavaScript。网络标签和局部通道路由采用适配实现。比较脚本在本地调用 Go 求解器，无需上游后台服务或连接器。见[复用记录](../../docs/reuse-decisions/easyeda-agent-design.md)和[分项实测](../../docs/reports/easyeda-agent-comparison.md)。
