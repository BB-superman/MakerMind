import {carrierReport} from "./carrier-report.mjs";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {dirname,join,basename} from "node:path";

const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
function snapshot(result,spec){
  const dir=dirname(result.candidatePath);
  const design=JSON.parse(readFileSync(join(dir,"design.json"),"utf8"));
  return {ports:spec.ports,parts:design.parts.map(({id,value,pins})=>({id,value,pins})),
    board:design.board,place:design.pcb.place,tracks:design.pcb.tracks,vias:design.pcb.vias??[],groundPour:result.native?.status==="verified",
    openings:result.shell.openings,pins:result.firmware.pins};
}
export function createRevision(result,spec,definition,text,previous){
  const dir=dirname(result.candidatePath),current=snapshot(result,spec);
  const locks=new Set(previous?.locks||[]);
  for(const segment of text.split(/[。；\n]/)){
    if(!/锁定|保持|禁止修改|不动/.test(segment))continue;
    if(/屏幕|显示屏|OLED/i.test(segment))locks.add("J3");
    if(/USB|主控/i.test(segment))locks.add("J1");
  }
  const diff=[],conflicts=[];
  const report=JSON.parse(readFileSync(join(dir,"build-report.json"),"utf8"));
  if(report.drc?.errors>0||report.pcb?.rats>0)conflicts.push("本地 PCB 存在错误或飞线");
  if(report.netcheck?.match===false||report.erc?.errors?.length)conflicts.push("原理图或网表检查异常");
  if(result.native?.status==="failed")conflicts.push(result.native.summary);
  const padPath=join(dir,"pad-check.json");
  if(existsSync(padPath)){
    const pads=JSON.parse(readFileSync(padPath,"utf8"));
    if(pads.status==="failed")conflicts.push("焊盘回读："+pads.summary);
  }
  const copperPath=join(dir,"copper-check.json");
  if(existsSync(copperPath)){
    const check=JSON.parse(readFileSync(copperPath,"utf8"));
    if(check.status==="failed")conflicts.push(check.summary);
  }
  if(previous){
    const old=previous.snapshot;
    for(const [key,label] of Object.entries({ports:"模块及地址",parts:"原理图器件和连接",board:"板框",place:"PCB 布局",tracks:"PCB 走线",vias:"PCB 过孔",groundPour:"顶层 GND 铺铜",openings:"上盖开孔",pins:"固件引脚"})){
      if(changed(old[key],current[key]))diff.push(label);
    }
    for(const ref of locks){
      const port=v=>[v.ports.find(p=>p.id===ref),v.place[ref]];
      if(changed(port(old),port(current)))conflicts.push(ref+" 接口或位置发生变化");
    }
  }
  const revision={id:basename(dir),base:previous?.id,version:definition.version,planId:definition.planId,
    candidatePath:result.candidatePath,locks:[...locks],diff,conflicts,snapshot:current,
    status:previous?"candidate":conflicts.length?"rejected":"accepted"};
  writeFileSync(join(dir,"revision.json"),JSON.stringify(revision,null,2));
  carrierReport(revision,text);
  return revision;
}

export function decideRevision(history,id,action){
  const candidate=history.versions.find(v=>v.id===id);
  if(!candidate||candidate.status!=="candidate"||candidate.base!==history.current)throw Error("请刷新候选版本");
  if(action==="accept"){
    if(candidate.conflicts.length)throw Error(candidate.conflicts.join("，"));
    candidate.status="accepted";
    history.current=id;
  }else if(action==="discard")candidate.status="discarded";
  else throw Error("未知版本操作");
  return history;
}
export function revisionEvidence(v){
  const dir=dirname(v.candidatePath);
  try{
    const report=JSON.parse(readFileSync(join(dir,"verification.json"),"utf8"));
    if(report.id!==v.id||report.version!==v.version)throw Error("版本不匹配");
    return {planId:v.planId,checks:report.checks.map(([title,value,file])=>[title,
      file&&!existsSync(join(dir,file))?"证据文件缺失":String(value)]),report:existsSync(join(dir,"index.html"))};
  }catch{return {planId:v.planId,checks:[["检查记录","缺失或版本不匹配"]],report:false}}
}
export function revisionView(history){
  if(!history)return;
  const active=history.versions.find(v=>v.id===history.current);
  const pending=history.versions.find(v=>v.status==="candidate");
  return {evidence:revisionEvidence(active),current:active.version,currentId:active.id,pending:pending&&{
    evidence:revisionEvidence(pending),id:pending.id,version:pending.version,diff:pending.diff,conflicts:pending.conflicts}};
}
