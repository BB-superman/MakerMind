# H7 接口与证据范围

runtime/mm/design-loop.mjs 保留九个入口。resolveStrategies 和 buildDesignConstraints 提供策略及约束，pcbReference 将版本、局部焊盘几何、网络、板框上限、工艺、锁定、预算纳入比较摘要。generateCandidates 对毫米输入执行四类搜索。evaluateCandidate 通过 evaluateBoard 测量后评分。compareCandidates 拒绝跨阶段、跨约束和跨适用范围比较。

diagnoseFailures 关联问题与修复动作。repairCandidate 保留旧异步调用，runPcbLoop 使用同步 repairOffline 处理几何候选。exportStrategyEvidence 保存候选摘要、问题及比较差异。verifyNativeBoard 需要保存、关闭、原始摘要、位姿摘要及重开后的核对，合成接口测试只证明拒绝缺证，真实重开尚待专项。

九个导出与测试清单见 h7-results.json，复跑使用 node scripts/verify-h7.mjs。测试保留工作树输入摘要，model.mjs 另有既存未提交修改。
