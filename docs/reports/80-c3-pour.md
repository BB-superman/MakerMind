# M15.1 双层地铜与原生重开复核

参考 easyeda-api 2.0.1 MIT、easyeda-eprj3-skill 2.2.13 MIT 的 eda.js 和仓库 gateway-reference 的重建建议。复用 V4 PrimitivePour.create、rebuildAllCopperRegions 和 PrimitivePoured.getAll，不新增依赖。先复制报告 79 的改线副本，双层实心 GND 不保留孤岛，板边内缩 20 mil，整个天线上方横带留空。该矩形方案限当前 C3 板框。

|输入 → 新副本|重开后顶层 / 底层填充块|原生 DRC|未连接|原生引脚匹配|D001 线焊盘 / 线线 / 线过孔 / 焊盘过孔|
|---|---|---|---|---|---|
|c3-bend-L4E7yo → c3-pour-h3WFej|95 / 17|通过|0|131|67 / 24 / 11 / 1|
|c3-bend-je5PEd → c3-pour-x7pcGg|100 / 17|通过|0|137|89 / 13 / 16 / 5|

两版输入 PCB 哈希未变。创建、保存及重开后，核对铜面关联边界、网络、层、矩形、实心设置及非空填充数量。布局、禁布区回读通过，天线区走线过孔冲突为 0。每版仍有 20 条 INTRA 争议。独立 10 mil D001 仍为 103 和 123。不能用 6 mil 线距复核替代 10 mil 检查。填充块数量不能说明铜面面积、孤岛实际连通或回流路径，未做电流密度或制造验证。

使用 node scripts/pour-c3-copy.mjs 输入目录 原布局目录 CLI路径 生成副本。使用 node scripts/check-c3-pours.mjs local-data/c3-pour-h3WFej local-data/c3-pour-x7pcGg 复核并生成 80-c3-pour.json。14 项回归通过。已接入新组合板路由工作进程，独立记录候选与审计，未自动采用。未跑完整 Electron 新建流程。
