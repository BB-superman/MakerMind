// External breakout boards connect via labelled carrier headers, not native module footprints.
export function carrierSpec(text){
  if(!/温湿度计|SHT30/i.test(text) || /SHT(?!30)\d|DHT\d|BME\d|AHT\d|STM32|RP2040|ESP32(?![- ]?C3)|无主控|裸片|裸芯片|LCD|TFT|墨水屏|5V供电/i.test(text))return;
  const screen=!/无屏|不要屏|无需显示|取消显示|不用\s*OLED/i.test(text);
  const key=/按键|按钮/.test(text)&&!/(取消|不要|移除|删除|无需).*(按键|按钮)/.test(text);
  const ports=[
    {id:"J1",module:"QT Py ESP32-C3",role:"host",sda:5,scl:6},
    {id:"J2",module:"SHT30-DIS breakout",address:/0x45/i.test(text)?0x45:0x44},
  ];
  if(screen)ports.push({id:"J3",module:"OLED 128x64 I2C",address:/0x3d/i.test(text)?0x3d:0x3c});
  return {ports,voltage:3.3,key:key?{gpio:3,activeLow:true,side:/右侧/.test(text)?"right":/左侧/.test(text)?"left":null}:null};
}

export function checkCarrierInterfaces(spec){
  const host=spec.ports.find(p=>p.role==="host");
  if(!host || host.sda===host.scl)throw Error("缺少独立的 SDA 和 SCL 引脚");
  if(spec.key && [host.sda,host.scl].includes(spec.key.gpio))throw Error("按键 GPIO 与 I²C 冲突");
  const addresses=new Set();
  for(const port of spec.ports){
    if(port.voltage!=null && port.voltage!==spec.voltage)throw Error("接口电压不兼容："+port.module);
    if(port===host)continue;
    if(!Number.isInteger(port.address)||port.address<8||port.address>119)throw Error("无效 I²C 地址："+port.module);
    if(addresses.has(port.address))throw Error("I²C 地址重复："+port.module);
    addresses.add(port.address);
  }
  return [spec.voltage+" V", "SDA GPIO"+host.sda, "SCL GPIO"+host.scl,
    ...spec.ports.filter(p=>p!==host).map(p=>p.module+" 0x"+p.address.toString(16)),
    ...(spec.key?["按键 GPIO"+spec.key.gpio]:[])].join(" · ");
}
