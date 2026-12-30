import {hardwareSkillPrompt} from './skills.mjs'
// Source revisions and reuse limits: docs/reports/46-circuit-reuse.md
export function circuitReferences(text) {
  const refs=[];
  if (/分压器|分压电路|(?:降到|降至).*ADC|ADC.*(?:分压|衰减)/i.test(text))
    refs.push("PySpice voltage-divider.cir（fe08718d）｜复用官方 divider，R1 从输入接到采样点，R2 从采样点接地，TP1 测中点。按目标比例选值，核对 ADC 输入阻抗，不用于供电。");
  if (/RC.*低通|低通.*RC|(?:过滤|滤除|抑制).*高频噪声/i.test(text))
    refs.push("PySpice low-pass-rc-filter.py（fe08718d）｜复用官方 rc-lowpass，输入串联 R1，输出通过 C1 接地，输入输出共地。根据带宽选值。");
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
  const circuit=refs.length ? "优先复用已核对的参考电路。以下是备选依据，不能替换用户指定器件或视为用户已确认。只引用匹配型号的电路，说明来源与待核实差异。\n"+refs.join("\n") : "";
  return [circuit,hardwareSkillPrompt(text,{wish:refs.length>0})].filter(Boolean).join("\n")
}

// Compare the official recipe after applying network aliases.
export function checkReferenceCircuit(recipe, parts) {
  if (recipe !== "divider" && recipe !== "rc-lowpass") return;
  const pins = Object.fromEntries(parts.map(p => [p.id, p.pins]));
  const input = pins.R1?.[1], output = pins.R1?.[2];
  const branch = recipe === "divider" ? pins.R2 : pins.C1;
  const ground = branch?.[2];
  const portsMatch = recipe === "divider"
    ? pins.TP1?.[1] === output
    : pins.J1?.[1] === input && pins.J2?.[1] === output &&
      pins.J1?.[2] === ground && pins.J2?.[2] === ground;
  const nodes = [input, output, ground];
  if (!nodes.every(Boolean) || new Set(nodes).size !== 3 || branch?.[1] !== output || !portsMatch)
    throw Error(recipe + " 与 PySpice 参考电路连接不符，请核对输入、输出和公共地的网络映射");
}
