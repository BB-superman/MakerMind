import "./hardware-stage.mjs";
import {readFileSync,writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const read=k=>JSON.parse(readFileSync("docs/reports/"+k+".json"));
const h=k=>read("h2-"+k),all=k=>["a","b","c"].flatMap(s=>h(k+"-"+s));
const sources=new Map(read("h3-database").sources.map(s=>[s.repo,s]));
const {cards,domains}=h("actions"),records=[],ids=new Set(),objects=new Map();
const hash=s=>createHash("sha256").update(s).digest("hex").slice(0,16);
const labels=Object.fromEntries(domains.map((s,i)=>[String.fromCharCode(65+i),s]));
function cite(repo,path,blob,lines){
 const {commit}=sources.get(repo);
 if(!objects.has(repo)){
  const tree=JSON.parse(gunzipSync(readFileSync("local-data/h1-cache/"+repo.replace("/","--")+".json.gz")));
  assert.equal(tree.sha,commit);
  objects.set(repo,new Map(tree.tree.filter(f=>f.type==="blob").map(f=>[f.path,f.sha])));
 }
 assert.equal(objects.get(repo).get(path),blob,repo+" "+path);
 const buf=gunzipSync(readFileSync("local-data/h2-text/"+blob));
 assert.equal(createHash(blob.length===64?"sha256":"sha1").update("blob "+buf.length+"\0").update(buf).digest("hex"),blob);
 const archive=/\.(zip|docx)$/i.test(path);
 if(!archive){
  const rows=buf.toString().split(/\r?\n/);
  for(const segment of lines.split(",")){
   const m=/^L(\d+)(?:-L(\d+))?$/.exec(segment);
   assert(m&&+m[1]>0&&+(m[2]||m[1])<=rows.length&&rows.slice(+m[1]-1,+(m[2]||m[1])).join("").trim(),repo+" "+segment);
  }
 }
 const url="https://github.com/"+repo+"/blob/"+commit+"/"+path.split("/").map(encodeURIComponent).join("/")+(archive?"":"#"+lines.split(",")[0]);
 return {repo,commit,path,blob,lines,url,type:archive?"归档案例":/\.(py|js|mjs|ts|cpp|rs|go)$/i.test(path)?"源码":/\.json$/i.test(path)?"配置":"文档"};
}
function add(kind,source,data){
 const id=data.id??"MM-R-"+hash([source.repo,source.path,source.lines,kind].join("\0"));
 assert(!ids.has(id),id);ids.add(id);
 const scope=[...new Set(data.domains)].map(k=>labels[k]).join("、");
 const r={kind,id,source,scope,...data};
 for(const k of ["name","trigger","action","parameters","scope","limit","decision","verify"])
  assert(typeof r[k]==="string"&&r[k].trim(),id+" "+k);
 assert(/^[A-Z]+$/.test(r.domains)&&["采用","融合","暂缓","排除"].includes(r.decision),id);
 records.push(r);
}
const tags={
 a:"FHV IK W H HR IP L IJ FM IP HWI FH HQ HV GH I FPV HJ",
 b:"IJL KL KP KL KL K KV KP IV EP",
 c:"DJ CJ OS DU DU DV IV DX QX KL DV"
};
const chains=new Map(all("chain").map(c=>[c.repo,c]));
for(const k of "abc"){
 const list=h("depth-"+k),categories=tags[k].split(" ");
 assert.equal(list.length,categories.length);
 list.forEach((d,i)=>{
  const s=sources.get(d.repo),c=chains.get(d.repo);
  const path=decodeURIComponent(d.url.split("/blob/"+s.commit+"/")[1].split("#")[0]);
  const ref=c.files.find(f=>f.path===path);
  add("实现链",cite(d.repo,path,ref.blob,d.url.split("#")[1]),{
   id:s.proposal.id,domains:categories[i],name:s.unique,trigger:d.trigger,action:d.action,
   parameters:c.parameters,scope:c.input,limit:d.limit+" "+c.limits,decision:"融合",verify:d.verify,
   references:c.files,unverified:c.unverified
  });
 });
}
const reviews=h("difference-audit").reviews;
for(const d of [...all("diff"),...h("special-c")]){
 const s=sources.get(d.repo),special=!!d.trigger;
 const source=cite(d.repo,d.path,d.blob,d.lines);
 if(!special)assert(reviews.some(r=>r.repo===d.repo&&r.commit===source.commit&&r.decision===d.decision));
 add(special?"专项复核":"差异核查",source,{
  domains:d.domains,name:special?d.delta:s.unique,trigger:d.trigger??("评审涉及"+s.reason+"时"),
  action:d.delta,parameters:d.parameters??"仅记录所引方法，不导入未经核实的数值。",limit:d.limit,
  decision:d.decision,verify:d.verify
 });
}
console.log("已关联实现链、差异与专项",records.length);
const failures={
 "602021":["AWZ","硬约束相互冲突","不能自行改变用户锁定","构造锁定与物理边界冲突，确认没有写入"],
 "f45cee":["DJZ","完成模块实例化并解析供电网络","单端电源可能等待外部绑定，不直接判断路","对照已绑定、未绑定及单端供电网"],
 "2da797":["CZ","输出器件写入计划","脚本选项可能改变默认拒绝行为","分开核验有无料号和覆盖选项"],
 "3e981b":["VZ","要求所有检查均已知","退出码含义限该工具","注入未知项并核对状态和返回码"],
 "9f2996":["YZ","Windows 命令输出捕获失败","进程结束不代表执行成功","对照正常、空输出及非零退出码"],
 "6fa0e6":["VZ","评审发现疑似工艺问题","截图不提供精确实测值","删除测量依据，确认评审回到未知"]
};
const gaps=h("gap-review").ledger;
const gapMethods=new Map(h("gap-methods").map(x=>[x.id,x]));
assert.equal(gapMethods.size,60);
for(const d of gaps){
 const path=decodeURIComponent(d.doc.split("/blob/"+sources.get(d.repo).commit+"/")[1]);
 for(const r of [...d.reviewed,...d.decisions.filter(x=>["策略","失败"].includes(x.kind))]){
  const key=r.id??d.repo+"#L"+r.line;
  const source=cite(d.repo,path,d.blob,(r.lines??[r.line]).map(n=>"L"+n).join(","));
  if(r.kind==="失败"){
   const [domains,trigger,limit,verify]=failures[key.slice(-6)];
   add("失败经验",source,{id:key,domains,name:trigger,trigger,limit,verify,action:r.note,parameters:"限所引工具与原文条件",decision:"融合"});
  }else{
   const m=gapMethods.get(key);assert(m,key);gapMethods.delete(key);
   add("原文补读",source,{...m,id:r.id??"MM-G-"+hash(key),action:r.action??r.note});
  }
 }
}
assert.equal(gapMethods.size,0);
const enrich=new Map(h("action-methods").map(x=>[x.id,x]));
assert.equal(enrich.size,146);
for(const a of cards){
 const m=enrich.get(a.id);assert(m,a.id);enrich.delete(a.id);
 add("既有动作",cite(a.repo,a.path,a.blob,"L"+a.start+"-L"+a.end),{
  ...m,domains:a.category,trigger:a.condition,action:a.action,limit:a.limit,decision:"融合"
 });
}
assert.equal(enrich.size,0);
assert.equal(new Set(records.map(x=>x.source.repo)).size,301);
const counts=field=>Object.fromEntries([...new Set(records.map(x=>x[field]))].map(k=>[k,records.filter(r=>r[field]===k).length]));
const stats={total:records.length,types:counts("kind"),recommendations:counts("decision")};
console.log(stats);
writeFileSync("docs/reports/h2-register.json",JSON.stringify({stats,labels,scope:"来源级研究记录，含暂缓、排除与跨源重复。不得计作独立有效策略、已实现规则或实测成绩。原文条件、限制、例子及重复引用见 h2-gap-review.json。",records},null,1)+"\n");
