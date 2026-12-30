# S2 公开板样本清单 v1

[逐板索引](../../benchmarks/hardware/boards.jsonl) 冻结 122 个仓库的 122 个已布线文件。前两批 223 个仓库读到 171 份文件，再从 LED 阵列专项检索补入三份。排除层数未知、同系列重复版本和无有效走线文件。只记录元数据，逐板许可尚未确认，不分发源板。

按仓库、Git blob 与文件 SHA-256 排重后，人工归并 Jetson Thor、RP2350、ESP32 开发板、SparkFun GNSS、RedBoard、光传感器等近似系列。初分 106 族，仍可能存在未知派生关系。后续发现派生必须合组，已用于调优的整族转开发组。每族先取均值再统计，避免多版本占优。

|分组|项目族|文件|L1|L2|L3|
|---|---:|---:|---:|---:|---:|
|开发|63|76|33|37|6|
|验证|21|22|11|9|2|
|盲测|22|24|12|9|3|

L3 为至少六层或千焊盘，余下四层及以上或至少 300 焊盘为 L2，其他为 L1。等级仅用于分层抽样。placements 包含各类封装，不能当作 BOM 数量。盲测允许核对源文件摘要及规模，策略冻结前不运行求解或参考作者布线。48 号报告的 24 板另计。

用 python scripts/verify-hardware-corpus.py 检查分组，末尾追加仓库名可按冻结 blob 重新测量。已抽查 vedderb/bldc-hardware 和 adafruit/Adafruit-CLUE-PCB。新样本用 python scripts/index-public-boards.py repos.txt 读取，每行一个 GitHub 仓库，依赖 gh。HEAD 只用于发现，复测使用固定对象。

[飞书案例](https://x509p6c8to.feishu.cn/docx/O9rNdezCPo3pZFxCap0cxIzNnuf) 分别映射蓝牙翻页器和墨水屏产品、卡丁车和三相电机控制、512 灯时钟及 RK3506 高速板。仅作需求参考。现有三块矩阵板最大 160 个封装，数百灯珠仍缺。六层 moteus 和十层 Jetson 载板已索引，尚无整板重布、FOC 功能或高速性能验收结论。
