---
name: makermind-mechanical
description: 参数化产品外观、装配模型和分件打印检查
metadata:
  version: "1.0.0"
---
# MakerMind 结构设计

读取板框、真实孔位、零件尺寸与屏幕方向，围绕阅读、装配、维护和散热设计整机。按项目在机械目录编写 CadQuery 参数源，运行导出 STEP 总装和按打印方向放置的 STL。检查端口、线束和工具可达性，逐对求交、重开 STEP、检查各网格封闭性和体积。将简化包络、待量测尺寸、紧固件、装配顺序、打印设置写入文档/结构设计.md，嵌入整机预览。以“结构设计成果｜”开头报告。

## 工程核验

调用 mechanical，传 step、可选 connector、同一安装方向的 envelope 和 boardSize（毫米，长宽厚）。用真实零件配合检查开孔与干涉。结构预研几何只作尺寸参考。调用 slice，传 files 为分件 STL 路径数组，复核每件层数、耗材和支撑，实际打印使用对应机型配置。
按阶段提供的 engineering 入口执行，输入使用工程内相对路径。将详细结果保存到文档层，主对话只显示结论和需要决定的事项。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 printInventory(dir) 统计装配目录的 STEP 文件、STL 三角面和 check.json 干涉记录。只在输入齐全时调用，沿用本阶段原有验收要求。
