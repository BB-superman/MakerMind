# MakerMind 交接说明

## M10 工程导航验证版 · 2026-12-29

最左侧导航栏新增对话、变更、任务、检查和模块。切换左侧面板保留三栏工作台，检查入口打开原检查台。更多菜单提供工程操作和设置。详见 [导航验收](docs/reports/37-navigation.md)。


更新日期：2026-12-29

## 当前状态

- 源码根目录：`D:\360MoveData\Users\13279\Documents\ChatGPT\嘉立创比赛\MakerMind`
- 最近 M8 提交：`fd3644d9 feat: add cross-domain version and firmware collaboration`
- M9 最新提交：以 `git log -1 --oneline` 为准。
- 已按顺序实现 M0–M9 的本地验证版能力；不能把“自动测试/安装包通过”扩展成制造级
  生产验收或固件上板验收。
- 当前安装副本：`local-data/Install/MakerMind-0.2/MakerMind.exe`
- 最新安装包：`dist/MakerMind-0.2-Windows-x64.zip`

## 目录职责

| 路径 | 职责 |
|---|---|
| `desktop/` | Electron/ORCA 原生桌面前端与三栏工作台 |
| `runtime/mm/` | 本机服务、官方 EDA CLI/API 适配、模型代理、审查、变更、任务、BOM、仿真、跨专业协同 |
| `fixtures/cases/` | 三套可复现案例的设计声明与官方 Skill 构建脚本 |
| `docs/` | 中文方案、复用决策、里程碑实机报告、许可证与交接索引 |
| `docs/media/` | 自动渲染的证据演示视频与海报 |
| `resources/easyeda/` | 官方 CLI/API/Skill/许可资料 |
| `third_party/` | 上游固定版本/提交、许可原文和来源说明 |
| `scripts/` | M9 一键案例与演示视频脚本 |
| `local-data/` | 本机安装、个人用户数据、测试夹具、工具链和备份；Git 忽略，不提交 |
| `dist/` | 只保留最新 ZIP 与 `Install.ps1` |
| `upstream/` | 只保留离线 `electron.zip` 构建缓存 |

## 固定环境

- Node.js 24 x64：
  `C:\Users\13279\AppData\Local\Programs\node-v24.24.0-win-x64\node.exe`
- 嘉立创 EDA 专业版：`D:\LeStoreDownload\lceda-pro\lceda-pro.exe`，实测 4.1.140。
- ngspice 47：`local-data/Tools/ngspice-47/Spice64/bin/ngspice_con.exe`。
- PlatformIO Core 6.2.0：按标准用户目录自动发现；只编译不烧录。
- 个人工程、运行数据、模型密钥：`local-data/UserData/`，不进 Git。

## 常用验证命令

在仓库根目录：

```powershell
$env:PATH = "C:\Users\13279\AppData\Local\Programs\node-v24.24.0-win-x64;$env:PATH"
node --test runtime/mm/test.mjs
node scripts/demo-m9.mjs --output local-data/Cases
```

桌面组件和类型检查：

```powershell
cd desktop
corepack pnpm exec vitest run src/renderer/src/components/native-chat/makermind/MakerMindDesignWorkspace.test.tsx --config config/vitest.config.ts
corepack pnpm run typecheck:web
```

正式打包参考 `build.ps1`；手工收尾顺序是：

```text
pnpm build:packages
pnpm build:cli
node config/scripts/desktop-build/execution/run-electron-vite-build.mjs
node --test runtime/mm/test.mjs
node pack.cjs
node packaging/icon.mjs
复制 packaging/Install.ps1 到 dist/
tar -a -cf dist/MakerMind-0.2-Windows-x64.zip -C dist MakerMind-0.2 Install.ps1
```

## 能力清单

| 里程碑 | 能力 | 主要证据 |
|---|---|---|
| M0–M1 | 官方接口矩阵、`ProjectGraph`、证据化体检 | `docs/reports/28-*.md` |
| M2 | 检查点、语义差异、多步受控变更 | `docs/reports/29-*.md` |
| M3 | 持久任务、取消继续重试、审计 | `docs/reports/30-*.md` |
| M4 | 证据化 BOM、数据手册、交叉高亮 | `docs/reports/31-*.md` |
| M5 | 检查流水线、本地签核、发布包门禁 | `docs/reports/32-*.md` |
| M6 | 18 个官方标准模块、跨工程回读 | `docs/reports/33-*.md` |
| M7 | ngspice 三个固定测试台、手算对照 | `docs/reports/34-*.md` |
| M8 | 跨专业版本、STEP/STL 回读、固件编译、冲突修复回滚 | `docs/reports/35-*.md` |
| M9 | 三个可复现案例、演示脚本/视频、最终交付与门禁 | `docs/reports/36-*.md` |

## 关键边界与未完成项

- 三套案例 PCB 均为 `placed-only` 验证夹具，不是可直接制造的完整布线板。
- 温湿度计固件真实编译通过，但未烧录、未连接 SHT30 实板、未验证真实 I2C 采样。
- 官方制造文件导出尚未完成 4.1.140 实机验收；`productionEligibility` 保持
  `eligible: false`，不得擅自放开生产导出。
- 官方仿真网表接口存在但当前测试工程未返回文件，官方仿真保持 `unverified`。
- 官方 `sch_Drc` / `pcb_Drc` 属 Beta，失败/受限状态不能改写为通过。
- 演示视频由真实验收数据自动渲染，不是实时交互录屏，视频内已有明确标注。
- 升级/修改前继续保护 `local-data/`，不要把个人工程、模型密钥、授权文件和测试夹具
  提交到 Git。

## 交接检查

1. `git status --short`：应无未提交源码/文档改动。
2. `git log -5 --oneline`：确认 M0–M9 提交链。
3. 运行 `node --test runtime/mm/test.mjs`，当前应为 76/76。
4. 运行 `node scripts/demo-m9.mjs`，应退出 0 并生成三套案例。
5. 检查 `dist/` 只有 `Install.ps1` 和最新 ZIP，`upstream/` 只有 `electron.zip`。
6. 从 `local-data/Install/MakerMind-0.2/MakerMind.exe` 启动，窗口标题应为 `MakerMind`。
7. 继续开发前先读 `docs/00-最终目标与完成定义.md`、`PROJECT-INDEX.md` 和对应
   `docs/reuse-decisions/Mx-*.md`。
