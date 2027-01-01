---
name: makermind-schematic
description: 在 MakerMind S1–S6 中优化嘉立创原理图的分区、供电符号、连线、文字和图签。用于原理图初绘、审图及保留电气连接的改版。
metadata:
  version: "1.1.0"
---
# MakerMind 原理图设计

继承 MakerMind S1–S6 与宿主后台接口。用户要求美化时，锁定最新已保存版本的工程、图页、器件身份、引脚网络、NC 及直连要求。在独立版本目录保留修改前快照、计划、实际操作日志、官方导图和重开快照。初绘则以核准的 S2 目标及首次落图核验为基准。

先按 references/design-flow.md 的 S1–S6 工作。以已确认的功能、供电、接口和原厂引脚表建立各模块、位号、引脚到网络、明确 NC 与直连表。用器件与成本技能核查型号和封装。功能模块按信号路径分区，先放置再连接。统一电源地与水平网络名，短线段按用途逐条检查，避免无效折返。只使用本轮工程引擎绑定的后台会话。
通过 scripts/design.mjs 调用 capture、checkSheet 和 refineLabels，修改前保存连接基准。自动修正只覆盖竖排网络名，其他冲突结合测量结果局部修改并复查。工程引擎负责保存和重开，断点续作时回读最新图纸。

1. 读取 references 下 layout.md、power.md、wiring.md、typography.md、visual-review.md。依据实测尺寸做离线布局、连线、碰撞预演，先解决空间冲突。
2. 仅调整涉及的图元。优先保留元件实例，使用原生符号，禁止改变器件及接线来迁就布局。操作失败先回读，局部修复，保留可恢复快照。
3. 快照使用 scripts/design.mjs 中 capture(call,pageUUID) 返回的 JSON，含 project、page 和 result。result 提供 parts、pins（按位号）、bbox（按图元 ID）、rects、wires、attrs、netlist、drc、overlaps、errors。使用宿主 Node 执行 scripts/geometry-check.mjs 快照、scripts/layout-check.mjs 快照、scripts/connectivity-diff.mjs 基准快照 当前快照。将结果写入版本目录。审阅所有提示，重叠、缺测及连接差异须处理。
4. 导出官方 PNG，实际查看整图和局部，按视觉审图规范最多三轮局部修正。每轮重新核对网络、直连、几何和 DRC。通过后保存、关闭重开、再执行三项检查。失败时禁止送审，说明限制。
5. 展示更新后的原理图与主要变化，等待用户审查。
