// Source revisions and reuse limits: docs/reports/46-circuit-reuse.md
export function circuitReferences(text) {
  const refs=[];
  const thermometer=/温湿度计/i.test(text);
  const sensor=/SHT30(?![0-9])/i.test(text) || (thermometer && !/SHT\d|AHT\d|DHT\d|BME\d|HDC\d/i.test(text));
  if (sensor)
    refs.push("LOLIN SHT30 Shield v2.1.0（仅 SHT30-DIS）｜3.3 V，5 脚 VDD 旁 100 nF，8 脚 VSS、7 脚 R 和焊盘接地；1 脚 SDA、4 脚 SCL 各经 4.7 kΩ 可选上拉；2 脚 ADDR 接地为 0x44、接 VDD 为 0x45，不可悬空，6 脚 NRST 上拉。核对实际封装及地址。");
  if ((/OLED/i.test(text) || thermometer) && !/无屏|不要屏|无需显示|取消显示|墨水屏|LCD|TFT|不用 OLED/i.test(text))
    refs.push("Adafruit 0.96 英寸 128×64 OLED STEMMA QT（51ef8e24）｜外侧 SDA、SCL 各有 10 kΩ 上拉到 VCC。核对实际模块电压、地址与并联上拉，不能按裸屏接线。");
  if (/ESP32[- ]?C3/i.test(text) || (thermometer && !/STM32|ESP32|RP2040|无主控/i.test(text)))
    refs.push("Adafruit QT Py ESP32-C3（8618fb52）｜仅该板 SDA 为 GPIO5、SCL 为 GPIO6。换板需按对应原理图重新映射。");
  return refs;
}

export function referencePrompt(text) {
  const refs=circuitReferences(text);
  return refs.length ? "优先复用已核对的参考电路。以下是备选依据，不能替换用户指定器件或视为用户已确认。只引用匹配型号的电路，说明来源与待核实差异。\n"+refs.join("\n") : "";
}
