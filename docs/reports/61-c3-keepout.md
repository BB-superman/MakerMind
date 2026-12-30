# C3 双层天线禁布区对照

同一未布线布局 c3-placed-KvkL77，几何取自 c3-board-q3TRZ9。运行 node scripts/route-c3-copy.mjs local-data/c3-placed-KvkL77 (Get-Command lceda-pro).Source local-data/c3-board-q3TRZ9。新增原生锁定矩形 [800,1475,1400,1700] mil，顶底层各一，禁止 TRACK、COPPER、FILL。重开 c3-route-TNKkMN 后两层 ID、规则和边界一致。原生独立过孔限制未确认，另按铜外径检查实际过孔。

|指标|报告 60|本次|
|---|---:|---:|
|网络成功|18/18|18/18|
|原生 DRC|通过|通过|
|路由耗时 ms|68382|52857|
|线段 / 过孔|316 / 17|290 / 18|
|天线区走线与过孔冲突|2|0|
|独立 D001（10 mil）|92|115|
|INTRA|20|20|
|TRACK_CLEAR（6 mil）|3|7|

27 器件、145 焊盘、137 逻辑引脚重开匹配。INTRA 集中在 U2 的 1–11 和 25–35 两列，需核实焊盘旋转及真实铜面。旧 STRAP2 与 3V3 告警消失，本轮出现 SCL 与 SDA 三项、USB_DM 与 GND 四项，最小约 0.116 mm。保留全部失败，脚本退出 1。单次路由耗时不可推断稳定提速。天线边界为布局估算，尚未铺铜，差分阻抗、回流和制造资格未通过验收。
