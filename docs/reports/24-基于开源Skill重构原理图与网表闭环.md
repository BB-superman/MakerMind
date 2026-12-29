# V0.3 · 基于开源 Skill 重构原理图与工程回读闭环

## 为什么要返工

上一版虽然接入了官方 `easyeda-eprj3-skill`，实际做法仍是让模型直接猜一份完整 `design.json`。这绕过了官方 Skill 规定的关键步骤：

1. 用 `intake.js` / `recipe.js` 先确定可核对的器件与网络。
2. 用 `build.js --geometry` 读取真实引脚 `sheetAt` 和焊盘 `boardAt`。
3. 再按真实几何编写原理图和铜线。
4. 保存重开后回读，不凭模型或截图自述判断成功。

因此模型会反复出现引脚坐标猜错、导线触碰错误引脚和器件值为空。问题不是提示词少写一句，而是执行架构跳过了上游工具链。

## 已调研的本地资料

本轮只使用 `MakerMind-开源技术调研` 中已有资料，没有把重新联网搜索当依据。

| 本地资料 | 关键做法 | 本轮采用 |
| --- | --- | --- |
| `resources/easyeda/skills/easyeda-eprj3-skill/recipe/` | 18 个经过官方回归的电路块，可用 `recipe.js apply --set ... --net ...` 合并并重命名网络 | 拓扑改由官方 recipe 物化，模型只能选择、改参数和映射网络 |
| `resources/easyeda/skills/easyeda-enhanced-schematic-skill/SKILL.md` | 按模块框摆放器件；每个引脚用短引线连到电源网标或信号端口；模块框需容纳扇出且避免碰撞 | 用真实 `sheetAt` 和引脚旋转生成标准扇出与模块框，不运行旧 Gateway |
| `MakerMind-开源技术调研/01-AI硬件开发平台/zhoushoujianwork--easyeda-agent.md` 与 `来源快照/zhoushoujianwork--easyeda-agent.ref` | 能力封装成 typed actions；写前核对、写后回读；原理图执行 `layout-lint → check → bridge-check → DRC`；器件标准化保留位号与位置 | 写入阶段只允许固定命令；新增官方 Source API 器件值写入和回读；工程切换后多阶段重试读取 |
| `MakerMind-开源技术调研/17-精选源码与Skill/daishuge--pcb-skill.zip` | 原理图先作为数据生成；依据 EDA 导出网表做必连、禁连、悬空和每网络引脚数断言；保存退出重开再核对 | 官方 recipe 作为唯一拓扑数据源；继续使用官方 audit、ERC、netlist 和重开读取门禁 |
| `MakerMind-开源技术调研/17-精选源码与Skill/easyeda--easyeda-cli-skill.zip` | 客户端和 CLI 能力以本机实际帮助及 `doc` 输出为准，不把过期文档当稳定契约 | 继续以本机 4.1.140 CLI 和已安装 Skill 脚本为执行依据 |

以上公开仓库标明的许可证分别为 MIT 或 Apache-2.0，详细条款以原仓库为准。MakerMind 没有复制社区仓库源码进运行包，只采用其工程方法和协议约束。真正执行写入与检查的仍是随包官方 EasyEDA Skill。

## 新生成流水线

```text
用户许愿
→ 模型只选择官方 recipe、改声明参数、映射网络、给出粗略 PCB 摆放
→ 本地执行官方 recipe.js apply，生成唯一可信的器件、值、封装和网络数据
→ MakerMind 依据官方增强原理图 Skill 生成模块框和初始摆放
→ 官方 build.js --geometry 读取真实 pins.sheetAt 与 pads.boardAt
→ 本地按真实引脚方向生成“一引脚一短引线”
→ 正电源接 up 网标，GND 接 down 网标，普通信号接 BI 端口
→ 模型只看到真实焊盘 boardAt，并只允许返回 PCB tracks / vias
→ 官方 build.js 写盘并运行 validate、ERC、intent、layout、DRC、audit、netlist
→ 官方 sch_SourcePrimitiveComponent.get/update 写入器件 Name 并逐件回读
→ 全部通过后把候选提升为新的 .eprj3 工程并打开新会话
```

首版支持器件数不超过 8 的 17 个官方 recipe，余量留给后续标准块扩展和真实板卡案例。没有匹配 recipe 时明确说明能力边界，不再退回自由猜整份原理图。

## 原理图规范化

例如 5V LED 指示电路使用 `led-indicator`：

- recipe 参数 `rf=1k`。
- 网络重命名 `LED_CTRL → +5V`。
- 电路拓扑固定为 J1、R1、D1。
- 原理图生成 6 根引脚短引线、4 个电源网标和 2 个信号端口。
- 自动生成 `LED INDICATOR` 模块框。
- R1 与 D1 不再由模型重画符号，也不再凭空猜引脚。

## 官方生成器的实际缺陷

实测官方 `recipe.js` 和 `design.json` 中 R1 值为 `1k`、D1 值为 `RED`，BOM 报告也正确，但离线 `build.js` 输出的原理图实例 `Name` 为空，嘉立创 EDA 器件表会回退显示封装名 `R0603` 和 `LED0603`。

MakerMind 增加独立写后标准化：

1. 专用会话打开已验证候选。
2. 调用 `eda.sch_SourcePrimitiveComponent.get` 按位号取得真实 primitive ID。
3. 调用 `sch_SourcePrimitiveComponent.update`，只更新受控属性 `Name`。
4. 再次读取属性，要求与预期值完全一致。
5. 保存并关闭专用会话。

该步骤在本机 4.1.140 上真实写入并回读成功，`R1=1k`、`D1=RED` 已落盘到原理图实例属性。

## 自动与实机验证

| 验证 | 结果 |
| --- | --- |
| 官方 recipe 物化 | 自动测试真实运行 `recipe.js apply led-indicator --set rf=1k --net LED_CTRL=+5V` |
| 真实几何反馈 | 模型第二阶段收到 420.34、479.66、718.9、781.1 等真实 `boardAt`，测试断言这些值出现后才允许布线 |
| 标准原理图扇出 | 自动测试得到 6 段引线、4 个电源网标、2 个信号端口，模块布局 100 分 |
| PCB 路由 | 测试路由得到 9 段铜线、2 个过孔；真实 DeepSeek 本轮得到 9 段铜线、0 个过孔，两者均通过门禁 |
| 完整门禁 | validate、ERC、intent、layout、DRC、designAudit、schematicPcbNetlist 全通过 |
| 真实 DeepSeek | `led-indicator` 方案 1 次、PCB 布线 1 次，共 2 次模型调用完成；未再自由生成原理图 |
| 运行态界面 | 安装版中间实时画面显示 `LED INDICATOR` 模块框、J1/R1/D1 分区和短引线网标/端口；左侧显示 Board1/Schematic1/P1/PCB1 |
| 器件值官方 API | 独立运行适配器写入并回读 `R1=1k`、`D1=RED`，原理图源记录值已更新 |
| 运行时测试 | 41/41 通过 |
| 最新安装包 | ZIP 358,587,336 字节，SHA-256 `8112B2AEE243A886F0479F26E8BCF0EB836D1D6CD9BDB3494D4EEF9FEF4D0C86`；D 盘安装副本 ASAR 哈希与 `dist` 一致 |

## 仍需继续做

- 本轮真实 DeepSeek 生成时，器件值回写代码刚接入但尚未再次走完整模型生成；官方适配器已对同一次真实生成结果完成写入与回读，下一轮安装版复验应一次完成“生成 → 值回写 → 重新打开 → 器件表显示 1k/RED”。
- 首版原理图扇出是标准网络端口风格，适合可靠数据与人工继续编辑；更美观的局部直连和总线扇出需要结合更多真实原理图样例评审，不应由模型随意决定。
- 当前自动布局覆盖单页、不超过 8 器件标准块。超过 8 器件、多页和系统库 IC 需要继续依据官方 recipe 与开源硬件案例扩展。
- PCB 仍由模型读取真实焊盘坐标后显式布线，复杂板应在下一阶段接入独立网表断言、保存重启回读和更多制造检查。
