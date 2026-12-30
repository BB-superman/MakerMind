# S3 · Freerouting 外部整板离线基线

## 来源与边界

仓库 docs/02-功能参考.md 已列 Freerouting，但未包含 C3 的 DSN 转换。复用 [上游 v2.6.0](https://github.com/freerouting/freerouting/releases/tag/v2.6.0)，源提交 aa7d6c0a0dc8b2e861fe20a501839ac5a6a79519，GitHub 许可证接口标为 GPL-3.0。参考同版本 fixtures/Issue969-clearance-query.dsn、io/specctra/parser/Structure.java 和 docs/command_line_arguments.md。采用独立命令行进程和文件交换。未嵌入 Java 源码、加入运行依赖或再分发程序。若后续随包分发，需另行核查履行许可证和对应源码义务。

Windows x64 独立 CLI 压缩包 SHA-256 对照 GitHub 发布资产一致，值为 2a93b1521468a2c8f27dadd2ac891b831448968e1ab8d5d3cf390d73b7fec263。公开下载后仅本地处理。项目输入阶段禁用遥测，未上传工程，未启用嘉立创客户端布线。

## 转换和约束

输入为 local-data/c3-independent-m21md4/routing-input.json，使用既有 placedInput 的无铜双层布局，55.88 × 43.18 mm。固定 27 个器件位置。保留 145 个物理焊盘，含 8 个通孔和 25 个空网障碍，18 个有名网络。ESP32-C3 的 49 脚 9 个焊盘各自编号，在 mapping.json 保留原物理 ID 和引脚号。沿用输入的轴对齐矩形外包络。源数据未携带真实异形焊盘和钻孔细节，禁止将 DSN 用于制造。

顶底两层保留天线禁布区及板边保护带。使用现有 clearanceMil 和 trackGapMil 的较大值 10 mil，板边 12 mil，3V3、GND 线宽 20 mil，其他线宽 10 mil。过孔直径 24 mil，钻孔 12 mil 记录在映射表中，DSN 使用贯穿两层的铜盘。禁用缩线。CLI 铜到板边另设 305 μm，向上取整 0.2 μm。未建模 USB 阻抗和时序约束。

最初转换误将 DSN 坐标乘以分辨率，导致结果放大 100 倍，且首轮检测到 GND 缩线。该轮已废弃。正式版 DSN 以 μm 表示，SES 按每 μm 1000 单位还原。检查每个器件锚点、面、角度、线宽与过孔尺寸后才独立复核。

## 实测失败记录

正式目录为 local-data/c3-independent-m21md4/freerouting-5qYG0F。超时 180 秒，5 轮，2 线程上限，未启用后优化。进程退出码 0，耗时 5.37 秒。Freerouting 布线前日志指出 7 对引脚间距违规，-drc 写出的 JSON 只有空对象。CLI 结束时保留 13 处未连，报告 7 项违规。不能按退出码判定通过。

用项目现有 copper-check.py 和 Shapely 独立读取 SES 的 186 条路径、260 段线与 19 个过孔，对原始全部焊盘验证。13 处未连涉及 3V3、ADDR、CC1、CC2、DN、DP、GND、NRST、SCL、SDA 共 10 网。不同网络相交 0，天线禁布区侵入 0，板边冲突 0。独立矩形外包络按 0.254 mm 检出 14 对间距问题，J2 内部 9 对、U1 内部 5 对。两工具数量不同，保留两份判断。后续需对真实焊盘轮廓和规则作用范围复核。未写回 EDA，未进行原生验收。输入输出指纹、实测参数和断连分组见 [110-freerouting.json](110-freerouting.json)。

## 重放

1. 在仓库根运行 node scripts/export-freerouting.mjs local-data/c3-independent-m21md4/routing-input.json。程序创建独立目录。
2. 在该目录使用已核验的 Freerouting CLI，参数取证据中的 run.args。不要复用含相邻规则文件的目录。
3. 在仓库根运行 python -I -X utf8 scripts/review-freerouting.py local-data/c3-independent-m21md4/routing-input.json 输出目录，检查全部开路、短路、间距与禁布区。
4. node --test runtime/mm/freerouting-dsn.test.mjs 已通过 3 项。正式输入再生成的 DSN 与实测文件逐字节一致。
