# M15.2 / M18.1 USB 分段几何审计

[两版逐段数据和 PCB SHA-256](86-usb.jsonl) 从报告 83 两份铺铜副本的 PCB1.epcb2 读取，未写入工程。脚本入口为 runtime/mm/c3-tools.mjs 的 climateUsb(measureRoutes(text))。在新生成的 route-review、候选比较和版本审计中保留结果。旧审计缺少测量时标为未验证。

|版本|DP − DN mm|USB_DP − USB_DM mm|总差 mm|正负过孔|
|---|---:|---:|---:|---:|
|无键|6.959|1.062|8.021|2 / 0|
|温标键|−2.917|−2.183|−5.100|4 / 0|

两版均有过孔不对称，提示复核。按 R11/R12 分段统计两铜层 LINE 中心线总和，包含 USB-C 分支。没有确认端到端延迟、阻抗、耦合间距或参考面完整性。未设置未经设计确认的阈值，未重布或放行制造。复用现有板文件解析，无新增依赖。

回归运行 node --test runtime/mm/whole-board.test.mjs runtime/mm/c3-audit.test.mjs，包含跨段差值抵消、缺少一侧和证据变更。
