# 118 未布完信号时预览双面 GND

嘉立创 V4 在独立副本 local-data/c3-preview118-pQLZSS/C3Climate.eprj3 上实测。输入为 c3-placed-3MP5Ed 的仅布局工程，复制时排除 .tmp，操作前后原 PCB SHA-256 一致。未打开其他预览副本。

调用 previewGround(project,bin,board,zone) 时由调用者提供尚无铺铜的独立 .eprj3 目录。板尺寸 2200 × 1700 mil，天线范围 [800,1475,1400,1700]。两层矩形均从 (20,20) 到 (2180,1455)，上边界离天线区 20 mil。预览通过收缩边界避开整条天线带，未额外创建禁止区。

原生创建两层实心 GND、重建、保存、关闭，再次打开。顶层和底层分别读到 108 和 21 条填充数据，重开后数量及父对象 ID 一致。落盘路径、网络、层、去孤岛设置均通过 verifyPour。结果见 118-ground-preview.json。现有 c3-pour.test.mjs 三项通过。

这次验证仅覆盖预览保存与回读。未检查信号连通性、全板 DRC 或制造资格。正式 pourCopy 入口条件未变，预览结果固定 productionEligible=false。
