# S3–S5 双层全网络开发试验 01

[完整逐板记录](84-eagle.jsonl) 包含输入哈希、未解网络、失败原因、扩展数、并发墙钟毫秒和候选指标。基于报告 49 的开发组全部 12 个 EAGLE 文件，10 族。8 板 6 族可运行，另 4 板分别因重合端子、四层、固定铜和板框开槽受阻。未使用验证或盲测组。不同于报告 48 的局部求解，本轮按原固定布局求解每个至少有两个 contactref 的网络，包括电源和地。单端或空网单列。未引入作者信号走线、过孔或铺铜。

|板|目标网|边|基础|自适应|pin-first|pin-pair|MM1|MM2|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|TCS3448|14|54|6|10|10|4|10|10|
|TSL2585|13|51|3|3|3|3|3|3|
|MAX44009|11|50|9|8|9|5|9|9|
|ADS7128|20|59|11|14|13|13|13|13|
|Grand Central|113|267|12|12|12|12|12|12|
|MacroPad|75|235|26|30|30|34|30|30|
|PyGamer|92|332|33|36|36|31|36|36|
|Terminal Block BFF|21|58|21|20|20|20|20|21|

表内是搜索过程中最好的一轮完成网数。只有基础和 MM2 各产生 1/8 可运行板的完整候选，按族各 1/6，计入阻塞为 1/12 文件。其他策略均零。没有证明专属策略领先。未测模型成本、人工干预和独占性能。

复用报告 48 的 MIT 工具 zsy-smu/easyeda-pcb-design 固定提交 1dcea854ca9d13f68a98ca7e3a41a78f4a332d7c。MM1 在双面通孔焊盘过半或正好一半时走基础路径，其他使用自适应 pin-first 加局部网格。发现大量机械孔不计入通孔焊盘，MM2 在非金属孔数达到焊盘数三分之一时也使用基础路径。阈值来自开发集，只有一板改变路径，保留实验用途，不改生产默认。统一 0.2 mm 主网格、单边 3000 次扩展、总 48000、768 次尝试、3 轮、单边最多两个过孔。按板和类提高最小线宽、钻孔与间距，未覆盖全部 EAGLE 规则。

两份候选哈希相同。扣除钻孔后按同层铜相交重建连通分量，复用上游形状解析和通孔层定义，独立于求解器边图。21 网 79 个目标焊盘同网连通。源封装 SJ2 为 SOLDERJUMPER_CLOSEDWIRE，未命名 WIRE 焊盘同时接触 N$6 和 +5V，两处均为输入固有，须复核常闭桥设计意图。未发现新增异网接触。最紧钻孔到贴片裕量仅约 0.000055 mm。无嘉立创原生回读或制造放行。

## 复现

Python 3.13、Shapely 2.2、已登录 gh，仓库根目录使用 PowerShell 7。抓取脚本依赖网络，本次使用已缓存的相同提交和 SHA-256 校验板源，未重新下载。只发布指标。

~~~powershell
python -B scripts/fetch-eagle-dev.py
python -B -X utf8 scripts/bench-eagle-whole.py baseline adaptive pin-first pin-pair > local-data/whole-eagle/run.jsonl
python -B -X utf8 scripts/bench-eagle-whole.py makermind > local-data/whole-eagle/mm.jsonl
python -B -X utf8 scripts/bench-eagle-whole.py mm2 > local-data/whole-eagle/mm2.jsonl
python -B -X utf8 scripts/audit-eagle-dev.py
~~~
