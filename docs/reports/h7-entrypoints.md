# H7 PCB Skill 接入与遗留项

固定 H3 集合中 23 个策略族、297 个 PCB 实施单元、307 条来源记录已映射到 profiles/pcb.json 和 provenance/pcb.json。实施结论、冲突与验证方法来自 h3-matrix.json。尚无逐策略实板收益证明。保留 0.60.0-preview.1。

| 正式入口 | 调用路径 | 限制 |
|---|---|---|
| 首页 | referencePrompt → hardwareSkillPrompt | 按任务加载预览资料 |
| 工程聊天 | gateway → hardwareSkillPrompt | 工具返回后保留只读约束 |
| 温湿度计 | buildC3Placement → runC3Candidate → runPcbLoop → checkedC3Route | 历史初始板框与机械锚点保留，USB 和槽孔缺证不放行 |
| 通用许愿 | wish → runRecipePcb → runPcbLoop | 官方显式写入器不接收地铜，交接 native-rebuild.json |
| 转接板 | buildCarrier → runRecipePcb | 外接接口保留，禁止逐脚地线回退 |
| 检查台 | ReviewService.run → reviewPcb → evaluateBoard | 只有 mil 位姿和端点时显示待证 |
| 版本对比 | MutationService.diff → compareSnapshots → comparePcb | 缺少同版几何时仅展示可观测差异 |

预览债务仍包括同层分割地、特殊封装、非矩形板、多层铜形、差分同步规划、真实工艺参数和原生回读。同版最终 DRC、独立铜形、原件摘要、真实云端模式均须单独验收。旧 LED 测试依赖逐脚 GND，待专项更新。H7 开发仅运行合成几何与接口测试，未启动嘉立创。
