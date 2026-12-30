import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
const load=name=>JSON.parse(readFileSync("docs/reports/"+name+".json"));
const docs=load("120-community-detail").data,files=load("h2-files");
const sources=new Map(load("h3-database").sources.filter(x=>x.proposal).map(x=>[x.repo,x]));
const depth=["a","b","c"].flatMap(k=>load("h2-depth-"+k));
assert.equal(depth.length,39);
for(const d of depth){
 const s=sources.get(d.repo);
 assert(s&&s.url===d.url&&d.url.includes(s.commit+"/")&&d.url.includes("#L"),d.repo);
 for(const k of ["action","trigger","limit","verify"])assert(d[k]?.trim(),d.repo+" "+k);
 sources.delete(d.repo);
}
assert.equal(sources.size,0);
const reviews={
 "13:136":["布局","将板边保留带、不可移动锚点与功能块靠边偏好分开建模。","缺少结构尺寸时禁止把靠边偏好当成硬锁定。"],
 "13:143":["布局","按实际电源入口、接口和服务引脚复核位置，反馈到分区计划后重新生成。","块占用率无法证明去耦距离合格。"],
 "13:145":["布局","机械件先锁，热源和核心器件优先，外围按服务关系分批放置并逐批回读。","批次优先级不得覆盖关键电气约束。"],
 "13:149":["布线","导入后先回读锚点，再排关键网和供电，完成地孔后重铺。","电源热回路有硬约束时需要先预留空间。"],
 "13:160":["评分","将整齐度分为角度、对齐、间距、宽度连续性和图元归属。","不得用视觉收益抵消电气或工艺违规。"],
 "13:187":["清线","额外查重复段、残段及环路。","原生检查通过不能证明铜形无冗余。"],
 "13:198":["清线","在清线前按网络、规则、长度和理由登记需保留的测试引线或补偿段。","禁止以网络通配符无条件豁免。"],
 "13:200":["清线","整板缺坐标时报数据缺失，单网缺锚点则该网残线判定未知。","没有有效锚点不能删除疑似残线。"],
 "13:202":["修复","记录重布前图元集合和逐步增删，最终回读后核对集合差。","只用重叠检测会漏掉平移后的旧走线。"],
 "13:252":["审计","交付时列出移动器件、重布网络和遗留问题。","成功摘要不能替代差异记录。"],
 "18:75":["案例","示例参数限原版工程复现。","不可将示例坐标、间距或数量推广为通用规则。"],
 "27:55":["回流","初步通道形成后检查路径，移动、换层或铜形变化时重新检查受影响路径。","修改单个对象可能影响多条路径。"]
};
const ledger=[];
for(const [i,d] of docs.entries()){
 const f=files.find(x=>x.repo===d.repo);
 const path=decodeURIComponent(d.doc.split(f.commit+"/")[1]);
 const [,blob]=f.files.find(x=>x[0]===path);
 const bytes=gunzipSync(readFileSync("local-data/h2-text/"+blob));
 assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),blob);
 const rows={repo:d.repo,doc:d.doc,blob,pending:[],format:[],reviewed:[]};
 bytes.toString().replace(/^\uFEFF/,"").split(/\r?\n/).forEach((line,j)=>{
  const n=j+1,t=line.trim();
  if(!t||d.actions.some(a=>a.start<=n&&a.end>=n))return;
  const r=reviews[i+":"+n];
  if(r){
   assert(d.repo===({13:"nengjiazhi-stack/jlc-pcb-layout-skill",18:"qiao-1f/easyeda-pcb-layout",27:"spiderman991/easyeda-pcb-craft"})[i]);
   rows.reviewed.push({line:n,domain:r[0],action:r[1],limit:r[2]});
  }else if(/^(---|[`]{3}[\w+-]*|\|[-:| ]+\|)$/.test(t))rows.format.push(n);
  else rows.pending.push(n);
 });
 ledger.push(rows);
}
const counts=Object.fromEntries(["reviewed","format","pending"].map(k=>[k,ledger.reduce((n,x)=>n+x[k].length,0)]));
assert.equal(counts.reviewed,Object.keys(reviews).length);
assert.equal(counts.reviewed+counts.format+counts.pending,923);

const kinds=new Set("策略 条件 限制 失败 重复 示例 操作 无关 暂缓".split(" "));
const decisions=["a","b","c"].flatMap(k=>load("h2-lines-"+k));
const ids=new Set(),totals={};
for(const d of ledger)d.decisions=[];
for(const {i,lines,kind,note,ref} of decisions){
 const d=ledger[i];
 assert(d&&lines.length&&note.trim()&&kinds.has(kind));
 for(const line of lines){
  const k=d.pending.indexOf(line);
  assert(k>=0,d.repo+" duplicate or outside gap: "+line);
  d.pending.splice(k,1);
 }
 if(kind==="重复"){
  assert(/^L[1-9]\d*$/.test(ref)&&Number(ref.slice(1))<Math.min(...lines));
 }
 const sorted=[...lines].sort((a,b)=>a-b);
 const id="H2-L-"+createHash("sha256").update(d.doc+"#"+sorted.join(",")).digest("hex").slice(0,16);
 assert(!ids.has(id));ids.add(id);
 d.decisions.push({id,lines:sorted,kind,note,ref});
 totals[kind]=(totals[kind]||0)+lines.length;
}
assert.equal(Object.values(totals).reduce((a,b)=>a+b),755);
assert(ledger.every(d=>!d.pending.length));
counts.pending=0;counts.disposed=755;counts.groups=ids.size;
writeFileSync("docs/reports/h2-gap-review.json",JSON.stringify({counts,totals,ledger},null,2)+"\n");
console.log(depth.length,counts,totals);
