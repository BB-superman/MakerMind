# M16.1 / M18.1 组合板接口阶跃

复用现有 ngspice 47 和原生网络差异检查。命令为 node scripts/check-c3-interfaces.mjs local-data/c3-route-xNgCNO local-data/c3-revision-aebbaf7e。输入工程保持只读，分别生成独立临时目录。数据见 77-interface-spice.json，含两个版本的输入指纹、元件、排除项、等效请求、网表哈希、测量和解析对照。

从原理图与 PCB 回读比对网络，按 PCB 引脚筛选 EN、SDA、SCL，逐脚核对 design.json，阻容值采用该清单标称值。以 3.3 V 阶跃代替上电和总线释放，仿真至两个时间常数，ngspice meas 测量最终值 30% 到 70% 的时间，与 RC × ln(7/3) 对照。两版各七组数值复核通过。

|支路|外加假设|上升时间|
|---|---|---|
|EN，R5 10 kΩ、C4 1 µF|无|8.47244 ms|
|SDA、SCL，分别为 R1、R2 4.7 kΩ|50 pF|199.119 ns|
|同上|100 pF|398.235 ns|
|同上|200 pF|796.468 ns|

新组合板流程在路由回读后生成 interface-spice.json，交付包带上报告，审计重查清单、回读与 PCB 的哈希。旧工程未写回。缺少总线实测电容、外接模块附加上拉、开关、稳压器、芯片与寄生模型，不能推断总线协议、复位可靠性或整板通过。未运行完整新工程构建与交付联调。
