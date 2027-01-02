# 快速开始

**只想复现结果**　克隆仓库，在根目录执行以下命令。需要 Node.js 22 或更新版本。

```sh
node scripts/check-makerdeck.mjs
node scripts/check-makerdeck.mjs --self-test
```

应看到 74 个位号、12 路输入一致，随后看到拦截引脚互换的提示。[对照原始数据](../ACCEPTANCE.md)

**已有桌面开发版**　先[核对运行条件](INSTALL.md)，再按下列步骤操作。

1. 在嘉立创 EDA 专业版打开有权限的工程副本，确认 MakerMind 的工程名和目标窗口一致。
2. [连接模型](guides/models.md)，分别测试对话和工具调用。连接失败时先检查服务是否运行。
3. [打开图页](guides/first-project.md)，选择[只讨论](guides/ai-chat.md)，要求列出某条网络的器件位号与焊盘。
4. 对照图纸逐项确认。无法读取时记录缺失的文件或权限。需要修改时先保存版本，再[复核变更](guides/verification.md)。

[外部工具](integrations/README.md) · [工程阶段](workflows/README.md)
