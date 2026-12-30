# M19.1 按版本导出物料报价

沿用 BOM、fetch 和扩展广场读取公开 JSON 的方式，不执行站点脚本，不增加依赖。普通导出不联网。点击在线询价并导出时，只按 C 料号访问 JLCPCB 公开器件详情。以 Product 的 SKU、MPN 和 USD 声明匹配同料号有效阶梯，不采用聚合页最低价。合并单板同料号数量，按料号、型号与数量复用五分钟内的成功查询，失败不缓存。公开页面结构变化可能导致报价缺失。

在两份报告 69 基线上运行 node scripts/export-c3.mjs --prices local-data/c3-route-xNgCNO local-data/c3-revision-aebbaf7e。初次 V1 有一项 HTTP 429，保留原因。加入缓存后两版本均有 4 行报价，单板已知小计 USD 6.273，V1 另有 22 行、V2 另有 24 行未知。整机总价未知。来源 URL、时间、阶梯、币种和页面指纹见包内 cost.json。未进行下单或采购，未包含运费、结构、加工或辅料费用。

两包经 Python zipfile 独立读取，核对 manifest 内每个文件的 SHA-256、BOM 四行报价和离线页小计。报价、交付、版本测试 7 项通过。Edge 360 和 1000 宽工作台布局通过，未进行安装版点击验收。

|开发版本|ZIP SHA-256|
|---|---|
|V1|f3af41fd1eea4b1b3184324ccc9b08886b7cb7e103163275c4c4297174536a7e|
|V2|82cdb722d2be99e60cbf2b50710744b7a8b9fce186ab22c423263fce662f0efc|
