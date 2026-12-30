# 119 嘉立创温湿度计紧凑布局与双面地铜试验

调用 staystrongluo-eng/lceda-layout-skill 624599a7 的 route_score.py 和 lceda-rules.yaml 0.6.0，外部运行，未复制上游代码。旧 C3 生成路径未接入该评分器。新预览与独立布线完成写回后调用，完整写回的 RT-11B 违规会中止后续流程。此检查不替代 DRC。

原副本 Preview-4-open-de4JP1，评分 c3-score-oUHymh。新布局 c3-placed-UocX4R，结果 Preview-GND-JUvi0m。板框从 2200×1700 改为 1600×1350 mil，调整 J2 并对同组阻容加入轴线与方向成本。通过 buildC3Placement 的 compact 选项启用。执行 node scripts/preview-c3-ground.mjs local-data/c3-placed-UocX4R 并传入 CLI 路径。

旧版与新版的长斜线为 19 和 0，直角 15 和 10，锐角或折返 8 和 4，疑似穿器件 4 和 1。由于地线策略及未通数变化，不能按总分推断质量提升。新版无独立地线，原生重建及重开验证双面填充，编辑器回读 136 条线、12 个过孔、2 个地铜区域。未核实地岛连通。铺铜前 CC1、CC2、DN、DP、EN、SDA、STRAP8 未通。预览不可发布。旧板和新版均为本地副本。
