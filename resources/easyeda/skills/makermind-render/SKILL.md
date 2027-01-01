---
name: makermind-render
description: 本地 PCB 摄影渲染与 STEP 装配预览
metadata:
  version: "1.0.0"
---
# MakerMind 产品渲染

PCB 完成或用户要求效果图时使用 scripts/render.mjs 的 renderBoard(工程目录,输入路径,选项)，等待其返回 out、images、scenes。优先传分件 PCB STEP，选项 gerber 为同版制造 ZIP 绝对路径。整机 STEP 交给机械目录中的交互预览。只有制造文件时创建同目录 UTF-8 JSON，按实际板框填写 identity、side、mode、gerber、size_mm、thickness_mm、finish、palette。mode 为 bare 时注明裸板，渲染配色和表面处理假设需说明。按需使用经过核对的贴装清单。默认 proof，交付时按需 final。把结果的主图展示在对话，保留原场景。

## 工程核验

调用 render，传 step 生成整机正背几何预览，保持 PCB 渲染与整机材质渲染分开。
按阶段提供的 engineering 入口执行，输入使用工程内相对路径。将详细结果保存到文档层，主对话只显示结论和需要决定的事项。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 verifyRender(dir) 核验 run.json 索引中的文件 SHA256 和视图覆盖。只在输入齐全时调用，沿用本阶段原有验收要求。
