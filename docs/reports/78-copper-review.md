# S4 / M15.1 Hardware Skill 0.4.0 双层间距复核

同一 PCB 字节输入，保留原 easyeda-eprj3-skill 2.2.13（MIT）padcheck.js 和 drc.js 报告。未修改上游源码、工程、线宽、规则或走线。复用当前 native-placement.json 的位号与封装 UUID，新增独立几何算法，无新增依赖。复现命令为 node scripts/check-copper-review.mjs local-data/c3-route-xNgCNO local-data/c3-route-i2esT3。

|版本|直线覆盖|原 TRACK_CLEAR|按两条线段 ID 前缀和间距匹配|最小间距 mil|原 D001|
|---|---|---|---|---|---|
|无温标键|267/267|7|7|4.570 USB_DM / GND|103|
|带温标键|321/321|3|3|4.195 SDA / GND|123|

V1 另有 DP / VBUS 5.230 mil。每一对按 6 mil 原门槛独立测量，比较误差小于 0.000001 mm。相邻线段可能共用一个违规拐点，不等于十处独立位置。原生 DRC 通过的原因仍需核对原生规则范围。

两版各 20 个 INTRA 都在 U2 左右两侧。上游 padcheck.js 的 pad.angle 包含 padAngle，但调用 padPolygon 时仅传 c.angle。原 PCB 矩形焊盘宽 15.748、高 31.496 mil，局部角度 90° 或 270°。按封装坐标扣除偏移量上界后最小铜边间距下界约 0.399628 mm，高于原 0.076 mm 检查值。保留为争议，不消除上游告警。

11 项单测通过。新报告用于定位与阻止不合格候选，未完成自动改线。仅复核双层直线间距与报告中正交矩形封装内告警，未解决 D001、过孔、异形焊盘、铺铜及制造资格。两版布局不同，不作为算法优劣排名。
