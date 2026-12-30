# Hardware Skill 0.3.0 双层整板回放

复用本仓库官方 easyeda-eprj3-skill 检查器及原生回读，新增本地 Node 模块，无新增依赖。相对 0.2.0 的普通网络子集回放，增加两层整板实际 LINE/VIA 统计、候选筛选和失败归因。未重新调用云模型或布线器。历史用时来自原始报告，模型成本和人工耗时未采集。

运行 node scripts/compare-c3-routes.mjs local-data/c3-placed-KvkL77 local-data/c3-board-q3TRZ9 local-data/c3-route-e83c3b1f local-data/c3-route-TNKkMN。输出见 62-c3-compare.json，measurements 顺序对应 runs。两份旧工程均未在生成时写入输入指纹，当前指纹来自回放指定的基线。原生禁布区是两次执行的实验变量，不能当成两套算法的同条件盲测。

|指标|原始路由|双层禁布区|
|---|---:|---:|
|平面总长 mm|723.00|685.08|
|DP / DN 平面长度 mm|28.09 / 27.02|36.04 / 24.62|
|DP / DN 过孔|0 / 2|2 / 0|
|3V3 最窄线宽 mil|10|10|
|独立间距错误|92|115|
|天线冲突|2|0|

18 网均有走线。两者均未入选。USB 统计含分支，且串阻两侧分网，不能推断端到端时延。电源电流、回流和覆铜后结果仍待验证。一次板型复核不计为新增项目族或未见板验证。
