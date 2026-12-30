# S4 / S5 / M15.1 双层过孔调整与重开复核

沿用报告 81 的 MIT 官方工具和本地几何算法，无新依赖。对同一组温湿度计开发样本固定布局、网络与 10 mil 规则。0.7.0 在八个方向按每轴 0.5 mil 搜索，联动两层出线及邻接拐点。仅适用于矩形双层 C3 流程。工作进程共享最多三次复核，优选候选仅供铺铜实验，未自动采用。

|版本|过孔调整|走线与过孔|焊盘与过孔|D001|长度 mm|
|---|---|---|---|---|---|
|无键|BOOT、SDA|7 → 4|1 → 0|88 → 84|593.300 → 593.300|
|带键|EN 两处、BOOT、SCL|11 → 8|5 → 3|102 → 97|698.003 → 697.884|

两版真实嘉立创重开后原生 DRC 通过，未连接 0，天线区冲突 0。独立比对移动过孔的孔径、外径、线宽、层、外侧锚点及新中心连接，双层铺铜后再次核对成功。原件 PCB 哈希未变。原有走线与焊盘 135 条、走线间 31 条均未下降。每版仍有 20 条 INTRA 争议，未验证回流、阻抗和制造条件。两版属于同一项目族，不作盲测结果。

复现使用报告 81 的改线输出作为输入，运行 scripts/repair-c3-bends.mjs 加 --via，随后通过 scripts/pour-c3-copy.mjs 重建地铜。汇总命令为 node scripts/compare-c3-spacing.mjs --via local-data/c3-spacing-wKftUG local-data/c3-via-RXbFGu local-data/c3-pour-ZwtKkg local-data/c3-spacing-JQnjp7 local-data/c3-via-uCckPN local-data/c3-pour-PnxoY2。16 项自动测试通过。安装版端到端联调待完成。
