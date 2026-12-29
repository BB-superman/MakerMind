# 41 · 产品需求与工程记忆

Windows x64 / Node 24.24.0 / Electron / 嘉立创 EDA 专业版 4.1.140。源码 e959330c、5970220d、aff28a1e、7c7c1e7a、a67b25a。沿用工程库、原生聊天、审计、变更服务和 Node 标准库，无新增依赖。隔离构建采用工作区现有 ProseMirror 单实例别名，单独检出这些提交时需保留该配置。

## 实测

- scripts/check-requirements.cjs 使用独立工程副本。旧工程 V0，确认 0.96 寸 OLED，聊天修改 1.3 寸，恢复为 V3，V4 锁定 R1 位置后真实移动提案被拒。原件和副本指纹均为 ad30d490a6bdfa99523a715c9d677c56d8a2fb56ad605fe4bec97c462158bf59。见 local-data/m12-ui.log 和 m12-test-iisxCT 截图。
- Grok 4.5 原生首页生成 5V 到 2.5V 分压器，自动建立 V1，手动体检关联证据。见 local-data/isolated-EfnCe6 的 first-turn、generated-requirements、review-evidence 截图和 profile/reviews/d3cb17ed-7f56-45bf-9fc5-0d399cf9557e.json。该次 V1 混入回复风格，后续 a67b25a 修正并用原输入回归，未改写历史。
- 独立回读 local-data/cloud-read-FJHSfO/graph.json，原件前后 b92635dedbb7b70622acda7549ade39e028b3e037a0c6e5dd64cf273521ad5a8。R1、R2、TP1 共五个焊盘网络与原理图一致。R1/R2 名称分别回读为原理图 10k、PCB R0603。官方 Import Changes 仍失败，原因未定，另有 5V、GND 单引脚及原理图 DRC 警告。禁止生产发布。
- 需求存储重开、来源、历史、检查失效、确认边界、锁定、工具分发分别定向测试。最后一次工具相关 12 项通过。未逐项实机验证全部锁类型和新会话云端查询。冲突识别限部分中文表达，未确认的编辑预览重启后需重新提交。

## 测试包

dist/MakerMind-M12-Windows-x64.zip，385302014 字节，SHA-256 F717D36ECDDD5E5FC5F3469B81647E05F04DF469DEDE340770C1B3C6F3EC0070。已核对 exe、app.asar 和 Node。
