# InteractiveHtmlBom 来源说明

- 上游：<https://github.com/openscopeproject/InteractiveHtmlBom>
- 固定提交：`8f597930f0018cc2cc502a3127773487c4adbd88`
- 核验日期：2026-12-29
- 许可证：MIT，原文见同目录 `LICENSE`

M4 参考了上游 `README.md`、`InteractiveHtmlBom/core/ibom.py` 与 `core/config.py` 中的 BOM 分组、可控字段、DNP/变体过滤、位号自然排序，以及 BOM 行与 PCB 封装互相高亮的交互。MakerMind 针对嘉立创 ProjectGraph 重新实现分组和选择映射，没有复制其 Python 插件、SVG 渲染器、内嵌 HTML 或第三方前端压缩库。

具体取舍见 `docs/reuse-decisions/M4-BOM数据手册与器件情报.md`。
