# easyeda-copilot 来源说明

- 上游：<https://github.com/biosshot/easyeda-copilot>
- 固定提交：`86a3d434b981427174e0ef5d7b6eb68ad2961a98`
- 核验日期：2026-12-29
- 许可证：MIT，原文见同目录 `LICENSE`

M2 参考了上游 `checkpointer.ts` 的“恢复写入后必须回读验证”、`checkpoint-store.ts` 的元数据分页和按 ID 恢复、`checkpoint-scopes.ts` 的执行边界，以及 `checkpointer.test.ts` 的失败恢复回归场景。MakerMind 针对整个 `.eprj3` 副本目录重新设计为文件清单校验和 ChangeSet 事务，没有复制上游的 IndexedDB、扩展运行时、文档源码比较器或脚本执行代码。

M3 参考了上游 `mcp/src/operations/manager.ts` 和 `cancellation.ts` 的任务 ID、阶段、协作取消、等待分离、失败后显式重试和幂等重新应用。MakerMind 使用文件持久化任务、AbortSignal 边界检查、操作索引恢复和白名单审计，没有复制 MCP 桥或内存操作表。

具体取舍见 `docs/reuse-decisions/M2-检查点语义差异与多步变更.md` 与 `docs/reuse-decisions/M3-持久任务与审计.md`。
