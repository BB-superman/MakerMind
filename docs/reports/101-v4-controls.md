# M14.1 · 全料号组合板 V4 回读

延续报告 100，修改随项目分发的 MIT easyeda-eprj3-skill build.js，保留 V4 返回的镀通圆孔直径和跨层标识。未新增依赖。首次 c3-board-zoqi6l 因转换丢失孔径而终止。修复后 c3-board-vjvK76 原理图 137 脚全部一致。c3-placed-3MP5Ed 有 27 个型号及料号在原理图和 PCB 均一致，145 个焊盘位置通过，J1 四孔实读层 12、孔径 43.308 mil。

在线新建 C3 组合板启用该选型，旧工程沿用原封装。改版锁定时核对上版型号。开发复现入口 scripts/check-c3-library.mjs <cost.json> --catalog-controls。

c3-route-WibCRZ 布线器报告 18/18，但原生仍报 C3.2 和 U2.53 地线断连，独立检查 109 项错误。保留基线，禁止生产。成本、外壳及余项见报告 104 和 102。
