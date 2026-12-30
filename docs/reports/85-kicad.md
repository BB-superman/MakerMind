# S2 KiCad 多层开发集

复用决策记录。按 KiCad 官方板文件格式 https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/ 读取层、网络与封装。选用 https://pypi.org/project/sexpdata/ 1.0.2（BSD-2-Clause）解析嵌套表达式，避免正则误读引号、旧版符号和多层嵌套。仅在开发缓存安装，不随桌面分发。板源许可沿用索引，未核实前只发布指标。

[逐板需求和超限原因](85-demand.jsonl)。仅访问开发集，64 份源板均通过冻结 SHA-256。33 双层、30 四层、1 十层。旧索引漏掉 BLDC_4 的 GND、GND2 自定义内层，已改为依据铜层类型计数，逐一核对开发集的封装、焊盘、线段、孔和层数。未更改族、分组、等级或原文件哈希。

共 28,556 个焊盘，其中 22,719 个属于 4,968 个多焊盘网。按焊盘中心计算欧氏最小生成树，共 17,751 条树边。输入只含层叠和焊盘信息，排除作者走线、过孔与铺铜。树长用于估算需求，不计绕障和层间转换，不能当作实际线长或布通结果。

按报告 84 固定求解器的 inventory 容量，13 板至少触发一项，10 板超过 128 网、11 板单网超过 128 端、7 板超过 512 边，计数有交集。其余 51 板仅未超出这些数量限制，几何、层叠与规则支持仍待确认。十层 Jetson 载板 917 网、3527 边，最大单网 1294 端。未截断网络或计作布线失败。

复现使用 Python 3.13、PowerShell 7、已登录 gh。源板与焊盘缓存仅在 local-data 下，均可按哈希重建。

~~~powershell
python -m pip install --target local-data/kicad-dev/lib sexpdata==1.0.2
python -B scripts/kicad_dev.py
python -B -X utf8 scripts/kicad-demand.py > docs/reports/85-demand.jsonl
python -B scripts/verify-hardware-corpus.py
~~~
