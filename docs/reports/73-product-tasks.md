# M19.3 产品任务中心

任务列表单次遍历持久队列。全部立项会话的组合板任务独立显示，普通副本仍按当前工程 ChangeSet 过滤。进度来自五阶段任务记录，任务完成不开放制造资格。

继续和重试使用原任务 ID，由运行时查找原会话、计划、最近任务及基础版本。只讨论、忙碌、立项失效或已有候选时显示原因。原工程变更保留路径和 UUID 检查。

- node --test runtime/mm/c3-flow.test.mjs 通过 6 项，使用测试构建器及真实磁盘任务记录。
- desktop 下 vitest run --config config/vitest.config.ts MakerMindPanel.test.tsx 通过 4 项，使用 happy-dom 和替代 IPC。
- 安装版跨工程切换、长任务和重启联调待 M19.4。
