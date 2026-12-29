import {createHash,randomUUID} from "node:crypto";
export const digest = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
export function scale(text) {
  if (/^(什么|为什么|怎么|查看|查询|解释)|[?？]$/.test(text)) return "answer";
  if (/增加.*按键|制定.*计划|重新规划|制作|设计|创建/.test(text)) return "plan";
  return /修改|改成|换成|移动/.test(text) ? "change" : "answer";
}
export function bench(text) {
  const resistors = [...text.matchAll(/(\d+(?:\.\d+)?)\s*([kKM]?)\s*(?:Ω|欧|ohm|(?=电阻))/gi)]
    .map(m=>Number(m[1])*({k:1000,K:1000,M:1e6}[m[2]]||1));
  const [r,r2] = resistors;
  if (/RC|低通/i.test(text) && !/高通|带通/.test(text)) {
    const cap=text.match(/(\d+(?:\.\d+)?)\s*([pnµu])F/i);
    if (!r || !cap) return;
    const c=Number(cap[1])*({p:1e-12,n:1e-9,u:1e-6,µ:1e-6}[cap[2].toLowerCase()]);
    if(c>0) return {analysis:"rc-lowpass-ac",r,c,frequency:1/(2*Math.PI*r*c)};
  } else if (/分压/.test(text)) {
    const volts=[...text.matchAll(/(\d+(?:\.\d+)?)\s*V/gi)].map(m=>Number(m[1]));
    const bottom=r2 || (/两个|两只|相同|等值|各|均为/.test(text)?r:0);
    if(r && bottom && volts.length===2 && Math.abs(volts[0]*bottom/(r+bottom)-volts[1])<1e-6)
      return {analysis:"divider-dc",vin:volts[0],r1:r,r2:bottom};
  }
}
export function develop(record,projectVersion,previous) {
  const items=record.items.filter(i=>i.confirmed);
  const text=items.map(i=>i.text).join("，");
  const passive=/分压|RC.*滤波|低通|无主控/i.test(text)&&!/温湿度计/.test(text);
  const button=/按键|按钮/.test(text);
  const plan={planId:randomUUID(),projectId:record.projectId,projectVersion,requirementsVersion:record.version,
    name:record.name,status:"等待确认",tasks:[],executionHistory:[],acceptance:previous?.acceptance||"",
    omitted:previous?.omitted||[],impact:items.filter(i=>i.lock).map(i=>i.text+"，保持不变")};
  if(button) plan.impact.push("保留已有传感器","复核 GPIO","原理图增加按键电路","PCB 增加按键和走线",
    /右侧/.test(text)?"外壳右侧开孔":"复核外壳开孔",/华氏|温标/.test(text)?"固件检测按键并切换温标":"增加按键检测","复核受影响检查");
  const add=(taskId,title,dependencies,domain,reason="",optional=false)=>{
    if(optional && plan.omitted.includes(taskId)) return;
    const inputs=items.filter(i=>i.domains.includes(domain)).map(i=>[i.id,i.text,i.lock,i.method]);
    const inputFingerprint=digest([projectVersion,taskId,inputs,dependencies.map(id=>plan.tasks.find(t=>t.taskId===id)?.inputFingerprint)]);
    const old=previous?.tasks.find(t=>t.taskId===taskId);
    const reusable=old?.status==="已完成" && old.inputFingerprint===inputFingerprint && taskId!=="requirements";
    plan.tasks.push(reusable?structuredClone(old):{taskId,title,dependencies,domain,optional,reason,
      status:reason?"已阻塞":old?"待复核":"待执行",inputFingerprint,checkpointId:null,artifacts:[],verificationEvidence:[]});
  };
  add("requirements","核对确认项及需求冲突",[],"requirements");
  if(passive){
    add("calculate",/分压/.test(text)?"计算分压与阻值":"计算 RC 截止频率",["requirements"],"selection");
    add("simulation","固定测试台仿真与手算对照",["calculate"],"selection");
  }else{
    add("selection",button?"复核 GPIO 和按键兼容性":"多模块选型与兼容检查",["requirements"],"selection","能力待接入 · 多模块接口和引脚验证");
  }
  add("schematic","回读工程原理图及网络",[passive?"calculate":"selection"],"schematic");
  add("verification","工程体检及官方规则检查",["schematic"],"verification");
  const ends=["verification"];
  if(passive) ends.push("simulation");
  if(!passive||/PCB|布线|打板/i.test(text)){
    add("pcb","PCB 布局布线与制造检查",["verification"],"pcb","能力待接入 · 自动布线与制造复核");
    ends.push("pcb");
  }
  if(!passive){
    add("enclosure","结构开孔与装配",["pcb"],"enclosure","能力待接入 · 实板坐标联动",!/外壳|开孔|结构/.test(text));
    if(!/无主控|无需固件|不需要固件/.test(text))
      add("firmware","固件与引脚同步",["pcb"],"firmware","能力待接入 · 实板引脚映射");
    add("integration","整机协同验证",plan.tasks.filter(t=>["pcb","enclosure","firmware"].includes(t.taskId)).map(t=>t.taskId),"verification","能力待接入 · 装配和实板验证");
    ends.push("integration");
  }
  add("delivery","复核成果与交付",ends,"delivery","请在交付面板核查证据并确认导出");
  return plan;
}
