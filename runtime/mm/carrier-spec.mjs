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
