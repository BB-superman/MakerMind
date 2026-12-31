# MakerMind 与 easyeda-agent 分项实测

2026-12-31 · [固定提交 568b5437](https://github.com/zhoushoujianwork/easyeda-agent/tree/568b54373ee99efe3813911213ef2f5a879b81ef) · Skill 1.28.0 · [授权和复用清单](../reuse-decisions/easyeda-agent-design.md)

**保留 MakerMind 的工程执行流程，采用 easyeda-agent 的导线接触算法、网标避让方法和局部通道反馈。** 这三项有独立证据。两套求解器都未在本次双层温湿度计联合测试中完成所有连接，暂不整体替换。

## 来源与运行方式

“上游”指提供原始代码的社区项目。它的 Skill、命令行和编辑器连接器彼此配套。原版 `internal/app/cmd_daemon_owned.go` 可通过本机 127.0.0.1 通信。本次比较只用本机文件、Node 和 Go。没有启动该服务，没有向作者发送工程，也不要求用户部署服务器。原版 `pkg/pcbsolve/solve.go` 只接收电路板数据。下载源码及工具链、使用云模型或查询在线库需要各自的网络连接。

原先研究记录只覆盖了部分工作流。本轮将其作为重点对照，保留历史分级。原版在符号及文字联合排版、逐脚出口检查、有限回溯和失败反馈上有明确源码和测试。其公开展示包含四层 ESP32-C3 案例，层数、布局、规则和操作条件均不同，不能替代本次双层实测。

## 一、两份已保存的 C3 原理图

直接运行原版 TypeScript。每份只读取页面 WIRE 下的 LINE，与已有原生回读及设计逐脚核对。[输入摘要、冲突注入和逐项结果](easyeda-agent-replay.json)

| 指标 | 旧图 | 已有修订图 |
| --- | ---: | ---: |
| 物理导线组 / 线段 | 112 / 112 | 74 / 184 |
| 地符号 / GND 文字标签 | 48 / 48 | 19 / 0 |
| 普通信号连接符 / 标签 | 43 / 43 | 0 / 40 |
| 命名重复的导线组 | 112 | 0 |
| 引脚 / 已连接 / NC | 137 / 112 / 25 | 137 / 112 / 25 |
| 网络 / 不一致 | 18 / 0 | 18 / 0 |

修订图在 (140, 720) 有 VBUS 与 GND 的无节点交叉。正常回放两网分离，内存加入真实锚点后检出冲突。新集成的检查器另行回放修订图，137 脚、74 组，未报告冲突。上表反映已有工程版本之间的变化，不能把这些改动归功于新算法。

## 二、固定摆放的普通网标对照

同一修订图的器件位置和引脚下，比较原 MakerMind 与融合后的本机生成器。37 条单端普通标签引线的总长从 1445 降到 1410 个原理图坐标单位，折点从 16 降到 0，不齐列从 3 降到 0。保留原来的电源、地线、三个按键回路和所有引脚网络。采用文字和短线包络、保留 NC 出口、候选少的标签先排、有限回溯。没有运行上游完整 Go 原理图排版，也没有将这份新生成图写入嘉立创重开。

## 三、固定几何的局部布线

[13 项完整数据](easyeda-agent-routing.json)包括三个原始几何案例、六种交叉端点间距、四个障碍位置变体。保留预期失败的负例。线宽 4 mil、净距 5 mil 仅用于这些局部样例。双方按各题相同的层别、步长、过孔和状态上限运行。统一以原版 evalcheck 及绕行范围复核，不读取参考布线答案。

| 方法 | 有通过共同复核的路径 | 选择 |
| --- | ---: | --- |
| MakerMind 关闭自动短通道 | 5/13 | 保留对照开关 |
| easyeda-agent 原版 Go | 7/13 | 保留独立对照 |
| MakerMind 显式限制绕行 | 7/13 | 有明确限制时执行 |
| MakerMind 自动探测短通道 | 7/13 | 普通双端信号启用，失败可退回常规路径搜索 |

- 新通过的 fixed-route-order 和 half-span-25 分别为 294.853、323.137 mil，各两个折点、零过孔，与原版一致。五个双层绕障题都是 240 mil、两个过孔。
- half-span-10、20、30 在共同复核中被拒。附加圆形焊盘计算的最小间距为 5 mil，原版按外接圆保守检查，保留失败。half-span-35、40 和负例都没有合格解，不能外推为所有搜索方法均无解。
- 同一 MakerMind 内部累计展开数从 22357 降到 17157。两种求解器的状态定义不同，未据此判断跨引擎速度。自动模式只试探四个网格步长，显式硬限制始终生效。

## 四、真实温湿度计几何的另一组离线探测

另行复跑工作区的 `scripts/c3-agent-benchmark.mjs`，与已有结果按逐项数据比较，排除耗时后相同。输入 SHA-256 为 `4f3dce872b696ebd25fb478c7acdc8e87872fc2d8b2d69247025a8e8f119cddf`。使用双层、10 mil 净距、10 mil 普通线宽、20 mil 电源线宽。与上一节的 13 个局部题分开统计。

| 固定位置探测 | MakerMind 路径搜索 | 原版 Go | Go 优先、失败回退 |
| --- | ---: | ---: | ---: |
| 8 个双端网中通过本地接触和间距检查 | 6 | 4 | 6 |
| 47 对非地端点联合完成 | 否 | 否 | 否 |
| CC1、CC2、DN、DP 单网修复成功 | 0/4 | 0/4 | 0/4 |
| 同时通过原版 evalcheck 的项目 | 0/13 | 0/13 | 0/13 |

双方均得到 STRAP2、STRAP8、USB_DM、USB_DP 的本地候选，MakerMind 另得到 NRST 和 ADDR。原版检查器要求端点与焊盘中心重合，拒绝了 MakerMind 的边缘接入，原版自己的四个候选也未通过其间距检查。保留分歧，等待原生回读。此处对照的是固定端点的求解，未执行完整布局优化。更换指导文本后没有调用模型，不能证明提示词优劣。

## 五、策略冲突和复现

按[冲突与执行表](../../resources/easyeda/skills/makermind-hardware/references/easyeda-agent.md)保留自由板先模块后板框、去耦先于整齐、只用网标和共地符号、电源避开芯片、先电源后差分与普通信号、最后铺地。禁用官方自动布线。封装自身工艺问题单列。工程权限仍由宿主控制。

在 MakerMind 目录，需有上述固定提交、本地原始样本及 Go 1.26.3。私有样本及工具链不入库。

```powershell
$repo = 'local-data/easyeda-agent-568b5437'
$env:MM_C3_SOURCE = 'local-data/c3-board-INk2xc'
$env:MM_C3_LABEL_BASE = 'local-data/Sch-C3-2XibOZ'
$env:GOPROXY = 'off'
$env:GOTOOLCHAIN = 'local'
node scripts/compare-easyeda-agent.mjs $repo $env:MM_C3_SOURCE $env:MM_C3_LABEL_BASE
node scripts/compare-easyeda-routing.mjs $repo local-data/ea-toolchain/go/bin/go.exe
node --test runtime/mm/schematic-label.test.mjs runtime/mm/schematic-topology.test.mjs runtime/mm/easyeda-comparison.test.mjs runtime/mm/agent-guidance.test.mjs
# 第四节另需工作区本机探测程序和原始快照
node scripts/c3-agent-benchmark.mjs local-data/Live-Signals-CAPmqH/current.json
```

相关模块回归 136 项通过，无跳过。此轮未打包安装版，未调用云模型、重开新版工程、重建铜面或完成原生 DRC。整板胜负与生产资格均未确认。
