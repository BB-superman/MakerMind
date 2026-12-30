import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";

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

export function composeCarrier(spec,recipe){
  const bus=recipe("i2c-sensor");
  const header=bus.parts.find(p=>p.id==="J1");
  const addresses=new Set();
  const parts=spec.ports.map(port=>{
    if(port.address!==undefined){
      if(addresses.has(port.address))throw Error("I²C 地址重复："+port.module);
      addresses.add(port.address);
    }
    if(port.voltage && port.voltage!==spec.voltage)throw Error("接口电压不兼容："+port.module);
    return {...structuredClone(header),id:port.id,value:port.module};
  });
  const blocks=[{title:"3V3 I2C MODULES",parts:parts.map(p=>p.id)}];
  if(spec.key){
    const host=spec.ports.find(p=>p.role==="host");
    if([host.sda,host.scl].includes(spec.key.gpio))throw Error("按键 GPIO 与 I²C 冲突");
    const button=recipe("button-debounce").parts;
    const output=button.find(p=>p.id==="J1");
    output.id="J4";
    output.value="GPIO"+spec.key.gpio;
    blocks.push({title:"ACTIVE LOW BUTTON",parts:button.map(p=>p.id)});
    parts.push(...button);
  }
  return {name:"ThermoCarrier",board:{width:1600,height:1100,layers:2},sheet:bus.sheet,powers:bus.powers,parts,blocks};
}

export async function buildCarrier(service,spec){
  const read=name=>JSON.parse(readFileSync(join(service.skillRoot(),"recipe",name+".json"),"utf8"));
  const design=composeCarrier(spec,read);
  const work=join(service.root,service.createId());
  mkdirSync(work,{recursive:true});
  const candidatePath=await service.buildSchematic(design,design.name,work,work,AbortSignal.timeout(90000));
  const notes=[
    "模块转接板原理图草稿，外部模块通过跳线连接，不按模块原生排针顺序直插。",
    "J1 由 QT Py USB 供电后的 3V3 输出供电。各四针接口依次为 3V3、SDA、SCL、GND。",
    ...spec.ports.map(p=>p.id+" "+p.module+" "+(p.role==="host"?"SDA GPIO"+p.sda+" / SCL GPIO"+p.scl:"目标地址 0x"+p.address.toString(16))),
    ...(spec.key?["J4.1 接 A1/GPIO3，J4.2 接地，低电平有效。"]:[]),
    "需核实模块地址跳线、板载上拉合阻、供电余量、实物封装及接口方向。未布线，未通过制造检查。"
  ];
  writeFileSync(join(work,"interfaces.json"),JSON.stringify({spec,notes,parts:design.parts.map(({id,pins})=>({id,pins}))},null,2));
  writeFileSync(join(work,"接线说明.txt"),notes.join("\r\n"));
  return {candidatePath,notes};
}
