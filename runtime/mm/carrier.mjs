import {scoreLayout} from "./layout-score.mjs";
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
  const place={};
  const x=spec.key?.side==="left"?1200:400;
  spec.ports.forEach((port,i)=>{place[port.id]=[x,220+i*300,0]});
  if(spec.key){
    const mirror=v=>spec.key.side==="left"?1600-v:v;
    Object.assign(place,{SW1:[mirror(1350),550,0],R1:[mirror(850),160,0],
      C1:[mirror(1050),320,0],R2:[mirror(1050),160,0],J4:[mirror(1350),160,0]});
  }
  design.pcb={place};
  let score;
  const signal=AbortSignal.timeout(90000);
  const candidatePath=await service.buildSchematic(design,design.name,work,work,signal,async (resolved,geometry)=>{
    const headers=spec.ports.map(p=>geometry.footprints.find(f=>f.ref===p.id));
    resolved.pcb.tracks=headers[0].pads.map(({net})=>({
      net,layer:1,width:["3V3","GND"].includes(net)?20:10,
      points:headers.map(h=>h.pads.find(p=>p.net===net).boardAt)
    }));
    score=await scoreLayout(resolved,geometry,work,signal);
  });
  const notes=[
    "模块转接板原理图草稿，外部模块通过跳线连接，不按模块原生排针顺序直插。",
    "J1 由 QT Py USB 供电后的 3V3 输出供电。各四针接口依次为 3V3、SDA、SCL、GND。",
    ...spec.ports.map(p=>p.id+" "+p.module+" "+(p.role==="host"?"SDA GPIO"+p.sda+" / SCL GPIO"+p.scl:"目标地址 0x"+p.address.toString(16))),
    ...(spec.key?["J4.1 接 A1/GPIO3，J4.2 接地，低电平有效。"]:[]),
    "design.json 含四线总线候选，未写入 PCB。需核实跳线、上拉、供电余量、封装和方向，未通过制造检查。",
    score.status==="scored"?"lceda-layout-skill 总线候选评分 · "+score.metrics.total_lines+" 段，穿器件 "+score.metrics.component_passthrough_count+"，锐角折返 "+score.metrics.bends_acute_foldback_count:"未评分："+score.reason
  ];
  writeFileSync(join(work,"interfaces.json"),JSON.stringify({spec,notes,parts:design.parts.map(({id,pins})=>({id,pins}))},null,2));
  writeFileSync(join(work,"接线说明.txt"),notes.join("\r\n"));
  return {candidatePath,notes};
}
