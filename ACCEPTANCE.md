# MakerMind · 跨域工程一致性检查｜PCB 网络与固件 GPIO 映射审查

[首页](README.md) · [宏键盘原始资料](resources/product-cases/deck) · [产品说明书](resources/product-cases/deck/文档/产品说明书.md) · [装配动画](resources/product-cases/deck/文档/装配动画.mp4)

**如果改了键盘的引脚，怎样在烧录前发现固件还在读旧位置？** 以 MakerDeck Mini 的六个机械按键和两个旋钮为例，让智能体解释它看到的连接，再用独立的只读脚本核对结论。

## 验收范围

MakerDeck Mini 是四层 PCB 宏键盘。复现时使用工程副本。没有桌面版时可直接从第 2 步开始。[验证记录与固件编译](docs/validation/README.md)

## 1　先让智能体给出可查的依据

在能读取本仓库的代码智能体中粘贴以下任务。也可以在 MakerMind 中打开[原生工程](resources/product-cases/deck/设计/键盘.eprj3)，按[对话指南](docs/guides/ai-chat.md)连接支持工具调用的模型。若模型只能访问当前图页，请补充 PCB 和固件源码，或让它标记无法核实的部分。

> 只读审查 resources/product-cases/deck。假设用户反馈「左上角按键和相邻按键行为互换」，先不要改文件。沿 SW1 和 SW2 的信号焊盘追到 U1，列出网络名、模组焊盘号、GPIO 名和固件数组下标，并标明每项依据。说明交换固件 pins 的前两项会造成什么后果，哪些现象还需要实物才能确认。不要把模组焊盘号当作 GPIO 编号。读不到的证据请明确标为未知。

<details>
<summary>展开核对答案与文件位置</summary>

| 起点 | PCB 网络 | 模组焊盘 | 符号引脚 | 固件 |
| --- | --- | --- | --- | --- |
| SW1.1 | KEY1 | U1.39 | IO1 | pins[0] = 1 |
| SW2.1 | KEY2 | U1.38 | IO2 | pins[1] = 2 |
| ENC1.D | ENC1P | U1.20 | IO12 | pins[6] = 12 |

[物料清单](resources/product-cases/deck/设计/物料清单.csv)将 U1 标为 ESP32-S3-WROOM-1-N8。[PCB 文件](resources/product-cases/deck/设计/键盘.eprj3/pcb/PCB1.epcb2)中的 PAD_NET 记录给出网络和焊盘，对应模组符号的 Pin Number 与 Pin Name 给出引脚名称。[固件入口](resources/product-cases/deck/固件/src/main.cpp)将同一位置的数组值传给数字输入读取逻辑。

交换前两项会互换这两个输入的逻辑索引。当前仓库的映射一致，单凭这一结果无法认定实物故障原因。还需核对按键安装位置、实际烧录版本、用户预设和实测输入电平。

</details>

## 2　离线复核并故意制造一次错误

在完整仓库根目录使用 Node.js 22 或更高版本运行。无需安装 npm 包、登录账号、连接模型或启动 EDA。脚本只读本地文件，不会运行样例里的二进制文件。

```sh
node scripts/check-makerdeck.mjs
node scripts/check-makerdeck.mjs --self-test
```

| 检查 | 预期结果 | 失败时先看 |
| --- | --- | --- |
| 位号核对 | PCB 与 BOM 均有 74 个唯一位号，集合相等 | 是否混用了不同版本的清单和工程 |
| 信号核对 | 6 路按键、2 路旋钮按压、4 路旋转信号均匹配 | 报错中的网络名、焊盘与数组下标 |
| 反例 | 内存中互换 GPIO 1 和 2，检查器捕获 KEY1 不匹配 | 若未拦截，自测以非零状态退出 |

执行 `node scripts/check-makerdeck.mjs --json` 可将 12 条映射交给智能体继续分析。反例仅验证检查器的识别能力。脚本针对当前样例的文件格式、模组和数组命名，不能直接替代其他工程的验证。

## 3　回到编辑器确认工程质量

使用嘉立创 EDA 专业版在副本中打开工程目录里的主文件，检查 SW1、SW2 和 U1，核对实铜走线并运行原生 DRC。记录工程版本、规则和实际返回的错误。没有返回结果时，保留「未验证」状态。

- [工作台操作与验证](docs/guides/verification.md) · [变更与恢复](docs/guides/recovery.md)
- [结构模型](resources/product-cases/deck/机械) · [固件配置](resources/product-cases/deck/固件/platformio.ini) · [检查器源码](scripts/check-makerdeck.mjs)

本页的离线结果只覆盖位号集合和输入映射。未据此验证铜线导通、器件参数、射频性能、固件烧录或量产可行性。智能体回答随模型和工具权限变化，需与工程记录逐项核对。
