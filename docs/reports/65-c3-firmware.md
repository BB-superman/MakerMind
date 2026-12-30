# M16.1 组合板固件编译

沿用转接板的 Arduino 源码生成器、温标切换逻辑和 PlatformIO，组合板目标改为 esp32-c3-devkitm-1，平台 espressif32 6.13.0。使用开发板编译配置匹配 MINI-1-N4 的目标芯片，仍待确认最终硬件启动、USB 和显示行为。无烧录或硬件操作。

输入为 c3-route-i2esT3 的 native-placement.json。对照原理图、PCB 与物理焊盘，U2 的 19、20、6 脚对应 GPIO5 SDA、GPIO6 SCL、GPIO3 UNIT。R3 接地确定 SHT30 地址 0x44。外接 128×64 SSD1306 采用建议地址 0x3C，可选 0x3D，板上只有 J1 接口。该映射只支持当前 C3 配方。

## 复用和许可

继续使用项目已有 Adafruit SHT31 Library 2.2.2、Adafruit SSD1306 2.5.18，传递依赖 Adafruit GFX Library 2.0.1、Adafruit BusIO 1.17.4。实际安装目录 LICENSE 显示前三项为 BSD，BusIO 为 MIT。通过 PlatformIO 注册表获取，仓库不提交编译缓存、库源码或二进制。分发前需随包附上相应许可和版权说明。工具环境为 PlatformIO Core 6.2.0、Arduino ESP32 3.20017.241212、RISC-V GCC 8.4.0+2021r2-patch5。

## 证据与限制

独立命令及应用内 compileClimate 两次编译均成功。后者工作目录 local-data/c3-fw-vSS4w0/firmware，日志 compile.log，RAM 14392 / 327680 字节，Flash 290916 / 1310720 字节，最终应用镜像 313920 字节。外部 Get-FileHash 与 65-c3-firmware.json 的 SHA-256 一致。镜像不含单独的引导程序与分区表。未通过制造检查的 PCB 仍为待复核。

任务管理器第四阶段执行编译。编译失败可继续复用原有路由，任务控制以替代工具验证。真实编译使用上一阶段已保存的原生工程回读，尚未验收安装版完整点击流程。结构装配未完成。
