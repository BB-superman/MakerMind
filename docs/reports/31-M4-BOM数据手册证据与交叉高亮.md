# M4：证据化 BOM、数据手册与 EDA 交叉高亮

日期：2026-12-29

## 目标

本里程碑完成：

- `PartEvidence` 本地缓存
- 结构化数据手册引脚、耐压、封装、页码和质量分导入
- BOM 分组、DNP、排除项、缺失料号与替代料
- 未知价格/库存/参数显式状态
- BOM 与嘉立创 EDA 多对象交叉高亮
- 原生检查台 BOM 标签和固定只读模型工具

## 开源复用

### kicad-happy

- 固定提交：`84dd153ff6bb4f9489d8d2d1876bdc94b338bda1`
- 许可证：MIT，Copyright (c) 2025 Andrew Klofas
- 许可证：`third_party/kicad-happy/LICENSE`

采用其 v1.4 数据手册提取 Schema、引脚完整度 20% / 基础信息 25% / 类别参数 25% 的质量规则、存储分与新规则分取较低值、生命周期状态和 BOM 缺料分类。结构输入与 EasyEDA 对象映射独立实现。

### InteractiveHtmlBom

- 固定提交：`8f597930f0018cc2cc502a3127773487c4adbd88`
- 许可证：MIT，Copyright (c) 2018 qu1ck
- 许可证：`third_party/InteractiveHtmlBom/LICENSE`

采用 BOM 分组字段、DNP/变体分离、位号自然排序和 BOM 行与 PCB 对象互相高亮的交互。没有复制 Python 插件、SVG 渲染器或内嵌 HTML。

完整决策见 `docs/reuse-decisions/M4-BOM数据手册与器件情报.md`。

## 实现

### PartEvidenceStore

新增 `runtime/mm/bom.mjs`：

- 支持 kicad-happy v1.4 提取 JSON。
- 支持 `kind: "makermind-part-evidence"` 的结构化 JSON。
- 文件限制 10MB、仅 JSON。
- 保存导入文件 SHA-256，并保留原始数据手册 SHA-256。
- 缓存原子写入用户目录 `part-evidence/evidence.json`。

每条证据保存：

- MPN、制造商、别名、说明、系列
- 封装、引脚数、引脚名称/类型/电源域/页码证据
- 绝对最大额定值、推荐工作条件
- 生命周期与替代料
- 提取器类型、版本、修订、日期、页数、导入时间
- 0–100 质量分、是否可信和问题列表

低于 60 分标为 `low-quality`，没有导入证据的器件保持 `unknown`。

### BOM

BOM 规则：

- 有制造商/供应商料号时按 MPN 分组。
- 没有 MPN 时按值与封装分组。
- DNP 进入独立行，`fittedQuantity` 为 0。
- 不进 BOM 的器件进入 `excluded`。
- 缺失料号、未知证据、低质量证据和 DNP 都写入 `issues`。
- 位号按自然顺序排序。
- 价格固定为 `{status: "unknown", amount: null, currency: null}`。
- 未提取的引脚数、耐压、库存和生命周期保持 `null/unknown`。

### 交叉高亮

- 点击 BOM 行的定位按钮调用受限 `bom-highlight`。
- 主进程只接受当前 BOM 中的位号，不接受图元 ID、路径、脚本或任意 CLI 参数。
- EDA 适配器在官方画布中重新按位号匹配图元，调用官方选择接口和 `zoomToSelectedPrimitives`。
- 实时快照中嘉立创 EDA 已选中的位号会让对应 BOM 分组行显示“EDA 选中”。

### 接口、模型与界面

新增固定主进程操作：

```text
bom-get
bom-import-evidence
bom-highlight
part-evidence
part-evidence-list
```

新增固定只读模型工具：

```text
eda_get_bom
eda_get_part_evidence
```

模型无法写证据文件、修改 BOM、调用任意脚本或虚构价格。

检查台新增 BOM 标签：

- 只有点击“读取 BOM/刷新 BOM”才读取完整工程。
- 显示位号、值/封装、料号、装机数/总数、DNP、排除数量、证据质量和未知价格。
- “导入数据手册证据”使用原生文件选择器。
- 定位按钮在嘉立创官方画布中选择该 BOM 分组。

## 自动验证

- `node --test runtime/mm/test.mjs`：**66/66 通过**。
- 相关 Vitest：`MakerMindDesignWorkspace.test.tsx`、`MakerMindMutationHost.test.tsx`、`MakerMindWorkbench.test.tsx` 共 **16/16 通过**。
- `corepack pnpm run typecheck:web`：**20,784 个文件，无类型错误**。

覆盖场景：

- kicad-happy 等价 v1.4 样例导入，保留质量 70、引脚页码 2、VIN 最大 32V 页码 3、封装 SOIC-8、版本和两个 SHA-256。
- 无 MPN 的 R1/R2 按 10k + R0603 合并数量 2。
- DNP 的 R3 独立成行，装机数量为 0。
- 不进 BOM 的 C1 进入排除列表。
- MPN LM358DR 行关联可信证据、引脚数和 32V 极限值。
- 所有行价格保持 `unknown` 与 `null`。
- BOM 高亮只接受合法位号，越界标识和脚本样式位号被拒绝。
- UI 只有点击后才调用 `bom-get`，显示 DNP、缺料号、未知价格、证据质量和 EDA 选中状态。

## 真实工程验收

环境：嘉立创 EDA 专业版 **4.1.140**，本地测试工程 `V0.3-M1-fixture.eprj3`。

### BOM 与客户端对象

| 位号 | 值 | 封装 | 数量 | MPN | 装机数 | 价格 | 证据 |
|---|---|---|---|---:|---|---:|---|---|
| R1 | 10k | R0603 | 1 | 缺失 | 1 | unknown / null | unknown |
| R2 | 20k | R0603 | 1 | 缺失 | 1 | unknown / null | unknown |

工程 BOM 汇总：

- BOM 器件 2
- 装机数量 2
- BOM 行 2
- DNP 0
- 缺料号行 2
- 未知证据行 2
- 信任证据行 0
- 价格状态 `unknown`

该真实工程没有为 R1/R2 写入制造商料号，因此没有把导入的 LM358DR 证据错误关联到电阻。证据导入能力与真实工程 BOM 分开验收。

### 结构化证据导入

导入文件 SHA-256：

```text
08f05f53498636031b92cab5d7f0bbf8f024cb5198ab1113313647dec0437ede
```

导入结果：

- MPN：LM358DR
- 制造商：Texas Instruments
- 质量分：70，`verified/trusted`
- 引脚：2
- 引脚证据页码：2、2
- VIN 绝对最大：-0.3V 至 32V，证据页码 3
- 封装：SOIC-8
- 来源版本：kicad-happy v1.4 / extractor 1.4
- 页数：12
- 数据手册 SHA-256：`sha256:aaaaaaaa…`（等价测试输入）

### EDA 高亮

- 请求位号：R1
- 实际选中：R1
- 跳过：无
- 文档：PCB `adbce378d8d144f5`
- `selected: true`
- `zoomed: true`

原工程聚合 SHA-256：

```text
ad30d490a6bdfa99523a715c9d677c56d8a2fb56ad605fe4bec97c462158bf59
```

读取 BOM、导入本地证据和 EDA 高亮前后保持同值。真实流程耗时约 **21.2 秒**。

## Windows 构建

- 使用 Node.js 24.24.0 完成桌面包、CLI 和 Electron Vite 生产构建。
- `dist/MakerMind-0.2-Windows-x64.zip`：
  - 大小：**358,617,862 字节**
  - SHA-256：`AE1714BA4E2242855566F5E677FA7B5F078C4EED6B20B24B75F88773065882E1`
- 打包目录启动检查：进程 6，主进程路径 `dist/MakerMind-0.2/MakerMind.exe`，窗口标题 `MakerMind`。
- D 盘安装副本 `app.asar` SHA-256：`418B5AABDA8B63F16105A9E6A32E689ED75BF7919E9A3921B31811CD6ED5803C`，与打包目录一致。
- 更新后的 D 盘安装副本重新启动成功：进程 6，主进程路径 `local-data/Install/MakerMind-0.2/MakerMind.exe`，窗口标题 `MakerMind`。
- 打包后已删除重复展开目录、Electron 临时解包和 `stage-*`。`dist/` 仅保留最新 ZIP 与 `Install.ps1`，`upstream/` 仅保留 `electron.zip`。

## 边界与下一步

- 数据手册导入当前支持 kicad-happy v1.4 结构化提取 JSON 与 MakerMind 结构化 JSON，不在产品内实现 PDF OCR/通用表格视觉识别。
- 没有授权供应商 API 凭据时，库存、价格和生命周期保持未知。
- M5 继续实现规则配置、自动检查流水线、本地审查签核和条件化发布包。
