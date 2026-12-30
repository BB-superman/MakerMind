import {parseRequest} from "./simulation.mjs";

export function recommendBench(recipe, parts, wish, inputVoltage) {
  if (!["divider","rc-lowpass"].includes(recipe)) return;
  const value = id => {
    const raw = parts.find(p=>p.id===id)?.value;
    if (!raw) throw Error("缺少实际器件值 "+id);
    return raw.replace(/[ΩF]$/,"").replace("μ","µ");
  };
  if (recipe==="divider") {
    const volts = [...wish.matchAll(/(\d+(?:\.\d+)?)\s*(?:V|伏)/gi)].map(m=>Number(m[1]));
    const vin = inputVoltage ?? volts[0] ?? 5;
    const request = parseRequest({analysis:"divider-dc",vin,r1:value("R1"),r2:value("R2")});
    const output = request.vin*request.r2/(request.r1+request.r2);
    const target = wish.match(/(\d+(?:\.\d+)?)\s*(?:V|伏)\s*(?:降到|降至|转为|转成|分压到|分压至)\s*(\d+(?:\.\d+)?)\s*(?:V|伏)/i);
    if (target && (request.vin!==Number(target[1]) || Math.abs(output-Number(target[2]))>1e-6))
      throw Error("分压方案与输入输出目标不符，请调整上下臂阻值或说明无法匹配");
    return {request,text:"分压器 R1="+request.r1+"Ω、R2="+request.r2+"Ω，按高阻负载估算 "+request.vin+"V → "+Number(output.toPrecision(6))+"V。需核对 ADC 采样阻抗，不能作电源。"};
  }
  const {r,c}=parseRequest({analysis:"rc-lowpass-ac",r:value("R1"),c:value("C1")});
  const frequency=1/(2*Math.PI*r*c);
  const request=parseRequest({analysis:"rc-lowpass-ac",r,c,frequency});
  return {request,text:"RC 低通 R1="+r+"Ω、C1="+value("C1")+"F，假设低阻信号源、高阻输入，预计截止频率 "+Number(frequency.toPrecision(6))+" Hz。需核对信号带宽。"};
}

export function basis(items, includeAll = false) {
  return JSON.stringify(items.filter(i=>i.confirmed && !i.benchRequest &&
    (includeAll || !i.domains || i.domains.includes("selection"))).map(i=>[i.id,i.text,i.lock]));
}

// Classify the intended analysis only. Component values come from the approved recipe.
export function signalGoal(text) {
  if (/温湿度计|整机|固件|ESP32|STM32|单片机|电机驱动/i.test(text)) return;
  if (/(?:降到|降至|分压到|分压至).*ADC|ADC.*(?:分压|衰减|降到|降至)/i.test(text)) return "divider";
  if (/(?:过滤|滤除|抑制).*高频噪声/.test(text)) return "lowpass";
}
