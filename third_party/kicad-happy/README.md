# kicad-happy 来源说明

- 上游：<https://github.com/aklofas/kicad-happy>
- 固定提交：`84dd153ff6bb4f9489d8d2d1876bdc94b338bda1`
- 核验日期：2026-12-29
- 许可证：MIT，原文见同目录 `LICENSE`

M1 参考了上游 `finding_schema.py` 的 finding 字段组织、`schematic/audits.py` 的重复位号与多单元区分、BOM 缺料号审查分类，以及单引脚网络和 findings 汇总结构。MakerMind 在 `runtime/mm/review.mjs` 中针对 EasyEDA ProjectGraph 独立实现规则；没有复制上游的 KiCad 解析器或 Python 源文件。

具体取舍见 `docs/reuse-decisions/M1-全工程模型与工程体检.md`。
