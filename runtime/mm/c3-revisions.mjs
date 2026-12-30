import {recordAudit} from "./c3-audit.mjs";
import {readFileSync,writeFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {createHash} from "node:crypto";

export const currentBoard=s=>s.climateHistory?.versions.find(v=>v.id===s.climateHistory.current);
export const pendingBoard=s=>s.climateHistory?.versions.find(v=>v.status==="candidate");

export function boardLocks(text,previous){
  const locks=new Set(previous?.locks);
  for(const clause of text.split(/[。；，,\n]/)){
    if(!/锁定|保持|不动|禁止修改|固定/.test(clause))continue;
    if(/屏|OLED|J1\b/i.test(clause))locks.add("J1");
    if(/USB|Type-C|J2\b/i.test(clause))locks.add("J2");
    for(const ref of clause.match(/\b(?:SW|[UCRJ])\d+\b/gi)??[])locks.add(ref.toUpperCase());
  }
  return [...locks];
}

export function boardSnapshot(result){
  const dir=dirname(result.candidatePath);
  const read=file=>JSON.parse(readFileSync(join(dir,file),"utf8"));
  const design=read("design.json"),native=read("native-placement.json"),review=read("route-review.json");
  const hash=file=>createHash("sha256").update(readFileSync(join(dir,file))).digest("hex");
  return {
    parts:Object.fromEntries(design.parts.map(({id,ic,lcsc,value,pins})=>
      [id,{ic,value,pins,...(lcsc&&/^[RC]\d+$/.test(id)?{lcsc}:{})}])),
    poses:Object.fromEntries(native.placement.map(c=>[c.ref,c.at])),
    geometry:Object.fromEntries(native.placement.map(c=>[c.ref,[c.layer,c.pads.map(p=>[p.num,p.net,...p.at]).sort()]])),
    board:design.board,counts:review.counts,copper:review.copper?.byNet,
    openings:Object.fromEntries(result.shell.openings.map(c=>[c.id,c.expected])),
    front:result.shell.frontPort,interfaces:result.firmware.interfaces,
    firmware:hash("firmware/include/climate_mapping.h"),
    pcb:hash("C3Climate.eprj3/pcb/PCB1.epcb2"),step:hash("enclosure/enclosure.step")
  };
}

const differs=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
export function boardRevision(history,record,result,snapshot=boardSnapshot(result)){
  const previous=history.versions.find(v=>v.id===history.current);
  if(record.base!==previous?.id||history.versions.some(v=>v.status==="candidate"))throw Error("组合板版本已变化");
  const diff=[],conflicts=[];
  if(previous){
    const old=previous.snapshot;
    for(const [key,label] of Object.entries({parts:"原理图",poses:"PCB 位置",copper:"网络布线",openings:"上盖开孔"})){
      const changes=[];
      for(const ref of new Set([...Object.keys(old[key]),...Object.keys(snapshot[key])])){
        if(differs(old[key][ref],snapshot[key][ref]))changes.push((!old[key][ref]?"+":!snapshot[key][ref]?"−":"")+ref);
      }
      if(changes.length)diff.push(label+" "+changes.join("、"));
    }
    for(const [key,label] of Object.entries({board:"板框",front:"前壁开孔",interfaces:"固件接口",firmware:"固件配置文件",pcb:"PCB 文件",step:"装配 STEP 文件"}))
      if(differs(old[key],snapshot[key]))diff.push(label);
    for(const ref of record.locks){
      const locked=x=>[x.parts[ref],x.poses[ref],x.geometry[ref],x.openings[ref],ref==="J2"?x.front:null,
        ref==="J1"?x.interfaces.ports[2]:null];
      if(!old.parts[ref]||differs(locked(old),locked(snapshot)))conflicts.push(ref+" 锁定的器件、接口或位置发生变化");
    }
  }
  return {id:record.id,base:record.base,planId:record.planId,version:history.versions.length+1,
    candidatePath:result.candidatePath,status:previous?"candidate":"accepted",option:record.option,
    locks:record.locks,diff,conflicts,failures:result.failures,summary:result.summary,snapshot,productionEligible:false};
}

export function saveBoard(s,record,result){
  const h=s.climateHistory??={versions:[]};
  const v=boardRevision(h,record,result);
  v.audit=recordAudit(v,result);
  writeFileSync(join(dirname(result.candidatePath),"c3-revision.json"),JSON.stringify(v,null,2));
  h.versions.push(v);
  h.current??=v.id;
  return v;
}

export function decideBoard(s,id,action){
  const h=s.climateHistory,v=h?.versions.find(x=>x.id===id);
  if(!v||s.mode!=="auto")throw Error("当前会话不可切换版本");
  if(action==="restore"){
    if(v.status!=="accepted"||pendingBoard(s))throw Error("请先处理候选版本");
    h.current=id;
    return;
  }
  if(v.status!=="candidate"||v.base!==h.current)throw Error("候选版本已变化");
  if(action==="discard")v.status="discarded";
  else if(action==="accept"){
    if(v.conflicts.length)throw Error(v.conflicts.join("，"));
    v.status="accepted";
    h.current=id;
  }else throw Error("未知版本操作");
}

export function boardView(s){
  const h=s.climateHistory;
  if(!h)return;
  return {current:h.current,versions:h.versions.map(({id,version,status,locks,diff,conflicts,summary,audit,delivery})=>
    ({id,version,status,locks,diff,conflicts,summary,audit,exported:!!delivery,cost:delivery?.cost}))};
}
