# M15.1 温湿度计独立布线接入

C3 副本从已布局 PCB 读取几何，复用随包 eprj3 文件库和现有 Shapely 布线器。按物理焊盘分配 ID，使用旋转后的矩形包络，保留空网障碍和天线禁布区。工作进程移除客户端 route 调用，无自动回退。完整走线写回后仍需原生回读和独立检查。

在 local-data/c3-placed-3MP5Ed 的空铜 PCB 副本上调用 routeIndependent，证据目录 local-data/c3-independent-m21md4。18 网中 3V3、ADDR、CC1、CC2、DN、DP、EN、GND、NRST、SCL、SDA、UNIT 未通。保留 routing-input.json、routing-result.json、router.json，未写入候选铜，副本 PCB 与输入 SHA-256 一致。尚未通过完整工程回读及制造验收。

node --test "runtime/mm/c3-*.test.mjs" 通过 61 项，包含拒绝未通铜和原生线段、过孔记录写入测试。依赖并行开发的报告 107 布线器改动。
