# R4 离线评价 V3 初版

evaluateBoard 沿用原有四阶段检查，在固定参考与同版摘要之上接入 11 维权重。services 使用最弱引脚对的剩余距离比例，适用但缺少限值时标为未知。等条件可行候选先比较服务脚指标，修复不可拉远已通过候选的任一受保护引脚对。完整回路需要匹配供电与返回引脚集合、铜对象、实际长度和连通证据。未提供时禁止以平面名称通过。仍不授予生产资格。

运行 node --test runtime/mm/evaluation-v3.test.mjs runtime/mm/board-evaluation.test.mjs runtime/mm/pcb-loop.test.mjs runtime/mm/route-offline.test.mjs，21 项通过。测试用路径证据仅验证接口，非真实工程成绩。距离余量尚非实际路径质量，铜面路径提取留待 R7。AI 复评在 R5、正式入口在 R9、跨板型校准在 R10。
