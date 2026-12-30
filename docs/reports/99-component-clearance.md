# M16.1 温湿度计顶面器件与外壳干涉检查

复用原有 Replicad 1.2.2 和 OpenCascade 1.2.1。原生回读提供位号、摆放、朝向、型号、商城料号、模型标题和变换。部分模型标题没有高度，公开模型接口也未取得对应网格。核对厂家规格书后，按完整型号及商城料号同时匹配尺寸上界。缺少确切尺寸时保留未知。未增加第三方依赖，交付包不附带厂家规格书或第三方网格。

## 尺寸依据

下表单位为 mm。来源为立创商城对应料号的厂家规格书，页码按 PDF 文件顺序。尺寸仅用于干涉初筛，不包含焊料、装配误差或按键行程。

| 料号与型号 | PDF 页码 | 包络宽、深、高 |
| --- | --- | --- |
| [C51048199 FRR0603F4701TS](https://datasheet.lcsc.com/datasheet/pdf/ddc8294ddd3e55f747077d03fb24e93c.pdf) | 3 | 1.70 × 0.90 × 0.55 |
| [C25804 0603WAF1002T5E](https://datasheet.lcsc.com/datasheet/pdf/0a975aaa49b7c97f38a963127be4a823.pdf) | 4 | 1.70 × 0.90 × 0.55 |
| [C123727 ERJ3EKF5101V](https://datasheet.lcsc.com/datasheet/pdf/47ebf4aa5db5afee405b56f4032f8bf2.pdf) | 2 | 1.75 × 0.95 × 0.55 |
| [C103419 RTT03220JTP](https://datasheet.lcsc.com/datasheet/pdf/f561434f78d3b0bc4bb578492d55b729.pdf) | 5 | 1.70 × 0.90 × 0.55 |
| [C51118 AP2112K-3.3TRG1](https://datasheet.lcsc.com/datasheet/pdf/5b29baebdc4332b382a530ff21092301.pdf) | 14 | 3.10 × 3.00 × 1.40，保守取 K 和 J 的上界之和 |
| [C2838502 ESP32-C3-MINI-1-N4](https://datasheet.lcsc.com/datasheet/pdf/b85cefb63b123fbd56d526684b37c21f.pdf) | 33 | 13.35 × 16.75 × 2.55，板上中心按模型偏移 106.89 mil 修正 |
| [C165948 TYPE-C-31-M-12](https://datasheet.lcsc.com/datasheet/pdf/9e56b777c022540fcce7c7f67825f55e.pdf) | 1 | 仅用板面上方 3.26 加一般公差 0.10，未核对屏蔽脚与插头空间 |

## 实测

取 `local-data/c3-route-i40hoS` 真实回读，在独立目录 `local-data/c3-shell-99-kFvAld` 生成外壳，重开上下壳 STEP 后逐器件求相交体积。27 个位号中 7 个读取模型标题，16 个补充厂家尺寸，合计 23 个有高度。22 个顶面器件的包络均未检出达到 0.001 mm³ 的上下壳交叠。交付页与 CAD 检查使用同一组包络。

负例 `local-data/c3-shell-99-negative-vxDr7d` 只将 CAD 测试副本中 U2 的中心移到 y=21 mm，下壳交叠 61.2765 mm³，检查失败，原工程未改动。执行 `node --test runtime/mm/c3-shell.test.mjs runtime/mm/c3-audit.test.mjs` 通过 10 项。

J1 和 SW1～SW3 仍缺确切高度，J2 仅核对高度。7 个模型标题尺寸属于标称值。底面、焊点、连接器插拔、外接屏、紧固与实物装配未验证，整机装配继续保留未验证状态。
