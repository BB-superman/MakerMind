# M15.1 V4 原生顶层铺铜与重开复核

本机 LCEDA Pro 4.1.140.8cc86230。复用内置 easyeda-eprj3-skill 2.2.13（MIT）cli.js、drc.js、netcheck.js、padcheck.js。参考 zsy-smu/easyeda-pcb-design 1dcea854 的 epro-geometry-adapter.md 区分边界与铜面。未新增依赖。只在本地生成的右侧按键转接板副本测试，没有更改云端工程。

首次用官方 eda.js pour，矩形起点 (20,20)，保存成功但 filled=false，POURED.pourFill 为空。对照 PCB1.epcb2 的矩形板框改为 (20,1080)，宽 1560、高 1060 mil，顶层 GND 重建返回 filled=true。销毁会话再打开后，文件内有同一父 ID 的实心面路径。只确认实际填充记录持久化，尚未验证热焊盘、浮岛、回流和生产输出。

[检查摘要](55-native-pour.json) 记录铺铜前及重开后的原生 checkDetailed。前后均 failed，均为一项 Import Changes / Netlist Error。本地 DRC 为 0 错误 0 警告，24 个焊盘的本地网表匹配。保留原生失败，禁止制造发布。需继续比对原生原理图和 PCB 的器件、网络及关联标识。

在项目根目录运行 node scripts/native-carrier-pour.mjs 加 buildCarrier 输出目录和 lceda-pro.exe 绝对路径。脚本在 local-data 下另建副本，使用独立隐藏会话，生成 native.json、native-drc.json 和 pour-review.json。未验证返回非零。该工具尚未自动替换工作台候选工程。node --test runtime/mm/pour-review.test.mjs 检查空填充、错配父 ID、边界和有效填充。
