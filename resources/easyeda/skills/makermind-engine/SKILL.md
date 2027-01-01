---
name: makermind-engine
metadata:
  version: 1.1.0
description: 在当前选定的嘉立创后台会话读取图纸、校验器件网络、保存重开并检查工程副本。
---
# MakerMind 工程引擎

从宿主取得本轮 host。在线工程绑定后台会话和工程 UUID，半离线和本地目录还要匹配路径。多页工程明确指定 pageUUID。先读取目标，写前 await guard()。
原理图增强操作使用 runDrawing(host,{code},pageUUID)，code 为 SDK 异步函数体。小批操作，每批检查返回值。读取用 runDrawing(host,code,pageUUID)。PCB 用 backgroundDocument(host,code,{kind:'pcb',page,write:true})。修改完成发送变更事件。
保存使用 await saveAndReopen(host,'schematic',pageUUID)，PCB 使用 'pcb'。保存前后比较器件与网络摘要。出现超时先回读，禁止自动重放写入。失败时使用上次检查点或 original.eprj3 恢复到独立目录，核对后再继续。
宿主 engine-read 读取当前工程，engine-verify-copy 在独立工作副本保存、重开与检查格式。完整严格检查和兼容规则分别记录。图片引用、几何异常、未知字段错误留在技术记录。

## 工程核验

原理图和 PCB 同时存在时调用 model，输入 schematic（含 result.netlist 的原理图回读 JSON）与 pcb（含 Component 的 PCB 回读 JSON）。逐项核对器件身份、料号、封装、引脚与网络，以工程数据.json 作为跨阶段引用。board.ato 用于连接关系和语法核验。
按阶段提供的 engineering 入口执行，输入使用工程内相对路径。将详细结果保存到文档层，主对话只显示结论和需要决定的事项。

## 按需批处理
优先从本技能 scripts/batch.mjs 导入 capturePages(call,pages,dir) 串行采集图页并保存独立快照，pages 为图页 UUID 数组。只在输入齐全时调用，沿用本阶段原有验收要求。
