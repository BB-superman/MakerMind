import {emitCarrierFirmware} from "./carrier-firmware.mjs";
import {compareNative} from "./native-netdiff.mjs";

export function climateSpec(snapshot,displayAddress=0x3c){
  const {sch,pcb,check,placement}=snapshot;
  const diff=compareNative(sch,pcb,check);
  if(diff.parts.length||diff.pins.length)throw Error("原理图与 PCB 网表不一致");
  const parts=Object.fromEntries(Object.values(pcb.components).map(c=>[c.props.Designator,c]));
  if(parts.U2?.props.Name!=="ESP32-C3-MINI-1-N4"||parts.U1?.props.Name!=="SHT30-DIS-B2.5KS")
    throw Error("主控或传感器型号不匹配");
  function net(ref,num,expected){
    const pin=Object.values(parts[ref].pinInfoMap).find(p=>String(p.number)===String(num));
    const pad=placement.find(c=>c.ref===ref)?.pads.find(p=>String(p.num)===String(num));
    if(!pin?.net||pin.net!==pad?.net||(expected&&pin.net!==expected))throw Error(ref+"."+num+" 网络不匹配");
    return pin.net;
  }
  const host={};
  const hasKey=!!parts.SW3;
  for(const [number,gpio] of [[6,3],[19,5],[20,6]]){
    if(!hasKey&&number===6){
      const pin=Object.values(parts.U2.pinInfoMap).find(p=>String(p.number)==="6");
      const pad=placement.find(c=>c.ref==="U2")?.pads.find(p=>String(p.num)==="6");
      if(!pin||!pad||pin.net||pad.net)throw Error("未使用的 GPIO3 应悬空");
      continue;
    }
    const signal=net("U2",number);
    if(!["SDA","SCL","UNIT"].includes(signal)||Object.hasOwn(host,signal))throw Error("GPIO 映射冲突");
    host[signal]=gpio;
  }
  for(const [ref,nets] of Object.entries({J1:["3V3","SDA","SCL","GND"],U1:["SDA","ADDR",null,"SCL","3V3"],
    ...(hasKey?{SW3:["GND","GND","UNIT","UNIT"]}:{}),R3:["ADDR"]}))
    nets.forEach((name,i)=>{if(name)net(ref,i+1,name)});
  if(host.SDA==null||host.SCL==null||(hasKey&&host.UNIT==null))throw Error("缺少 GPIO 映射");
  const strap=net("R3",2);
  if(!["GND","3V3"].includes(strap))throw Error("SHT30 地址选择无效");
  if(![0x3c,0x3d].includes(displayAddress))throw Error("OLED 地址无效");
  return {ports:[{sda:host.SDA,scl:host.SCL},{address:strap==="GND"?0x44:0x45},
    {address:displayAddress}],key:hasKey?{gpio:host.UNIT,net:"UNIT"}:null};
}

export function emitClimateFirmware(work,snapshot,displayAddress){
  return emitCarrierFirmware(work,climateSpec(snapshot,displayAddress),
    {board:"esp32-c3-devkitm-1",platform:"espressif32@6.13.0"});
}

import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {homedir} from "node:os";
import {createHash} from "node:crypto";
import {existsSync,readFileSync,writeFileSync,copyFileSync} from "node:fs";
import {join} from "node:path";

export async function compileClimate(work,snapshot,displayAddress=0x3c){
  const root=join(work,"firmware");
  const state=emitClimateFirmware(work,snapshot,displayAddress);
  state.interfaces=climateSpec(snapshot,displayAddress);
  state.displaySource="外接 OLED 方案值，未实测";
  const local=join(homedir(),".platformio","penv",...(process.platform==="win32"?["Scripts","pio.exe"]:["bin","pio"]));
  const exe=existsSync(local)?local:"pio";
  const started=Date.now();
  let log="";
  try{
    const {stdout,stderr}=await promisify(execFile)(exe,["run","-e","thermometer","-j","4"],{
      cwd:root,windowsHide:true,timeout:360000,maxBuffer:8*1024*1024});
    log=stdout+"\n"+stderr;
    const bin=join(root,".pio","build","thermometer","firmware.bin");
    const bytes=readFileSync(bin);
    if(!bytes.length)throw Error("缺少固件内容");
    copyFileSync(bin,join(root,"firmware.bin"));
    state.artifact={file:"firmware.bin",bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")};
    state.compile="passed";
  }catch(e){
    state.compile=e.code==="ENOENT"&&e.syscall?.startsWith("spawn")?"unavailable":"failed";
    log+=[e.stdout,e.stderr,e.message].filter(Boolean).join("\n");
    state.reason=state.compile==="unavailable"?"未找到 PlatformIO":log.slice(-450);
  }
  state.durationMs=Date.now()-started;
  state.log="compile.log";
  writeFileSync(join(root,state.log),log);
  writeFileSync(join(root,"status.json"),JSON.stringify(state,null,2));
  return state;
}
