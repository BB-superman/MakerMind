---
name: makermind-render
description: PCB 摄影、整机棚拍、分件动画与产品资料
metadata:
  version: "1.0.0"
---
# MakerMind 产品渲染

PCB 完成或用户要求效果图时使用 scripts/render.mjs 的 renderBoard(工程目录,输入路径,选项)，等待其返回 out、images、scenes。优先传分件 PCB STEP，选项 gerber 为同版制造 ZIP 绝对路径。整机 STEP 交给机械目录中的交互预览。只有制造文件时创建同目录 UTF-8 JSON，按实际板框填写 identity、side、mode、gerber、size_mm、thickness_mm、finish、palette。mode 为 bare 时注明裸板，渲染配色和表面处理假设需说明。按需使用经过核对的贴装清单。默认 proof，交付时按需 final。把结果的主图展示在对话，保留原场景。

## 整机交付
沿用 Atlas Render 的 .atlas/studio 环境，使用 Blender Cycles 按真实分件渲染。检查机身标识、屏幕玻璃表面高度和开孔，屏幕投影应位于玻璃顶面。各物料使用内置 MakerMind 图标。使用 engineering 的 render 操作传 publication，读取最终装配体，保留全部实体。先比对装配版本、接口、固件预设与综合验证记录。根据实际产品撰写易懂的说明书，首屏给出第一步操作，另列常用功能、故障排查、维护和适用版本。主图、海报与说明书采用同一模型。海报写一句用户收益和三项有依据的卖点，样机标注版本。按从上到下的装配关系分组，按 STEP 叶节点名称覆盖全部实体，生成标注爆炸图、拆装动画和宣传片。检查产品主体、拆解层次及视频首尾帧。生成后核对视角、画面、字号、裁切、操作描述与版本。归档在文档/整机交付。

## 工程核验

调用 render，传 step 生成整机正背几何预览，保持 PCB 渲染与整机材质渲染分开。
按阶段提供的 engineering 入口执行，输入使用工程内相对路径。将详细结果保存到文档层，主对话只显示结论和需要决定的事项。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 verifyRender(dir) 核验 run.json 索引中的文件 SHA256 和视图覆盖。只在输入齐全时调用，沿用本阶段原有验收要求。

## 设计资源

棚拍布光参考 https://github.com/pmndrs/drei/blob/master/src/core/Stage.tsx 的 soft 预设，坐标适配 Z 轴向上，许可见 scripts/Drei-LICENSE.txt。英文标题使用 https://github.com/google/fonts/tree/main/ofl/inter 的 Inter 可变字体，许可见 scripts/Inter-OFL.txt。
