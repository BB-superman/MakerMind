# 晨露 Air · 环境终端的电子与机械协同设计

![屏幕、支架与主板装配关系](../assets/showcase/dew-assembly.jpg)

本案例固定使用 `fd070621` 的设计与固件，避免将不同修订的机械尺寸和测试数据混用。

**目标与约束**　核对 112 × 82 × 34.4 mm 外壳与主板、屏幕、按键的位置。对照[电路资料](https://github.com/BB-superman/MakerMind-JLCEDA/blob/fd070621ca86822979a44268112cf6b57a1d2ae9/resources/product-cases/dew/文档/电路验证/读图说明.md)检查接口朝向和接线空间。

**智能体任务**　要求智能体根据装配资料列出开窗、固定点、活动间隙和缺失尺寸，并引用来源。装配结论由工程师复核，尚无完整的自动装配验收记录。

**为什么先试印一颗按键？**　先打印小键和前盖，观察按压、回弹与侧壁摩擦。确认打印方向及配合间隙后，再按[七件打印与试装步骤](https://github.com/BB-superman/MakerMind-JLCEDA/blob/fd070621ca86822979a44268112cf6b57a1d2ae9/resources/product-cases/dew/文档/结构验证/装配与打印.md)组装，复查屏幕遮挡和接插件空间。

**结果**　[固件编译](../validation/README.md)已验证。渲染和编译无法证明实物装配、电池保护或提醒功能通过。

[工程文件](../../resources/product-cases/dew) · [装配检查数据](https://github.com/BB-superman/MakerMind-JLCEDA/blob/fd070621ca86822979a44268112cf6b57a1d2ae9/resources/product-cases/dew/文档/结构验证/装配检查.json)
