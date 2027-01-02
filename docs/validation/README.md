# 可复现的工程验证

[下载 80 秒验证回放](https://github.com/BB-superman/MakerMind-JLCEDA/releases/download/evidence-fd070621/MakerMind-Verification.mp4) · [发布说明](https://github.com/BB-superman/MakerMind-JLCEDA/releases/tag/evidence-fd070621)

基线为 `fd070621`。桌面截图展示 STM32 需求讨论，以下两项来自独立命令行执行。

## MakerDeck Mini

在仓库根目录运行[三条验收命令](../../README.md)。正常结果为 74 个 PCB/BOM 位号一致、12 路输入一致。自检在内存中交换前两项，预期拦截 KEY1 错配。JSON 输出中第一路为 SW1.1 → KEY1 → U1.39 → GPIO 1。

[原始文件与参考答案](../../ACCEPTANCE.md) · [检查逻辑](../../scripts/check-makerdeck.mjs)

## 晨露 Air

在基线提交 `fd070621` 的全新副本中保留[固件配置与 src](https://github.com/BB-superman/MakerMind-JLCEDA/tree/fd070621ca86822979a44268112cf6b57a1d2ae9/resources/product-cases/dew/固件)，使用本机 PlatformIO 执行以下命令。

```sh
pio run -d resources/product-cases/dew/固件 -e meter
```

目标板为 esp32-c3-devkitm-1，平台 espressif32 6.13.0。此次构建生成 firmware.bin，RAM 为 26,564 / 327,680 字节，Flash 为 284,216 / 1,310,720 字节。工具链变化可能影响数值。

两项检查均未覆盖原生 DRC、实物烧录、硬件可靠性或完整 Agent 自动执行。
