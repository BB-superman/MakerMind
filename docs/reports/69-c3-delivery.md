# M19.1 C3 开发成果页与交付包

组合板聊天版本支持导出、定位 ZIP 和打开离线三维成果页。复用项目 STEP/STL、固件与审计，浏览器 WebGL 直接加载内嵌二进制 STL，绿色实体取自 CAD 板体尺寸，无元器件实体。使用 Windows 自带 tar.exe 打包，未新增运行时依赖。当前只交付内部开发副本，禁用生产文件。原生工程保留原有 EDA 元数据，外部分发仍需核实许可证和个人信息。

运行 node scripts/export-c3.mjs local-data/c3-route-xNgCNO local-data/c3-revision-aebbaf7e。V1 有 33 个文件，V2 有 32 个文件，包含 manifest.json。V2 未附独立原理图回读报告。包内保留原生工程、源码与应用镜像、四份 Adafruit 库许可、结构、BOM、检查证据、版本差异和说明。未包含缓存、实际报价、烧录结果或生产文件。未验证制造或整机可用性。交付审计在打包前生成，交付项仍标未验证。

本机 Edge 打开成果页，检查三维模型、旋转与滑块交互、15 条检查记录。修正自定义符号在 BOM 中的名称后重新生成两包，用 Python zipfile 独立解压读取全部文件，逐项比对 SHA-256、文件数与 BOM 行数，均匹配。23 项 C3 测试通过。Electron 安装版操作待统一验收。

|开发包|SHA-256|
|---|---|
|V1|711b18489d9e45eed74bba7fb93e491e03542a5e147da74f4b3a5f6a4779b2e4|
|V2|651eb4267890730672e20f1c69bb95d8892dfdcebc13f35c6a3e88ec460cd4ce|
