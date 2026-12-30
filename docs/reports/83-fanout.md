# S4 / S5 Hardware Skill 0.8.0 局部重布

沿用 easyeda-eprj3-skill 2.2.13 MIT 的 pcbGeometry 与 0.7.0 铜面距离计算，无新增依赖。在报告 82 的两个铺铜前副本分别固定布局、线宽、层和端点，枚举两段或三段直线和 45° 转角组合，先比较冲突对，再按位移和增量长度筛选。独立创建副本，原生重开、重新铺铜、回读并核对文件指纹。

|版本|改动组|走线与焊盘|走线与过孔|D001|线长 mm|端点受限对|
|---|---|---|---|---|---|---|
|无键|5|56 → 47|4 → 4|84 → 75|593.300 → 593.459|16|
|带键|9|79 → 70|8 → 6|97 → 86|697.884 → 698.380|14|

两版重开后原生 DRC 均通过，netcheck 未连接 0，天线区冲突 0，双层填充回读成功。铺铜后四类 D001 数量与铺铜前一致。原始 PCB 指纹不变。两版仍各有 20 条 INTRA 争议。未检查差分偏斜、回流、阻抗及制造资格。原生通过不抵消独立失败。此处只测试同一产品族。

按同网原生焊盘中心 0.1 mil 范围匹配端点，使用独立检查器焊盘包围框核算 10 mil 间距。30 对在原中心、原线宽下已受限，涉及 J2 与 U1。该结果只说明固定中心局部重布的局限，不能据此认定封装错误或放宽规则。

复现使用 scripts/repair-c3-bends.mjs 的 --fanout 和 scripts/pour-c3-copy.mjs。汇总命令为 node scripts/compare-c3-spacing.mjs --fanout local-data/c3-via-RXbFGu local-data/c3-fanout-4RcYB3 local-data/c3-pour-pPHjo6 local-data/c3-via-uCckPN local-data/c3-fanout-cyV93u local-data/c3-pour-AvZAwl。22 项回归通过。运行时将重排合入间距平移阶段以共用三次复核预算，本次单独对比在过孔调整后执行，完整集成顺序仍待验证。
