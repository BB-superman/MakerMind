# M4 BOM、数据手册与器件情报：开源复用决策

日期：2026-12-29

## 采用来源

### kicad-happy

- 上游：<https://github.com/aklofas/kicad-happy>
- 固定提交：`84dd153ff6bb4f9489d8d2d1876bdc94b338bda1`
- 许可证：MIT，Copyright (c) 2025 Andrew Klofas
- 许可证：`third_party/kicad-happy/LICENSE`
- 核对文件：
  - `skills/datasheets/schemas/extraction.schema.json`
  - `skills/datasheets/references/quality-scoring.md`
  - `skills/datasheets/scripts/datasheet_score.py`
  - `skills/datasheets/datasheet_types/quality.py`
  - `skills/datasheets/examples/lm358.json`
  - `skills/bom/SKILL.md`
  - `skills/kicad/scripts/lifecycle_engine.py`

### InteractiveHtmlBom

- 上游：<https://github.com/openscopeproject/InteractiveHtmlBom>
- 固定提交：`8f597930f0018cc2cc502a3127773487c4adbd88`
- 许可证：MIT，Copyright (c) 2018 qu1ck
- 许可证：`third_party/InteractiveHtmlBom/LICENSE`
- 核对文件：
  - `README.md`
  - `InteractiveHtmlBom/core/ibom.py`
  - `InteractiveHtmlBom/core/config.py`

## 实际复用方式

| 上游设计 | MakerMind M4 实现 | 修改内容 |
|---|---|---|
| kicad-happy v1.4 extraction Schema | JSON 导入器识别 kicad-happy 证据格式并归一化为 `PartEvidence` | 使用 JavaScript，保留来源、页码、置信度、版本和 SHA-256 |
| v1.4 质量分按引脚 20%、基础信息 25%、类别 25% 加权，存储分与新规则取较低值 | `scoreKicadHappyExtraction` 移植规则；`PartEvidenceStore` 将 60 分以下标为低质量 | 规则移植注明来源；不复制 Python 运行库 |
| 数据手册引脚、极限参数、封装、生命周期和替代料结构 | `PartEvidence` 保存 `pinout`、`absoluteMax`、`package`、`lifecycle`、`alternates` | 未知字段保留 `null` 或 `unknown`，不补零 |
| BOM 生命周期状态归一为 active / NRND / LTB / discontinued / obsolete / unknown | MakerMind 原样保存来源状态，缺失时为 unknown | M4 不虚构供应商库存或生命周期查询结果 |
| InteractiveHtmlBom 按 Value、Footprint、MPN 等字段分组，DNP/变体过滤，位号自然排序 | BOM 优先按制造商/供应商料号分组，否则按值和封装；DNP 单独成组；位号自然排序 | 嘉立创 ProjectGraph 对象结构，不依赖 KiCad parser |
| BOM 行与 PCB 器件互相高亮 | 点击 BOM 行调用受限 `bom-highlight`；嘉立创官方选中位号时对应 BOM 行高亮 | 新增固定 EDA 白名单脚本，只接受 BOM 内的真实位号 |

## 明确排除

| 候选或做法 | 排除原因 |
|---|---|
| 直接打包 InteractiveHtmlBom Python 插件和 SVG 渲染器 | MakerMind 已有官方 PNG 预览和检查台，无需第二套 PCB 渲染器 |
| 直接打包 kicad-happy Python 解析器 | 输入为 KiCad 文件，不适合当前 EasyEDA ProjectGraph |
| kitspace | 只用于观察 BOM UI 组织，没有复制代码 |
| 供应商 API 自动查询库存/价格 | 当前没有已配置的授权凭据；所有价格、库存保持 `unknown` |
| 把未知参数写成 0、典型值或“已确认” | 违反 M4 数据证据规则 |

## 数据模型

```text
PartEvidence
  mpn / manufacturer / aliases / description / family
  package
  pinout[]        name numbers type powerDomain evidence
  absoluteMax     value/min/typ/max/unit/evidence
  recommendedOperating
  lifecycle
  alternates[]
  source          kind version datasheetSha256 importedFileSha256
                  sourceUrl revision date pageCount importedAt
  quality         status score trusted issues

BomRow
  refs / quantity / fittedQuantity / dnp
  value / footprint / mpn / manufacturer / missingMpn
  price           status unknown, amount null
  package / pinCount / voltageLimits
  quality / evidenceSource / alternates / issues
```

证据缓存位于用户目录 `part-evidence/evidence.json`，不进入 Git，不包含模型密钥。

## 验证要求

- 上游 v1.4 等价样例可导入并保留页码、版本、哈希和质量分。
- 低于 60 分的证据标为低质量，未导入证据标为未知。
- BOM 分组、DNP、排除项、缺料号和替代料均有回归测试。
- 价格始终未知，不显示 0。
- 真实嘉立创工程 BOM 与客户端器件一致。
- `bom-highlight` 只接受 BOM 中真实对象的位号，不接受任意脚本、路径或图元 ID。
