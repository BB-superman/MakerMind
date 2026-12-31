# R5 独立工程审查与修正

## 实际入口

design-loop 导出 reviewEngineeringDesign 和 reviewCycle。WishService.generate 的显式走线在每次官方写入前由 reviewRecipeRoute 重新解析，包括模型纠错后的重试。缺少配置、原理图或必要依据时保留诊断并停止该次交付。双面地铜仍走原有原生重建交接，不允许退化为逐脚地线。全在线、转接板、温湿度计等其余入口的统一接入属于 R9，当前未声称完成。

单 Agent 以独立消息请求电气和 PCB 复核，复杂工程追加结构、制造和产品复核。六视图使用同版几何，背面镜像，表示实填铜、槽孔和机械开窗。输入含需求、服务脚、原理图、焊盘网络、测量、规则、参考依据和差异。首次不传生成器自评、解释或候选结论。仅使用 gpt_pro 的 gpt-6.3-astra，按请求摘要缓存，记录实际用量。无本地替代。

阵列、回流、断网、零长度、距离、板框和对齐意见按结构化对象复核，其他意见保留人工判断。建议文字不会执行。修正支持删除精确零长度线和比较调用方提供的确定性候选，保留输入检查点，保护锁、保护对象和滤波距离。每次重新测量，所有目标均须复核消除，最多三轮。复评通过也不授予制造资格。

## 云端合成分压器实测

脚本 node scripts/check-r5-cloud.mjs --review --cycle。非真实板，测试输入为 12 × 8 mm，OUT 多一段 (4,4) 到 (4,4) 的走线。

首次缺少 maxDiagonalMm，程序拒绝采纳删线结果。补回 3 mm 设计限制后再次执行，四次均返回 gpt-6.3-astra。

|轮次|电气 tokens|PCB tokens|结果|
|---|---:|---:|---|
|初评|7636|7454|两条独立意见核实为同一个零长度问题|
|修正复评|7232|7187|移除一条，保留原 4 mm 有效线。两方均未再提出该问题|

输入摘要 cb88dc8b2847443d3669c3004e8afea13f6d5c61272495fbabea5a3cc6a623eb，修正后 703042aebd8a240e643f6f6a197bfbcb23226ee99fbe311e56d83fe4d80b3764。四次合计 29509 tokens，价格未知。原始响应和检查点保留在本地 local-data/r5-cache 和 r5-cycles，摘要见 local-data/r5-corrected.log。

铺铜前确定性复核通过。AI 总状态 incomplete，缺外部供电和接地定义、负载及最终铜面等依据。这里只证明问题发现、核实、修正、再次独立检查和缺证拦截有效。没有原生 DRC 或制造结论。

## 回归

node --test runtime/mm/review-*.test.mjs runtime/mm/engineering-review.test.mjs runtime/mm/recipe-pcb-loop.test.mjs 共 30 项通过。受控测试覆盖五个角色隔离、证据匹配、保护网络、错误配置、缺证与重试。没有用模拟模型响应计入云端实测。
