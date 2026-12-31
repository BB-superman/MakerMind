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
const h=k=>JSON.parse(readFileSync("docs/reports/h"+k+".json","utf8"));
const screen=["a","b","c"].flatMap(k=>h("1-"+k)),trees=h("1-trees");
const discovery=get("discovery");
if(screen.length!==pending.length||screen.some((x,i)=>x.repo!==pending[i]))throw Error("screen order changed");
const database=h("3-database");
const cards=database.rules.flatMap(g=>g.actions.map(c=>({...c,group:g})));
for(const s of database.sources){
 const license=rows.find(r=>r[1]===s.repo)?.[5]||discovery.repos[s.repo]?.license||"待核许可";
 add("H3 来源分级",s.repo,s.grade+" 级",[s.reason,s.unique,s.decision,s.scope,...s.actionIds].join(" · "),"研究评级 "+s.grade,license,s.url);
}
for(const c of cards){
 const source=rows.find(r=>r[1]===c.repo);
 const stages=["蒸馏","编码","接入","测试","有效"];
 const status=["distilled","coded","integrated","tested","effective"].map((k,i)=>stages[i]+(c.evidence[k]?" ✓":" 待证")).join(" · ");
 add("H2 工程动作",c.repo,c.category+" "+c.domain,[c.action,c.condition,c.limit,c.id,c.group.title,...c.group.layers,c.decision,c.group.conflict,c.group.verify].join(" · "),status,source?.[5]||"待查",c.url);
}
const pinnedLicenses=new Map(h("2-licenses").map(x=>[x.repo,x]));
for(const row of rows){
 const evidence=pinnedLicenses.get(row[1]);
 if(evidence&&row[6].includes("/blob/"+evidence.commit+"/"))row[5]=evidence.license;
}
const licenseOf=repo=>pinnedLicenses.get(repo)?.license||rows.find(r=>r[1]===repo)?.[5]||"许可待查";
const chains=new Map(["a","b","c"].flatMap(k=>h("2-chain-"+k)).map(c=>[c.repo,c]));
for(const k of ["a","b","c"])for(const d of h("2-depth-"+k)){
 const c=chains.get(d.repo);
 const s=database.sources.find(x=>x.repo===d.repo);
 add("H2 源码复读",d.repo,s.grade+" 级",[d.trigger,d.action,d.limit,c.input,c.chain,c.parameters,c.algorithm,c.limits,c.output,"测试与反例 "+c.tests,"现有差异 "+c.gaps,"待证 "+c.unverified.join("、"),...c.files.map(f=>f.path+"#"+f.lines),"建议验证 "+d.verify,pinnedLicenses.get(d.repo).reuse,s.proposal.id].join(" · "),"实现链静态核查，效果待测",licenseOf(d.repo),d.url);
}
for(const d of h("2-gap-review").ledger){
 for(const r of d.reviewed)add("H2 补读",d.repo,r.domain,r.action+" · "+r.limit,"待归并",licenseOf(d.repo),d.doc+"#L"+r.line);
 for(const r of d.decisions){
  const summary=[r.note,r.id,"原文行号 "+r.lines.join("、"),r.ref&&"参见 "+r.ref].filter(Boolean).join(" · ");
  add("H2 原文处置",d.repo,r.kind,summary,"原文 · "+r.kind,licenseOf(d.repo),d.doc+"#L"+r.lines[0]);
 }
 if(d.pending.length)add("H2 待核原文",d.repo,d.pending.length+" 行","原文行号 "+d.pending.join("、"),"尚未判定",licenseOf(d.repo),d.doc+"#L"+d.pending[0]);
}
const register=h("2-register");
for(const r of register.records){
 const {repo,url,path,lines}=r.source;
 const desc=[r.id,r.name,r.trigger,r.action,r.parameters,r.limit,"建议验证 "+r.verify,path+" "+lines].join(" · ");
 add("H2 来源记录",repo,r.kind+" / "+[...r.domains].map(k=>register.labels[k]).join("、"),desc,"研究建议 · "+r.decision,pinnedLicenses.get(repo)?.license??"分发许可待核",url);
}

const matrix=h("3-matrix");
const lookup=new Map(register.records.map(r=>[r.id,r]));
const audit=JSON.parse(readFileSync("docs/reports/r1-units.json"));
const labels={retrieved:"检索",read:"深读",distilled:"蒸馏",decision:"决策",coded:"编码",generate:"生成",check:"检查",repair:"修复",entry:"正式入口",test:"测试",effective:"实测收益"};
const current=[];
for(const u of audit.units){
 const first=u.origins[0];
 const refs=u.origins.map(o=>[o.repo+" "+o.path+" "+o.lines+" @"+o.commit,o.url]);
 for(const k of ["generate","check","repair","entry","test"])
  for(const loc of u[k])refs.push([labels[k]+" "+loc,"../../"+loc.replace(/:(\d+)$/,"#L$1")]);
 const summary=[u.id,u.name,...u.origins.map(o=>[o.type,o.scope,o.trigger,o.method,o.limit,o.reuse].join(" · ")),
  u.conflict,...u.exceptions,"核查 "+u.verdict,"缺口 "+u.gap,"验证 "+u.verify.join("；"),u.native,"前后对照 "+(u.beforeAfter??"无数据")];
 for(const [k,label] of Object.entries(labels))summary.push(label+" "+u.states[k]);
 current.push(["R1 实施审计",first.repo,u.layer+" / "+u.title,summary.join("\n"),u.states.coded,first.license,first.url,refs,u]);
}
for(const item of matrix.held){
 const r=lookup.get(item.id);
 current.push(["R1 未采用",r.source.repo,r.kind,[item.id,r.action,item.reason].join("\n"),item.decision,licenseOf(r.source.repo),r.source.url,[],item]);
}
rows.unshift(...current);
for(const u of matrix.units){
 const methods=u.ids.map(id=>lookup.get(id));
 const links=methods.map(r=>[r.source.repo,r.source.url]);
 const proof=matrix.evidence.filter(e=>u.ids.includes(e.id));
 const details=proof.flatMap(e=>[...(e.coded??[]),...e.entryReferences,...e.testReferences]);
 const complete=proof.every(e=>e.coded);
 const status=complete?"已关联编码位置":details.length?"部分编码依据":"编码待证";
 const desc=[u.name,u.id,u.target,u.layer,u.mode,"冲突处理 "+u.conflict,...u.exceptions,...methods.map(m=>[m.id,m.trigger,m.action,m.limit,m.verify].join(" · ")),"已蒸馏",status,"接入、测试、实测有效待证（代码关联可能仅覆盖部分场景）"].join(" · ");
 add("H3 策略单元",methods[0].source.repo,u.title+" / "+u.domains,desc,status,"逐来源核许可",links[0][1]);
 rows.at(-1).push([...links.slice(1),...new Set(details)].map(ref=>Array.isArray(ref)?ref:[ref,"../../"+ref]));
}
for(const a of matrix.audit){
 const refs=[...a.code,...a.entry,...a.tests];
 rows.push(["H3 历史审计","MakerMind",a.topic,[a.finding,a.decision,...a.ids].join(" · "),"静态审计","历史预览","../../"+refs[0],refs.slice(1).map(r=>[r,"../../"+r])]);
}
for(const r of screen){
 const d=discovery.repos[r.repo],t=trees.find(x=>x.repo===r.repo);
 add("H1 来源初筛",r.repo,t.commit?t.files+" 个文件":"空仓库",r.reason,r.decision==="relevant"?"保留研究":"排除",d.license||"许可待查",r.url);
}
writeFileSync("docs/reports/120-pending.md",["# 第一批 413 个候选的初筛结果","","保留仅指相关，尚未证明实现效果。","",...screen.map(x=>"- ["+x.repo+"]("+x.url+") "+(x.decision==="relevant"?"保留":"排除")+" · "+x.reason),""].join("\n"));
const markup=readFileSync("scripts/strategy-index.template.html","utf8");
writeFileSync("docs/reports/120-index.html",markup.replace("/*COVERAGE*/",()=>JSON.stringify(matrix.coverage)).replace("/*ROWS*/",()=>JSON.stringify(rows).replaceAll("<","\\u003c")));
console.log(rows.length,new Set(rows.map(r=>r[1]).filter(x=>x!=="MakerMind")).size);
