# MakerMind · 工程图册

[首页](../README.md) · [离线验收](../ACCEPTANCE.md) · [使用指南](README.md)

## 同一件产品，三种视角

先看外壳上的操作位置，再找主板上的对应器件，最后沿装配图检查它们之间的距离。以下为两套样例工程的渲染图，点击图片可放大。

| MakerDeck Mini · 宏键盘 | 晨露 Air · 桌面时钟 |
| --- | --- |
| ![六枚按键与双旋钮](assets/showcase/deck.jpg) | ![时钟屏幕与支架](assets/showcase/dew.jpg) |
| ![双编码器与六个按键位](assets/showcase/deck-board.jpg) | ![主板与屏幕连接位置](assets/showcase/dew-board.jpg) |
| ![键帽、面板、主板与底壳](assets/showcase/deck-assembly.jpg) | ![屏幕、支架、主板与外壳](assets/showcase/dew-assembly.jpg) |

**宏键盘**　从左上角按键开始，沿 KEY1 追到主控第 39 号焊盘，再对照固件中的 GPIO 1。[查看验收步骤](../ACCEPTANCE.md) · [观看装配动画](../resources/product-cases/deck/文档/装配动画.mp4)

**晨露 Air**　先核对屏幕开窗与固定位置，再检查接插件周围的空间。效果图不能证明接线、电池保护或提醒功能已通过实测。

## 竞赛工作流

![竞赛分析与阶段确认](assets/showcase/workflow.png)

画面截自《新版工作流》交互原型，使用模拟项目。左侧列出从赛题分析到答辩的任务，右侧展示当前阶段的确认内容。发现需求遗漏时，可先退回修改，再继续选型和设计。

[开始使用](QUICKSTART.md) · [核对工程变更](guides/verification.md)
