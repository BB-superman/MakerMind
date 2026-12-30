# S1–S4 首轮开发集与工具取舍

[逐板原始指标](48-routing-development.csv) 包含 16 个开发样本的输入 SHA-256、来源和目标网络。64 行是四种配置的运行结果。原始 EAGLE 文件不随仓库分发。其余 8 个上游盲测案例保留，尚未验证整个项目族隔离。

| 项目及固定版本 | 许可 | 本轮用途与限制 |
|---|---|---|
| easyeda/easyeda-eprj3-skill 2.2.13 | MIT | 本地 DRC 识别断线、短接、2 mil 线宽与重叠四种注入。padcheck 增补同网焊盘与本体检查。外部 LDO 出现板框解析差异，须原生复核 |
| zsy-smu/easyeda-pcb-design 1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c | MIT | 外部运行 benchmark_board_corpus.py 和布局碰撞检查。只对指定网络求解，未生成完整嘉立创板 |
| v0id-byte/lceda-pcb-automation 8edf100a2abbc4928f33e6a9d5257c7d7bd1c307 | MIT | 已集成几何分组算法，补充断网定位，详见复用记录 |
| nengjiazhi-stack/jlc-pcb-layout-skill b633962856c870414288d87383fccd080e18ee28 | MIT | 快照检查发现短接和重叠。以焊盘范围近似本体，存在 UNKNOWN，暂作辅助 |
| LuweiLiao/jlceda-skill 7c3bf1b428ad28224d98bc971328ec8eb66d39a4 | MIT | 静态分析复核记录完整性，不能判断实际电气质量 |
| staystrongluo-eng/lceda-layout-skill 624599a7 | 再分发许可待核 | 本机评分，断线可能降低成本，禁止单独判定通过 |

复现时在上游固定提交运行 python scripts/benchmark_board_corpus.py KEY INPUT.brd --out NEW.json。四组分别使用 --baseline、默认、--two-layer-strategy pin-first、--two-layer-strategy pin-pair。固定位置，隐藏原走线、铺铜和过孔。基础策略 14/16，自适应及两种引脚策略各 15/16 生成局部候选。ESP32-C3 的 RX、TX 仍受焊盘接触影响。另行启用边缘接触与扩大预算的结果不计入同条件比较。

这是上游算法开发基线。MakerMind 专属 Skill 尚未完成运行时策略对照、计时、独立盲测及整板验证。后续按项目族扩充至至少 100 个真实独立工程。
