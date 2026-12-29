# M7：ngspice 固定测试台与手算对照

日期：2026-12-29

## 目标

本里程碑验证电路仿真的最小可信闭环：

- 优先检查嘉立创官方仿真接口的真实能力。
- 官方接口不可用时，使用独立外部进程 ngspice，不把库链接进 Electron。
- 只开放固定白名单测试台，不接受模型生成的任意 SPICE 网表、文件路径或脚本。
- 将引擎实测值与本机手算结果对照，记录版本、网表哈希、误差和状态。
- 仿真只读取参数并写用户目录报告，不修改任何工程文件。

## 开源复用与接口审计

完整决策记录见 `docs/reuse-decisions/M7-电路仿真验证.md`。

### 官方嘉立创仿真接口

固定调用：

```js
eda.sch_ManufactureData.getSimulationNetlistFile(
  "MakerMind_simulation",
  "Ngspice",
)
```

在嘉立创 EDA 专业版 4.1.140 和独立测试工程上实测：

```json
{
  "supported": true,
  "available": false,
  "status": "unverified",
  "error": "官方接口未返回可运行的 Ngspice 网表文件"
}
```

接口存在，但当前测试工程没有返回可运行文件。因此界面和报告只显示
`unverified`，不把官方仿真记为通过。

### ngspice 外部进程

- 上游：ngspice 官方发行版 47，64 位 Windows。
- 下载归档 SHA-256：`59225971BD68CDD1199443649AA4615A9E6D684933F205AB49006A3942518F5A`。
- 许可证：modified BSD 为主，完整条款保存在 `third_party/ngspice/COPYING`。
- 集成方式：独立外部进程 `ngspice_con.exe`。
- 安装位置：`local-data/Tools/ngspice-47/Spice64/`；打包复制到
  `resources/ngspice/bin/` 与 `resources/ngspice/COPYING`。
- 本机实测版本：`ngspice-47`。

没有采用 AGPL-3.0 的 `easyeda-simulation-engine` 代码，也没有引入 GPL-3.0
的 PySpice。SpiceSharp 仅做候选评估，当前环境没有 .NET SDK，因此未增加额外运行时。

## 实现

### 固定白名单测试台

`runtime/mm/simulation.mjs` 只允许三个测试台：

| 测试台 | 输入 | 手算基准 |
|---|---|---|
| `divider-dc` | `vin`、`r1`、`r2` | `Vin * R2 / (R1 + R2)` |
| `rc-lowpass-ac` | `r`、`c`、`frequency` | `1 / sqrt(1 + (2πfRC)²)` 与 `-atan(2πfRC)` |
| `rc-lowpass-tran` | `r`、`c`、`vin`、`time` | `Vin * (1 - exp(-t/RC))` |

参数先经过数值、单位和范围解析，再生成固定模板网表。以下输入全部拒绝：

- 未知字段或额外网表文本。
- `.include`、`.control`、Tcl、shell 或其他指令。
- 文件路径、未知 analysis 和零/负电阻等越界参数。

每次运行生成 `SimulationReport`，包含：

- 测试台、规范化输入和固定网表 SHA-256。
- 引擎名称、版本、进程方式和可用状态。
- `measured`、`handCalculation`、误差和 `comparison.status`。
- stdout/stderr 尾部和 `verified` 状态。
- 报告原子保存到用户目录 `simulation/reports/`。
- 审计日志写入 `simulation.completed`。

### 服务与模型边界

- 固定主进程接口：`simulation-capabilities`、`simulation-run`、
  `simulation-list`、`simulation-get`。
- 模型固定工具：`eda_simulation_capabilities`、`eda_run_simulation`。
- 模型不能提供原始网表、文件路径或执行任意脚本。
- ngspice 缺失返回 `engine-unavailable` 和 `verified: false`。

### 原生检查台

下方工程检查台新增“仿真”标签：

- 显示本地引擎和嘉立创官方接口状态。
- 提供三个固定测试台的输入与运行按钮。
- 结果卡显示实测值、手算值、误差和状态。
- 缺失引擎、模型或官方网表时明确显示未验证/不可用。

## 自动验证

执行环境：Node.js 24.24.0。

- `node --test runtime/mm/test.mjs`：73/73 通过。
- 定向 Vitest：18/18 通过。
- `corepack pnpm run typecheck:web`：20,784 个文件，无类型错误。

新增覆盖：

- 三个固定测试台均与手算结果一致。
- 非法额外字段、未知 analysis、零电阻被拒绝。
- 缺失 ngspice 返回 `engine-unavailable`，不伪装通过。
- 官方接口状态和界面结果卡。
- 模型工具白名单与参数限制。

## 真实工程与引擎验收

测试工程：

```text
local-data/Tests/V0.3-M1-fixture.eprj3
```

原工程聚合 SHA-256：

```text
ad30d490a6bdfa99523a715c9d677c56d8a2fb56ad605fe4bec97c462158bf59
```

操作前后哈希一致，原工程未修改。真实执行总耗时约 9.1 秒。

| 测试台 | ngspice-47 实测 | 手算 | 误差 | 状态 |
|---|---|---|---|---|
| 分压器 DC，10V / 10k / 20k | `6.666667 V` | `6.666666666666667 V` | `3.33e-7` | passed |
| RC 低通 AC，1k / 100nF / 1kHz | 增益 `0.7071068`，相位 `-45°` | `0.707106781…`，`-45°` | 增益 `1.88e-8` | passed |
| RC 低通瞬态，1k / 100nF / 5V / 100us | `3.160609 V` | `3.160602794… V` | `6.21e-6` | passed |

对应报告与审计事件已保存在用户目录；验收摘要位于
`local-data/Tests/m7-real-result.json`。

## 发行与安装副本复核

使用 Node.js 24.24.0 和正式发行脚本重新打包：

- ZIP：`dist/MakerMind-0.2-Windows-x64.zip`
- ZIP 大小：`367960001` 字节
- ZIP SHA-256：`F001AFFDFCF051C8DF752BC8F0622ECEADFE1BF53D1445B44DE6A81F27018D87`
- ASAR 大小：`205309235` 字节
- ASAR SHA-256：`4727674135B068C87076BC60D047E3B5FD1DC8257EE03BA97D9104C0F9735963`
- `MakerMind.exe` SHA-256：`6EC41DCF3B53907778C1960B937BB6597A3C450DF7C93D196DF2017DB166C420`
- 包内 `ngspice_con.exe` 大小：`7641600` 字节
- 包内 `ngspice_con.exe` SHA-256：`22D5CAE2BD32B2E39157A8D27BF457122F68285B72A9EBEFDF41551B628233AB`

发行目录使用独立测试配置启动：

- 主窗口标题为 `MakerMind`。
- 进程响应正常。
- 独立用户目录生成 `simulation` 等运行数据。

随后把同一构建同步到 `local-data/Install/MakerMind-0.2/`：

- 安装副本 ASAR 与发行目录哈希一致。
- 安装副包含 `resources/ngspice/bin/ngspice_con.exe`。
- 安装副本再次启动成功，窗口标题为 `MakerMind`，进程响应正常。

## 当前边界

- 官方 `getSimulationNetlistFile` 在本机 4.1.140 测试工程未返回可运行网表，
  官方仿真能力保持未验证。
- ngspice 首版只支持三个固定白名单测试台，不开放任意网表或器件模型。
- 仿真结果仅代表测试台参数与手算基准，不代表真实工程的完整制造级仿真。
- 该验证不修改原工程，不包含 PCB 热、电磁、信号完整性或器件容差分析。
