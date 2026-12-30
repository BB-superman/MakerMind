# M16 温湿度计载板固件
采用 PlatformIO 的 adafruit_qtpy_esp32c3 板定义。复用 Adafruit_SHT31 2.2.2 的温湿度联合测量接口和 Adafruit_SSD1306 2.5.18 的 128×64 I²C 显示接口，避免重写驱动。两者头文件声明 BSD，依赖各自的 BusIO、GFX 等库。仅在生成工程中声明依赖，未打包上游源码。若再分发库需按各项目许可保留声明。SHT30 实物兼容性、地址和屏幕控制器待核实。

- https://github.com/adafruit/Adafruit_SHT31
- https://github.com/adafruit/Adafruit_SSD1306
