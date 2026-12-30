import {parseRequest,passiveResponse} from "./simulation.mjs";

export function recommendBench(recipe, parts, wish, inputVoltage) {
  if (!["divider","rc-lowpass"].includes(recipe)) return;
  const {ports}=passivePorts(wish);
  const conditions = "源内阻 "+(ports.rs??"0")+"Ω、"+(ports.rl?"负载 "+ports.rl+"Ω":"高阻负载");
  const value = id => {
    const raw = parts.find(p=>p.id===id)?.value;
    if (!raw) throw Error("缺少实际器件值 "+id);
    return raw.replace(/[ΩF]$/,"").replace("μ","µ");
  };
  if (recipe==="divider") {
    const volts = [...wish.matchAll(/(\d+(?:\.\d+)?)\s*(?:V|伏)/gi)].map(m=>Number(m[1]));
    const vin = inputVoltage ?? volts[0] ?? 5;
    const request = parseRequest({analysis:"divider-dc",...ports,vin,r1:value("R1"),r2:value("R2")});
    const output = request.vin*passiveResponse(request).gain;
    const target = wish.match(/(\d+(?:\.\d+)?)\s*(?:V|伏)\s*(?:信号|输入)?\s*(?:降到|降至|转为|转成|分压到|分压至)\s*(\d+(?:\.\d+)?)\s*(?:V|伏)/i);
    if (target && (request.vin!==Number(target[1]) || Math.abs(output-Number(target[2]))>1e-6))
      throw Error("分压方案与输入输出目标不符，请调整上下臂阻值或说明无法匹配");
    return {request,text:"分压器 R1="+request.r1+"Ω、R2="+request.r2+"Ω，按"+conditions+"估算 "+request.vin+"V → "+Number(output.toPrecision(6))+"V。需核对 ADC 采样阻抗，不能作电源。"};
  }
  const {r,c}=parseRequest({analysis:"rc-lowpass-ac",r:value("R1"),c:value("C1")});
  const {cutoff:frequency,gain}=passiveResponse(parseRequest({analysis:"rc-lowpass-ac",r,c,...ports}));
  const request=parseRequest({analysis:"rc-lowpass-ac",r,c,frequency,...ports});
  return {request,text:"RC 低通 R1="+r+"Ω、C1="+value("C1")+"F，按"+conditions+"估算，直流增益 "+Number(gain.toPrecision(6))+"，预计截止频率 "+Number(frequency.toPrecision(6))+" Hz。需核对信号带宽。"};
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

// Keep source and load separate from the actual BOM, including during plan recovery.
export function passivePorts(text) {
  const ports={};
  const components=text.replace(/(信号源内阻|源内阻|源电阻|负载电阻|负载阻抗|ADC\s*输入阻抗|负载)\s*(?:为|是|=|约为|[:：])?\s*(\d+(?:\.\d+)?)\s*([kKM]?)\s*(?:Ω|欧姆|欧|ohms?)/gi,
    (_,label,value,unit)=>{
      const key=label.includes("源")?"rs":"rl";
      const scale={k:1000,K:1000,M:1e6,m:0.001}[unit]??1;
      ports[key]=Number(value)*scale;
      return " ";
    });
  return {ports,components};
}
