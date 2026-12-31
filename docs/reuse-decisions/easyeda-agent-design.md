# easyeda-agent 的设计规则与本机算法复用

2026-12-31，依据[仓库固定提交](https://github.com/zhoushoujianwork/easyeda-agent/tree/568b54373ee99efe3813911213ef2f5a879b81ef)核对 1.28.0。M5 的流程研究记录保留，本次增加可执行算法和同输入比较。

## 授权和范围

Copyright (c) 2026 zhoushoujianwork and contributors。MIT 声明及许可文本保存在[第三方目录](../../third_party/easyeda-agent/LICENSE)与[运行资源](../../resources/easyeda/skills/makermind-hardware/provenance/easyeda-agent/LICENSE.txt)。仓库另有 Apache-2.0 的 `extension/src/beautify/`，本次没有复用该目录或连接器包。

| 来源路径 | 本地处理 |
| --- | --- |
| `.agents/skills/easyeda-agent/` | 随附许可和参考资料。由 `runtime/mm/skills.mjs` 按阶段摘取已核对的内容，保留 MakerMind 的工具、输出格式、写入权限及锁定规则 |
| `extension/src/schematic-wire-topology.ts` | 使用 Node 的 `stripTypeScriptTypes` 转换为 [easyeda-topology.mjs](../../resources/easyeda/skills/makermind-hardware/scripts/easyeda-topology.mjs)。由 `schematic-topology.mjs` 适配单页导线、标记与引脚，结果写入构建报告 |
| `internal/app/cmd_sch_autoconnect.go`、`sch_layout_net_labels.go`、`sch_layout_naming_mrv.go` | 借鉴短线长度、网标包络和候选顺序，在 `runtime/mm/schematic-label.mjs` 适配普通网标、旋转及有限回溯。未使用原版连接符排版 |
| `pkg/pcbrouting`、`pkg/pcbsolve` | 显式绕行范围、阻挡反馈与顺序回溯思路进入 `path-search.mjs` 和 `route-tree.mjs`。使用原版测试几何及变体做局部比较 |
| `pkg/pcbsolve/evalcheck` | 在开发对照中统一复核两边的候选，附加绕行和圆形焊盘测量。独立测量不改判原版结论 |

## 运行和回退

比较脚本通过 Node 调用本机 Go 1.26.3，在固定模块目录中编译运行。Go 工具链仅供开发复测，未新增 npm 运行依赖。该对照不调用上游 CLI、daemon、连接器、云模型或在线工程服务。正式云端模型和嘉立创在线库仍依赖各自的网络服务。

`MAKERMIND_DESIGN_SKILL=legacy` 只切换指导文本。两个布线对照开关分别为 `autoCorridor:false` 和显式的 `maxDetourMm`。拓扑检查及已验证的网标排版独立生效。详见[分项实测与限制](../reports/easyeda-agent-comparison.md)。
