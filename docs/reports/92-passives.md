# M14.1 / M19.1 全在线阻容选型建议

沿用本项目 online-parts、嘉立创 V4 在线商城库及报告 91 的公开阶梯价读取，无新增依赖。扩展 0402 电容匹配。仅在选择在线询价并导出时，对未绑定的通用阻容按规格、封装查库。只读，不创建云端工程，不替换原件。优先复查报告 43 的两个 RC 器件，仍须当次商城库型号记录、标称值和封装匹配。

当前 3.3 V / 5 V 温湿度计建议筛选采用至少 10 V、容差不超过 20% 的电容，电阻至少 100 mW、容差不超过 1%（22 Ω 暂按 5%），优先常规厚膜。过滤停产标记和仅用容量加料号命名的结果。每个关键词最多读取前五项，缺项保持未知。筛选是开发建议，未证明直流偏压、降额、温度、精度或实际功耗合格，未追求全库最低价。候选与备选在 cost.json，BOM.csv 不混入候选。

首次并发询价触发 HTTP 429。改为串行、请求间隔 650 ms，复用已有五分钟成功缓存。首轮直接取列表首项时 10 kΩ 薄膜电阻占用过高，改为复查既有 RC 和厚膜优先后，两版均匹配到 C25804 和 C14663。实时库结果可能变化。

|版本|候选位号|取得报价|候选小计 USD|已绑定小计 USD|整机总计|
|---|---:|---:|---:|---:|---|
|无键|18|18|0.5148|6.273|未知|
|带键|19|19|0.5162|6.273|未知|

PowerShell 设置 $env:MM_EDA_CLI=(Get-Command lceda-pro).Source 后执行 node scripts/export-c3.mjs --prices local-data/c3-route-xNgCNO local-data/c3-revision-aebbaf7e。两包 manifest 复核通过。node --test runtime/mm/c3-passives.test.mjs runtime/mm/online-parts.test.mjs runtime/mm/c3-cost.test.mjs runtime/mm/c3-delivery.test.mjs 共 13 项通过。桌面安装版尚未更新。
