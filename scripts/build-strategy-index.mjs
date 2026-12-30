import {readFileSync,writeFileSync} from "node:fs";
const get=k=>JSON.parse(readFileSync("docs/reports/120-"+k+".json","utf8"));
const community=get("community-detail"),official=get("official"),layout=get("layout");
const rows=[];
const add=(group,repo,category,summary,status,license,link)=>{
 if(!summary||!link.startsWith("https://github.com/"))throw Error(repo+" "+link);
 rows.push([group,repo,category,summary,status,license,link]);
};
const adopted={
 "Xulijun180/jlceda-pcb-workflow:34":"内置 · 仅回流孔距离",
 "v0id-byte/lceda-pcb-automation:89":"内置 · 仅焊盘包络",
 "nengjiazhi-stack/jlc-pcb-layout-skill:226":"内置 · 对齐、轴向、指定阵列节距",
 "qiao-1f/easyeda-pcb-layout:125":"内置 · 仅线段最窄处"
};
for(const d of community.data)if(!d.repo.startsWith("easyeda/"))for(const a of d.actions)
 add("嘉立创社区",d.repo,a.category,a.summary,adopted[d.repo+":"+a.start]??(a.restriction?"限制条件":"静态核读"),d.license,d.doc+"#L"+a.start+"-L"+a.end);
for(const d of get("general").sources)for(const a of d.items)
 add("社区通用方法",d.repo,a.category,a.transferable+" · "+a.gap,a.decision,d.license,a.links[0]);
const extra=k=>JSON.parse(readFileSync("docs/reports/122-"+k+".json","utf8"));
for(const d of extra("placement").sources)for(const a of d.strategies)
 add("社区布局深读",d.repo,a.category,[a.symbol,a.summary,a.conditions,a.limits,a.c3].filter(Boolean).join(" · "),a.kind==="code"?"上游实现":"上游文档",d.license,a.url);
const routing=extra("routing");
for(const a of routing.items)
 add("社区布线深读",a.repo,a.file,a.decision+" · "+a.boundary,"上游"+a.type,routing.repositories.find(d=>d.repo===a.repo).license,a.url);
const handlers={"RT-11":"角度与折返","RT-11B":"合并长斜线","RT-26":"碎片段","RT-31":"同层无分支链","L18":"地孔距离","DFM-01":"焊盘包络预警"};
for(const a of layout.items){
 const native=a.file.endsWith(".yaml")&&handlers[a.id];
 add("布局规范",layout.repo.split("github.com/")[1],a.category,[a.id,a.review].filter(Boolean).join(" "),native?"内置 · "+native:"原文索引",layout.license,layout.repo+"/blob/"+layout.commit+"/"+a.file+"#L"+a.line);
}
for(const a of official.strategies){
 const d=official.repositories[a.repo];
 add("官方策略","easyeda/"+a.repo,a.file.split("/").at(-1),a.strategy,"静态核读",d.license,d.url+a.file+"#L"+a.line);
}
for(const [key,label] of [["pcbQA","PCB 质检表"],["schematicRules","原理图规则"],["reviewChecklist","原理图审查表"]]){
 const repo=key==="pcbQA"?"easyeda-enhanced-pcb-skill":"easyeda-schematic-review-skill";
 const d=official.repositories[repo];
 for(const a of official[key].rows)
   add(label,"easyeda/"+repo,a.topic||a.category,[a.id,a.topic,a.cell,a.severity,a.rules?.join(" ")].filter(Boolean).join(" "),"表项索引",d.license,d.url+official[key].file+"#L"+a.line);
}
const indexed=new Set(rows.map(r=>r[1].toLowerCase()));
const pending=Object.keys(get("discovery").repos).filter(repo=>!indexed.has(repo.toLowerCase())).sort();
writeFileSync("docs/reports/120-pending.md",["# 检索命中但未列入策略索引的仓库","",pending.length+" 个候选，含可能无关的项目。链接指向默认分支，尚未确认适用范围、版本或许可。","",...pending.map(repo=>"- ["+repo+"](https://github.com/"+repo+")"),""].join("\n"));
console.log("pending",pending.length);
const discovery=get("discovery");
for(const repo of pending){
 const d=discovery.repos[repo];
 add("待核读候选",repo,"检索命中",d.queries.join(" / ")+" · 默认分支 "+d.branch,"待核读",d.license||"许可待查","https://github.com/"+repo);
}
const markup=readFileSync("scripts/strategy-index.template.html","utf8");
writeFileSync("docs/reports/120-index.html",markup.replace("/*ROWS*/",()=>JSON.stringify(rows).replaceAll("<","\\u003c")));
console.log(rows.length,new Set(rows.map(r=>r[1])).size);
