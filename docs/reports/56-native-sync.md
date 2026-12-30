# M15 / M18 原生 Import Changes 差异复核

在本机 V4.1.140 的 55 号转接板副本上分别调用 sch_Netlist.getNetlist、pcb_Net.getNetlist 和 pcb_Drc.checkDetailed。复用已有 MIT 官方 Skill 的 cli.js 与仓内 EDA 文档就绪逻辑，无新增依赖。通过组件 Unique ID 和引脚号核对两端，不借用原理图值填补 PCB 读数。

|修改的关联字段|Device 差异|Channel ID 差异|原生 DRC|
|---|---:|---:|---|
|未修改|8|8|失败 1|
|仅器件 UUID|0|8|失败 1|
|仅通道 ID|8|0|失败 1|
|同时同步|0|0|通过 0|

四次均有 24 个引脚网络匹配。该结论限本工程，不能直接套用于其他网表错误。上游 build.js 的 placePcbComponent 独立创建器件 UUID，PCB 组件默认通道留空。未修改上游。对新建副本先核对引脚、位号、封装和器件映射，再同步内嵌 DEVICE 文档标识、组件引用、Device 属性与原生通道。修改前保留 before-sync.epcb2。未调用强制导入，未关闭任何检查项。

重新执行 node scripts/native-carrier-pour.mjs，参数同 55 号。新副本同步后原生 DRC 通过，执行顶层 GND 铺铜并保存，关闭重开后仍通过。24 个引脚一致，差异仅剩 Default 与 TopLayer。实心面记录 1，官方本地 DRC 0 错误 0 警告，27 段走线，网表匹配。见[对照数据](56-native-sync.json)。node scripts/read-native-nets.mjs 加单页项目副本和 CLI 绝对路径可独立输出两端快照。三项定向测试通过。

仍为独立脚本的本地候选，未替换桌面工程、未修改云端，未证明回流、机械装配、加工文件或云端工程通过，发布资格关闭。
