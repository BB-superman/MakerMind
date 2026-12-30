import "./hardware-stage.mjs";
import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
const read=k=>JSON.parse(readFileSync("docs/reports/"+k+".json"));
const register=read("h2-register"),families=read("h3-family-review");
const byId=new Map(register.records.map(r=>[r.id,r]));
const priority=["电气安全、手册、物理与制造","用户锁定与明确需求","连通与装配","信号、电源、回流与热","可布通、维护和测试","外观、紧凑与成本"];
const overrides={
 "MM-D-724246a8f605": "只吸收孔位净距与限制对象检测，禁止温湿度计逐脚地线。",
 "MM-D-6e97e8d756ee": "双版本字段兼容，尺寸缺失必须待证，禁用默认孔径作为测量。",
 "MM-R-c9a0982f6b3f1228": "仅吸收副本隔离原则，不自动创建云端工程。",
 "MM-R-6ae35e3c39a3540a": "先确认唯一器件与物理焊盘，近邻只用于排序。",
 "MM-Z-02e0f84478ed": "保留结案状态分类，取消删除备份，检查点和失败记录须留存。",
 "MM-I-74283394149f": "仅借鉴代价模型，孔权重按可比较的长度单位校准，不移植常数。",
 "MM-K-d00e806014a4": "矩形算法只在已排除开槽与异形区域后使用，必须再扣禁铜与净距。",
 "MM-J-18d6f298e570": "经验值仅供复现，实际限制取器件手册及完整供电回路。"
};
const assigned=new Set(),units=[];
for(const family of families){
 const {ids,combine=[],...plan}=family;
 const combined=new Set();
 for(const group of combine){
  for(const id of group.ids){
   assert(ids.includes(id)&&!combined.has(id),id);
   combined.add(id);
  }
 }
 for(const id of ids){
  assert(!assigned.has(id)&&["采用","融合"].includes(byId.get(id)?.decision),id);
  assigned.add(id);
 }
 for(const group of [...combine,...ids.filter(id=>!combined.has(id)).map(id=>({ids:[id],name:byId.get(id).name}))]){
  const methods=group.ids.map(id=>byId.get(id));
  const mode=["工程审计","约束生成","生成器","评分器","修复器"].includes(plan.layer)?"独立实现":"知识与人工复核";
  units.push({...plan,exceptions:group.ids.map(id=>overrides[id]).filter(Boolean),id:group.ids[0],name:group.name,ids:group.ids,mode,
   domains:[...new Set(methods.flatMap(r=>[...r.domains]))].join(""),
   verify:methods.map(r=>r.verify),restrictions:methods.map(r=>r.limit)});
 }
}
const held=register.records.filter(r=>!assigned.has(r.id));
assert(held.every(r=>["暂缓","排除"].includes(r.decision)));
console.log({families:families.length,assigned:assigned.size,units:units.length,held:held.length});
const audit=["main","a","b","c"].flatMap(k=>read("h3-audit-"+k));
for(const review of audit){
 assert(review.topic&&review.finding&&review.decision&&review.code.length);
 for(const id of review.ids)assert(byId.has(id),id);
 for(const ref of [...review.code,...review.entry,...review.tests]){
  const m=/^([^#]+)#L(\d+)-L(\d+)$/.exec(ref);
  assert(m,ref);
  const lines=readFileSync(m[1],"utf8").split(/\r?\n/);
  assert(+m[2]>0&&+m[3]<=lines.length&&lines.slice(+m[2]-1,+m[3]).join("").trim(),ref);
 }
}
const evidence=register.records.map(r=>{
 const matches=audit.filter(a=>a.ids.includes(r.id));
 const unit=units.find(u=>u.ids.includes(r.id));
 return {id:r.id,unit:unit?.id??null,distilled:r.source.url,
  coded:matches.length?matches.flatMap(a=>a.code):null,
  entryReferences:matches.flatMap(a=>a.entry),testReferences:matches.flatMap(a=>a.tests),
  integrated:null,tested:null,effective:null};
});
const coverage=Object.entries(register.labels).map(([letter,name])=>{
 const subset=units.filter(u=>u.domains.includes(letter));
 const n=key=>subset.filter(u=>u.ids.every(id=>evidence.find(e=>e.id===id)[key])).length;
 return {letter,name,total:subset.length,coded:n("coded"),integrated:n("integrated"),tested:n("tested"),effective:n("effective")};
});
const output={priority,hardConflict:"硬约束无法并存时阻止自动入选，输出冲突规则、对象、证据和可调整选项。禁止自动放宽、移动锁定项或用总分抵消。",units,held:held.map(r=>({id:r.id,decision:r.decision,reason:r.limit})),audit,evidence,coverage};
writeFileSync("docs/reports/h3-matrix.json",JSON.stringify(output,null,1)+"\n");
console.log({audit:audit.length,coded:evidence.filter(e=>e.coded).length});
