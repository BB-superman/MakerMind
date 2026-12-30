# S4 / M15.2 联动调整温湿度计 USB 换层

专属 Skill 0.11.0 复用报告 83、87 中的 MIT pcbGeometry、间距复核与分段审计，无新依赖。报告 87 的带键板副本为固定输入，原指纹见[对比结果](95-usb-escape.json)。沿用 10 mil 避障、6 mil 独立线距、10 mil USB 线宽和原禁布范围，保持连接器分支、焊盘和布局。只在副本同时调整 DP、USB_DM、USB_DP。

## 搜索和结果

原先单独搜索 USB_DP 时，DP 的过孔堵住 U2 与 R12 间的顶层通路。现在沿 R12 出线搜寻换层位置，调整 USB_DM 水平出线，并让 USB_DP 在顶层绕开其余铜。额外检查了同网络换层孔至焊盘的距离，排除压焊盘的解。第一轮按最短铜长选择时，尽管过孔减少了两个，最大分段绝对差却增至 3.447 mm，已[拒绝并保留记录](95-usb-minimum-rejected.json)。第二轮继续搜索底层单通道的双斜角转向位置，使两个分段中较差的一段尽量改善。

| 指标 | 报告 87 | 新候选 |
|---|---:|---:|
| DP/DN 平面线长差，mm | −2.917 | −1.217 |
| USB_DP/USB_DM 平面线长差，mm | +2.978 | +1.235 |
| 控制器段正负过孔 | 2/0 | 0/0 |
| 连接器段正负过孔 | 2/0 | 2/0 |
| 整板线长，mm | 693.219 | 693.176 |
| 整板过孔 | 18 | 16 |
| 独立 D001 / 焊盘问题 | 75/20 | 75/20 |
| 6 mil 异网走线冲突 | 0 | 0 |

原生重开 DRC 通过，137 脚匹配，布局一致，天线禁区核对通过，未连接 0。离线网表提取按脚与焊盘记录单独统计，见 JSON。前后规则及布局指纹一致，源 PCB 与候选 PCB 的 SHA-256 各自保持不变。连接器段仍有过孔不对称，合计 +0.018 mm 仍有正负抵消。没有验证阻抗、回流、时延、过孔桶长和铺铜。独立 clearance 和 INTRA 仍未通过，不自动采用，不允许生产。

## 复现

在仓库根运行以下 PowerShell 命令，第二步使用第一步输出的候选目录名。此次生成的目录为 c3-escape-3xAqM7。

~~~powershell
node scripts/compare-usb-escape.mjs local-data/c3-pair-pd6GeD
node scripts/reopen-usb-escape.mjs local-data/c3-pair-pd6GeD local-data/c3-escape-3xAqM7 local-data/c3-placed-KvkL77 (Get-Command lceda-pro).Source
node --test runtime/mm/shorten-pairs.test.mjs
~~~

离线脚本包含锁定、已有铺铜、重复运行、间距、长度、网络及过孔断言。原有 3 项回归通过。无键版 c3-fanout-4RcYB3 的控制器段已无双过孔，脚本拒绝修改并返回 2。此结果只说明该类固定拓扑局部改进有效，尚未做独立盲测。
