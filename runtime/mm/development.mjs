import {carrierSpec} from "./carrier-spec.mjs";
import {circuitReferences} from "./circuit-references.mjs";
import {passiveResponse} from "./simulation.mjs";
import {basis,signalGoal,passivePorts} from "./functional-wish.mjs";
import {createHash,randomUUID} from "node:crypto";
export const digest = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
export function scale(text) {
  if (/^(什么|为什么|怎么|查看|查询|解释)|[?？]$/.test(text)) return "answer";
  if (/增加.*按键|制定.*计划|重新规划|制作|设计|创建/.test(text)) return "plan";
  return /修改|改成|换成|移动/.test(text) ? "change" : "answer";
}
export function bench(input) {
  const {ports,components:text}=passivePorts(input);
  const resistors = [...text.matchAll(/(\d+(?:\.\d+)?)\s*([kKM]?)\s*(?:Ω|欧|ohm|(?=电阻))/gi)]
    .map(m=>Number(m[1])*({k:1000,K:1000,M:1e6}[m[2]]||1));
  const [r,r2] = resistors;
  if (/RC|低通/i.test(text) && !/高通|带通/.test(text)) {
    const cap=text.match(/(\d+(?:\.\d+)?)\s*([pnµu])F/i);
    if (!r || !cap) return;
    const c=Number(cap[1])*({p:1e-12,n:1e-9,u:1e-6,µ:1e-6}[cap[2].toLowerCase()]);
    if(c>0) return {analysis:"rc-lowpass-ac",r,c,...ports,frequency:passiveResponse({r,c,...ports}).cutoff};
  } else if (/分压/.test(text)) {
    const volts=[...text.matchAll(/(\d+(?:\.\d+)?)\s*V/gi)].map(m=>Number(m[1]));
    const pair=/(?:两|二|(?<![\d.])2)\s*(?:个|只|颗|枚|支)\s*(?:(?:相同|等值)(?:的)?\s*)?(?:电阻|\d+(?:\.\d+)?\s*[kKM]?\s*(?:Ω|欧|ohm|电阻))|(?:电阻|阻值|R1\s*(?:和|与|、|及)\s*R2)\s*(?:相同|等值|均为|各为|各)|(?:相同|等值)(?:的)?\s*电阻/i.test(text);
    if(resistors.length>2)return;
    const bottom=r2 ?? (pair?r:0);
    if(r && bottom && volts.length===2 && Math.abs(volts[0]*passiveResponse({r1:r,r2:bottom,...ports}).gain-volts[1])<1e-6)
      return {analysis:"divider-dc",vin:volts[0],r1:r,r2:bottom,...ports};
  }
}
export function confirmedBench(items) {
  const decision=items.find(i=>i.confirmed && i.benchRequest);
  if (decision) return (decision.basis===basis(items) || decision.basis===basis(items,true)) ? decision.benchRequest : undefined;
  return bench(items.filter(i=>i.confirmed).map(i=>i.text).join("，"));
}
export function develop(record,projectVersion,previous) {
  const items=record.items.filter(i=>i.confirmed);
  const text=items.map(i=>i.text).join("，");
  const goal=signalGoal(text);
  const passive=goal || /分压|RC.*滤波|低通|无主控/i.test(text)&&!/温湿度计/.test(text);
  const button=items.some(i=>!i.lock && /按键|按钮/.test(i.text) &&
    !/(?:不要|无需|不需要|不增加|取消|移除|删除|禁止).*(?:按键|按钮)/.test(i.text));
  const opening=button && /右侧|左侧|开孔/.test(text);
  const enclosureRequired=opening || /外壳|开孔|结构/.test(text);
  const candidate=passive?undefined:carrierSpec(text);
  const priorLocks=previous?.projectId===record.projectId ? previous.lockBaselines || [] : [];
  const lockBaselines=priorLocks.filter(b=>items.some(i=>i.id===b.id && i.lock &&
    i.lock.kind===b.kind && i.lock.target===b.target));
  const plan={planId:randomUUID(),projectId:record.projectId,projectVersion,requirementsVersion:record.version,
    name:record.name,status:"等待确认",tasks:[],executionHistory:[],acceptance:previous?.acceptance||"",
    lockBaselines:structuredClone(lockBaselines),
    omitted:(previous?.omitted||[]).filter(id=>id!=="enclosure"||!enclosureRequired),impact:items.filter(i=>i.lock).map(i=>i.text+"，保持不变")};
  if(projectVersion==="draft")plan.impact.push(...circuitReferences(text).map(ref=>"可选电路参考 · "+ref));
  if(button && /传感器|温湿度计|SHT\d+/i.test(text)){
    const sensor=text.match(/SHT\d+\w*/i)?.[0];
    plan.impact.push(sensor ? "保留传感器 "+sensor : "保留已有传感器");
  }
  if(button) plan.impact.push("复核 GPIO","原理图增加按键电路","PCB 增加按键和走线",
    /右侧/.test(text)?"外壳右侧开孔":/左侧/.test(text)?"外壳左侧开孔":"复核外壳开孔",/华氏|温标/.test(text)?"固件检测按键并切换温标":"增加按键检测","复核受影响检查");
  const add=(taskId,title,dependencies,domain,reason="",optional=false)=>{
    if(optional && plan.omitted.includes(taskId)) return;
    const inputs=items.filter(i=>i.domains.includes(domain)).map(i=>[i.id,i.text,i.lock,i.method,i.benchRequest]);
    const inputFingerprint=digest([projectVersion,taskId,inputs,...(taskId==='selection'?[candidate]:[]),dependencies.map(id=>plan.tasks.find(t=>t.taskId===id)?.inputFingerprint)]);
    const old=previous?.tasks.find(t=>t.taskId===taskId);
    const reusable=old?.status==="已完成" && old.inputFingerprint===inputFingerprint && taskId!=="requirements";
    plan.tasks.push(reusable?structuredClone(old):{taskId,title,dependencies,domain,optional,reason,
      status:reason?"已阻塞":old?"待复核":"待执行",inputFingerprint,checkpointId:null,artifacts:[],verificationEvidence:[]});
  };
  add("requirements","核对确认项及需求冲突",[],"requirements");
  if(passive){
    add("calculate",goal==="divider" || /分压/.test(text)?"计算分压与阻值":"计算 RC 截止频率",["requirements"],"selection");
    add("simulation","固定测试台仿真与手算对照",["calculate"],"selection");
  }else{
    add("selection",candidate?"核对转接板候选接口与引脚":button?"复核 GPIO 和按键兼容性":"多模块选型与兼容检查",["requirements"],"selection",candidate?"":"能力待接入 · 多模块接口和引脚验证");
  }
  add("schematic","回读工程原理图及网络",[passive?"calculate":"selection"],"schematic");
  add("verification","工程体检及官方规则检查",["schematic"],"verification");
  const ends=["verification"];
  if(passive) ends.push("simulation");
  if(!passive||enclosureRequired||/PCB|布线|打板/i.test(text)){
    add("pcb","PCB 布局布线与制造检查",["verification"],"pcb","能力待接入 · 自动布线与制造复核");
    ends.push("pcb");
  }
  if(!passive || enclosureRequired){
    add("enclosure","结构开孔与装配",["pcb"],"enclosure","能力待接入 · 实板坐标联动",!enclosureRequired);
    if(!passive && !/无主控|无需固件|不需要固件/.test(text))
      add("firmware","固件与引脚同步",["pcb"],"firmware","能力待接入 · 实板引脚映射");
    add("integration","整机协同验证",plan.tasks.filter(t=>["pcb","enclosure","firmware"].includes(t.taskId)).map(t=>t.taskId),"verification","能力待接入 · 装配和实板验证");
    ends.push("integration");
  }
  add("delivery","复核成果与交付",ends,"delivery","请在交付面板核查证据并确认导出");
  if(previous?.projectId===record.projectId){
    const old=new Map(previous.tasks.map((t,i)=>[t.taskId,{...t,index:i}]));
    // Keep the previous order where dependencies allow it.
    const pending=[...plan.tasks];
    const ordered=[];
    while(pending.length){
      const ready=pending.filter(t=>t.dependencies.every(id=>ordered.some(x=>x.taskId===id)));
      if(!ready.length)throw Error("开发计划存在无效依赖");
      const rank=t=>old.get(t.taskId)?.index??previous.tasks.length;
      const next=ready.sort((a,b)=>rank(a)-rank(b))[0];
      ordered.push(next);
      pending.splice(pending.indexOf(next),1);
    }
    plan.tasks=ordered;
    plan.changes={
      added:ordered.filter(t=>!old.has(t.taskId)).map(t=>t.title),
      changed:ordered.filter(t=>old.has(t.taskId)&&old.get(t.taskId).inputFingerprint!==t.inputFingerprint).map(t=>t.title),
      retained:ordered.filter(t=>t.status==="已完成").map(t=>t.title),
      removed:previous.tasks.filter(t=>!ordered.some(x=>x.taskId===t.taskId)).map(t=>t.title)
    };
  }
  return plan;
}
