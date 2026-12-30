# 功能立项、仿真与嘉立创布线复用评估

## 社区复用决策

新增专业能力先查社区仓库，再对照官方接口。记录提交、许可证、工具入口和可复现的失败案例，优先使用现成引擎。未引入依赖或复制第三方代码。

- XiangyuYue/boardwise @ 4f1dba48，MIT。参考 docs/draw-agent-templates/design-intent.template.json，将需求与执行资料分离。
- tscircuit/core @ da6ca1e9，MIT。Group_doInitialSimulationSpiceEngineRender.ts 将实验和仿真引擎分开。保留 MakerMind 的受控测试台。
- PySpice-org/PySpice @ fe08718d，GPLv3。对照 examples/filter/low-pass-rc-filter.py 的分析方法。直接复用已打包的 ngspice，未引入 Python。
- [lceda-layout-skill 固定提交](https://github.com/staystrongluo-eng/lceda-layout-skill/tree/624599a7b3f3783799d01cf60315669afdef4db7)。GitHub API 的 license 为空，提交根目录未见 LICENSE。先参考流程，明确授权前不内置脚本、规则文本或样板。

## FOC_LL Board2

核对 cases/case4_foc_board2/SHA256SUMS 中 audit.json、drc.json、gerber_gate_report.json 三个散列均一致。该版是独立副本重布线。上游记录六层、62 × 42 mm、133 个元件、1352 段线、432 个过孔，CLI 4.1.128 重建 29 区铜后严格检查通过。没有在本机重跑该工程。上游列出 93 个回流距离风险点和 27 处孔壁与焊盘相交，未提供该版样机测试。

| 上游入口 | MakerMind 下一步接入点 | 失败处理 |
|---|---|---|
| rules/lceda-rules.yaml、route_score.py | 对候选 PCB 比较碎线、锐角、穿器件、分叉与回流，展示定位和前后差异 | 几何评分仅作工程建议，保留例外理由 |
| cli_bridge.py | 在授权候选副本上核对目标 PCB UUID，再重建覆铜、严格检查和抓取详情 | 禁止默认选第一块板，禁止只读检查触发重铺，CLI 成功不能替代 DRC |
| drc_triage.py、auto_cleaner.py | 按问题归组，逐轮检查点与回读 | 锁定对象变化即停，失败回退 |
| gerber_gate.py | 核对板框、钻孔、层文件及飞针元件数量 | 版本不匹配或证据不完整时阻止制造放行 |

这些 Python 工具覆盖评分、检查和清理，未核实存在通用一键布线求解器。优先在 RC 候选副本验证未连接焊盘由 8 降为 0，再扩展多层板。不得将示例结果用于当前工程验收。

## 本轮运行时验证

GPT-Pro gpt-6.3-astra 根据功能选择官方配方。预检用物化后的器件值给出建议及负载假设。在线清单确认、生成成功后将建议按 recommendation 记录，用户原文单独保存。需求基线变化后阻止直接沿用旧参数。当前是理想元件固定测试台，未模拟整板、ADC 采样瞬态或器件容差。

- 把 5V 降到 2.5V 给 ADC 采样。两颗 10 kΩ 与测试点，直流测试台通过。
- 过滤传感器信号中的高频噪声。1 kΩ 和 100 nF，截止频率约 1591.55 Hz，交流测试台通过。实际带宽仍需结合信号确认。
- 首次混合规格检索发现 J1 UUID 不一致。按规格分组查询后两个案例均通过在线只读核验，未放宽最终标识检查。临时脚本的通过标签固定写作 divider，第二例依据 rc-lowpass 配方和 J1/R1/C1/J2 清单核实。
- 41 项定向测试通过。未新建或改写云工程，尚未对新逻辑做桌面端创建至重启的完整验收。多模块整机仅能讨论建议。

## M15 外部评分工具接入

固定上述 624599a7 版本。仅在用户机器上调用上游 tools/route_score.py 和 rules/lceda-rules.yaml，不随 MakerMind 分发。可执行 scripts/setup-layout-score.ps1 获取两份文件，或用 MAKERMIND_LAYOUT_SKILL 指定已有仓库，MAKERMIND_PYTHON 指定 Python。工具缺失时显示未评分。使用 Python 标准库，输入只写本地。

runtime/mm/layout-score.mjs 将官方几何的焊盘及设计的走线、器件、过孔从 mil 转换到 mm，生成 layout-board.json 和 layout-score.json。接入本地许愿构建摘要及转接板设计候选。当前传入顶层器件，未提供铺铜几何。仅评论已有铜线，不能证明连通性或量产资格。

带右侧按键的转接板候选 local-data/carriers/9c09d8db-fee1-4796-961c-aec4dee871c1 生成四线总线候选 8 段共 60.96 mm。上游脚本实测非标准方向、穿器件和锐角折返均为 0。未完成按键支路及铺铜，尚未写入实际 PCB。原理图仍由官方 schematic-only 构建。

## M15 转接板布线

按官方焊盘坐标生成按键消抖、3V3、GND 和 I²C 走线。上游 epru_reader 的线角使用 180 度取模，已对齐。右侧按键实例 10da465d-2022-4e08-958f-f9f800b142ce 本地构建报告为 8 器件、24 焊盘、33 段、0 飞线。首次 D001 间距错误已调整路径，保留 D006 未铺铜警告。record-emitter 输出未经过在线 EDA 回读。
