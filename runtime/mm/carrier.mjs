import {finishCarrier} from "./carrier-native.mjs";
import {emitCarrierShell} from "./carrier-shell.mjs";
import {emitCarrierFirmware} from "./carrier-firmware.mjs";
import {routeBlank,scoreLayout} from "./layout-score.mjs";
import {localCandidate,improves} from "./placement.mjs";
import {copyFileSync,readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";

import {checkCarrierInterfaces} from "./carrier-spec.mjs";
export {carrierSpec} from "./carrier-spec.mjs";

export function composeCarrier(spec,recipe){
  const bus=recipe("i2c-sensor");
  const header=bus.parts.find(p=>p.id==="J1");
  checkCarrierInterfaces(spec);
  const parts=spec.ports.map(port=>{
    return {...structuredClone(header),id:port.id,value:port.module};
  });
  const blocks=[{title:"3V3 I2C MODULES",parts:parts.map(p=>p.id)}];
  if(spec.key){
    const button=recipe("button-debounce").parts;
    const output=button.find(p=>p.id==="J1");
    output.id="J4";
    output.value="GPIO"+spec.key.gpio;
    blocks.push({title:"ACTIVE LOW BUTTON",parts:button.map(p=>p.id)});
    parts.push(...button);
  }
  return {name:"ThermoCarrier",board:{width:1600,height:1100,layers:2},sheet:bus.sheet,powers:bus.powers,parts,blocks};
}

export async function checkBuiltPads(service,path,dir,signal){
  let report;
  try{
    const {stdout}=await service.runOfficialScript("padcheck.js",["--dir",path,"--json"],signal,true);
    const data=JSON.parse(stdout);
    if(!data.counts?.pads||!Array.isArray(data.errors)||!Array.isArray(data.warnings))throw Error("没有可核实的焊盘数据");
    report={...data,file:"pcb/PCB1.epcb2",status:data.errors.length?"failed":"checked",
      summary:data.counts.pads+" 个焊盘 · "+data.errors.length+" 错误 / "+data.warnings.length+" 警告"};
  }catch(error){
    if(signal?.aborted)throw error;
    report={status:"unavailable",summary:"焊盘未完成复核",reason:error.message};
  }
  writeFileSync(join(dir,"pad-check.json"),JSON.stringify(report,null,2));
  return report;
}

export async function buildCarrier(service,spec,cadWorker){
  const read=name=>JSON.parse(readFileSync(join(service.skillRoot(),"recipe",name+".json"),"utf8"));
  const design=composeCarrier(spec,read);
  const work=join(service.root,service.createId());
  mkdirSync(work,{recursive:true});
  const left=spec.key?.side==="left";
  const at=(x,y,rotation=0)=>[left?design.board.width-x:x,y,left?180-rotation:rotation];
  const place={};
  spec.ports.forEach((port,i)=>{place[port.id]=at(400,220+i*300)});
  if(spec.key)Object.assign(place,{SW1:at(1350,550,180),R1:at(850,160),
    C1:at(1050,320,180),R2:at(1050,160),J4:at(1350,160)});
  design.pcb={place};
  const options={carrier:true,locked:Object.fromEntries((spec.locks??[]).map(ref=>[ref,place[ref]]))};
  let score,route,placementNote;
  const signal=AbortSignal.timeout(90000);
  let candidatePath=await service.buildSchematic(design,design.name,work,work,signal,async (resolved,geometry)=>{
    route=await routeBlank(resolved,geometry,work,signal);
    if(route.complete){
      resolved.pcb.tracks=route.tracks;
      resolved.pcb.vias=route.vias;
    }else{
      const headers=spec.ports.map(p=>geometry.footprints.find(f=>f.ref===p.id));
      resolved.pcb.tracks=headers[0].pads.map(({net})=>({
        net,layer:1,width:["3V3","GND"].includes(net)?20:10,
        points:headers.map(h=>h.pads.find(p=>p.net===net).boardAt)
      }));
      if(spec.key)routeButton(resolved.pcb.tracks,geometry,left,design.board.width);
    }
    score=await scoreLayout(resolved,geometry,work,signal,undefined,options);
    if(score.evaluation?.feedback)throw Error("转接板补线后仍未通过："+score.evaluation.feedback);
    if(score.evaluation?.checks.locks===false)throw Error("转接板器件锁定位置无效");
    if(route.complete && score.status==="scored" && score.copper?.status==="checked"){
      const candidate=localCandidate(resolved,geometry,spec.locks);
      if(candidate){
        const choice=await comparePlacement(service,resolved,work,signal,candidate,score,options);
        placementNote=choice
          ?"布局优化 · "+candidate.moved.join("、")+" 位置已调整，评分 "+score.cost+" → "+choice.score.cost
          :"保留初始布局，候选未获采用，详见 placement.json";
        if(choice){
          resolved.pcb=choice.design.pcb;
          design.pcb.place=resolved.pcb.place;
          route=choice.route;
          score=choice.score;
        }
      }
    }
  });
  const native=await finishCarrier(service,work);
  if(native.status==="verified")candidatePath=join(work,"candidate.eprj3");
  const pads=await checkBuiltPads(service,candidatePath,work,AbortSignal.timeout(30000));
  const firmware=emitCarrierFirmware(work,spec);
  const shell=await emitCarrierShell(work,design,cadWorker,service.nodeExecutable);
  const notes=[
    ...(placementNote?[placementNote]:[]),
    route.complete?"按焊盘网络自动布线 · "+route.tracks.length+" 条路径，"+route.vias.length+" 个过孔，详见 routing-result.json":
      "自动布线未完成，使用转接板原有布线方案 · "+(route.reason||"详见 routing-result.json"),
    shell.generated?"enclosure 目录已生成底壳、上盖 STL 与 STEP，装配待核实。":"未生成外壳，请检查 CAD 运行环境。",
    ...shell.assumptions,
    "firmware 目录已生成 PlatformIO 源码，未编译、烧录或实测。",
    "模块转接板候选，外部模块通过跳线连接，不按模块原生排针顺序直插。",
    "J1 由 QT Py USB 供电后的 3V3 输出供电。各四针接口依次为 3V3、SDA、SCL、GND。",
    ...spec.ports.map(p=>p.id+" "+p.module+" "+(p.role==="host"?"SDA GPIO"+p.sda+" / SCL GPIO"+p.scl:"目标地址 0x"+p.address.toString(16))),
    ...(spec.key?["J4.1 接 A1/GPIO3，J4.2 接地，低电平有效。"]:[]),
    native.summary,
    "需核实跳线、上拉、供电余量、封装和方向，未通过制造检查。",
    "焊盘回读 · "+pads.summary,
    score.copper?.summary??"铜箔几何预检未执行",
    ...(score.evaluation?.blockers.length?["铺铜前候选仍需修复："+score.quality.blockers.join("、")]:[]),
    score.status==="scored"?"lceda-layout-skill 走线候选评分 · "+score.metrics.total_lines+" 段，穿器件 "+score.metrics.component_passthrough_count+"，锐角折返 "+score.metrics.bends_acute_foldback_count:"未评分："+score.reason
  ];
  writeFileSync(join(work,"interfaces.json"),JSON.stringify({spec,notes,parts:design.parts.map(({id,pins})=>({id,pins}))},null,2));
  writeFileSync(join(work,"接线说明.txt"),notes.join("\r\n"));
  return {candidatePath,notes,firmware,shell,native};
}

// Route from the official pad centers. Reflect the module group for a left-side key.
function routeButton(tracks,geometry,left,width){
  const point=(x,y)=>[left?width-x:x,y];
  const pads=(ref,net)=>geometry.footprints.find(f=>f.ref===ref).pads
    .filter(p=>p.net===net).map(p=>p.boardAt).sort((a,b)=>a[1]-b[1]);
  const pad=(ref,net)=>pads(ref,net)[0];
  const trace=(net,...points)=>tracks.push({net,layer:1,width:["3V3","GND"].includes(net)?16:10,points});
  const [keyTop,keyBottom]=pads("SW1","BTN");
  const [groundTop,groundBottom]=pads("SW1","GND");
  const cap=pad("C1","BTN"),rc=pad("R2","BTN"),pull=pad("R1","3V3");
  trace("3V3",pad("J1","3V3"),point(250,140),point(310,80),[pull[0]+(left?80:-80),80],pull);
  trace("BTN",pad("R1","BTN"),rc,[rc[0],220],[cap[0],220+Math.abs(cap[0]-rc[0])],cap,
    [cap[0],keyTop[1]-60],point(1129,keyTop[1]),keyTop,keyBottom);
  trace("BTN_OUT",pad("R2","BTN_OUT"),pad("J4","BTN_OUT"));
  trace("GND",pad("J1","GND"),point(750,220),point(850,320),pad("C1","GND"),
    point(1031,680),point(1091,740),point(1390,740),point(1450,680),groundBottom,groundTop,
    point(1450,260),point(1400,210),pad("J4","GND"));
}

async function comparePlacement(service,baseline,work,signal,candidate,original,options){
  const dir=join(work,"placement-trial");
  mkdirSync(dir);
  const record={candidate,original:{cost:original.cost,vias:baseline.pcb.vias.length},selected:false};
  const save=()=>writeFileSync(join(work,"placement.json"),JSON.stringify(record,null,2));
  const design=structuredClone(baseline);
  design.pcb={...design.pcb,place:candidate.place,tracks:[],vias:[]};
  let score,route;
  try{
    const skeleton=join(dir,"skeleton.json");
    writeFileSync(skeleton,JSON.stringify(design));
    const {stdout}=await service.runOfficialScript("build.js",
      ["--design",skeleton,"--dir",join(dir,"geometry-only"),"--geometry"],signal);
    const geometry=JSON.parse(stdout);
    route=await routeBlank(design,geometry,dir,signal);
    if(!route.complete){
      record.reason=route.reason||"unrouted";
      save();
      return;
    }
    design.pcb.tracks=route.tracks;
    design.pcb.vias=route.vias;
    score=await scoreLayout(design,geometry,dir,signal,undefined,options);
    record.trial={cost:score.cost,vias:route.vias.length,status:score.status};
    if(!score.evaluation||score.evaluation.fingerprint!==original.evaluation?.fingerprint||score.evaluation.blockers.length){
      record.reason=score.evaluation?.feedback||"候选约束不一致或铺铜前门槛未通过";
      save();
      return;
    }
    if(!improves({...original,vias:baseline.pcb.vias.length},{...score,vias:route.vias.length})){
      save();
      return;
    }
    const input=join(dir,"design.json"),out=join(dir,"trial.eprj3"),report=join(dir,"build-report.json");
    writeFileSync(input,JSON.stringify(design));
    await service.runOfficialScript("build.js",["--design",input,"--dir",out,"--report",report,"--quiet"],signal);
    const built=JSON.parse(readFileSync(report,"utf8"));
    const pads=await checkBuiltPads(service,out,dir,signal);
    record.verified={errors:built.drc.errors,rats:built.pcb.rats,match:built.netcheck.match,pads:pads.summary};
    if(built.drc.errors!==0||built.pcb.rats!==0||!built.netcheck.match||pads.status!=="checked"){
      save();
      return;
    }
  }catch(error){
    if(signal.aborted)throw error;
    record.reason=error.message;
    save();
    return;
  }
  for(const name of ["skeleton.json","routing-input.json","routing-result.json","layout-board.json","layout-score.json","board-quality.json","copper-check.json","evaluation-v2.json"]){
    copyFileSync(join(dir,name),join(work,name));
  }
  record.selected=true;
  save();
  return {design,route,score:{...score,report:join(work,"layout-score.json")}};
}
