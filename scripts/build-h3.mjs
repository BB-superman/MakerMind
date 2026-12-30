import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
const read=k=>JSON.parse(readFileSync("docs/reports/"+k+".json"));
const sources=["a","b","c"].flatMap(k=>read("h3-"+k));
const screen=["a","b","c"].flatMap(k=>read("h1-"+k));
const pins=new Map(read("h1-trees").map(r=>[r.repo,r.commit]));
const expected=new Set([...read("h2-files"),...screen.filter(s=>s.decision==="relevant")].map(x=>x.repo));
assert.equal(expected.size,301);
for(const s of sources){
 assert(expected.delete(s.repo)&&/^[SABC]$/.test(s.grade)&&s.reason&&s.unique&&s.decision&&s.url.includes(pins.get(s.repo)),s.repo);
}
assert.equal(expected.size,0);
const {cards}=read("h2-actions");
// Numeric grouping is valid only for this reviewed sequence.
import {createHash} from "node:crypto";
assert.equal(createHash("sha256").update(JSON.stringify(cards)).digest("hex"),"b17e4f1462938b23d337f6b3a0d1a2520c0ad91a0da30eff5b500adbefb89831");
const groups=[
 ["simulation","仿真校准","H9","解析解、扫参与实板性能分开",0,1,145],
 ["firmware","固件证据","H9","运行与编译分开",2,3],
 ["manufacture","制造导出","H9","缺层、缺孔表或飞针数据不得推断一致",4,5,128,129,130,131],
 ["cleanup","清线与豁免","H7","分支、补偿、天线、测试点和铜面接触先保护，同层同宽同网才合并",6,7,8,9,10,11,12,13,14,15,17,42,104,105,106,137],
 ["rollback","检查点与回退","H7","副本优先，失败证据不得删除，跨层重接必须完整",16,18,19,20,21,24,25,26,27,28,51,53,55,97,108],
 ["triage","故障定位","H7","聚类不丢失原坐标与网络",22,23,29],
 ["geometry","封装与净距","H4","包络仅预警，真实轮廓和孔槽决定违规",30,32,33,34,39,41,52,59,60,100],
 ["scoring","评分与证据","H4","缺证据不能以零成本代替，同条件才能排名",31,36,45,46,47,48,54,56,57,62,64,65,81,82,85,86,121],
 ["angles","路径与折点","H4","按同层连续链计数，分支与换层单列",35,37,38,44,68,69,107],
 ["return","参考面和回流","H6","指定参考网并查真实铜，近孔不能代替回流证明",40,58,66,67,112,113,124,125],
 ["placement","试摆与通道","H5","锁定与净距优先于对齐，保留敏感引脚出口",49,61,70,71,72,73,78,80,83,84,87,115,117,118,136],
 ["routing","路径及换层","H6","先同层，通道拥堵再调整方向和位置，禁止跨网短接",50,74,75,76,77,94,95,96,99,122,123],
 ["ground","铜岛与地孔","H6","以供电入口为锚点，岛大小不能证明接地，扣钻孔和禁铜区",63,88,89,90,91,92,93,98,109,110,111,114],
 ["power","供电与去耦","H5","供电脚与返回回路优先于排齐，缺负载则压降未知",43,101,102,103,116,119,120],
 ["circuit","方案与电路","H8","关键缺项先问，示例参数不能替代手册",126,127,132,133,134,135,138,139,140,142],
 ["assembly","结构与装配","H9","散热、传感器和返修约束优先于缩板",79,141,143,144]
];
const seen=new Set(),rules=groups.map(([id,title,target,conflict,...indices])=>{
 const actions=indices.map(i=>{
  const c=cards[i];assert(c&&!seen.has(c.id));seen.add(c.id);
  return {...c,decision:[17,28,91].includes(i)?"排除直接照搬，保留反例":Number(target.slice(1))>7?"暂缓至"+target:"纳入"+target+"对照"};
 });
 const verify={H4:"正反例与缺证据对照",H5:"同约束试摆后比较净距、回路和拥堵",H6:"原生重开及逐网连通、DRC",H7:"注入回归并核实检查点恢复",H8:"比对手册、ERC及原生网表",H9:"按专业核对实际文件和执行证据"}[target];
 return {id,title,target,conflict,verify,actions};
});
assert.equal(seen.size,cards.length);
const priority=["电气安全与物理工艺","用户锁定","网络与装配","信号和电源","可制造性","视觉和成本"];
const layers={H4:["评分器","工程审计"],H5:["生成算法","评分器"],H6:["生成算法","工程审计"],H7:["自动修复","工程审计"],H8:["Skill 知识"],H9:["Skill 知识","工程审计"]};
for(const g of rules)g.layers=layers[g.target];
const mapping=JSON.parse(readFileSync("scripts/h3-map.json"));
for(const s of sources){
 const related=rules.flatMap(g=>g.actions.filter(a=>a.repo===s.repo).map(a=>a.id));
 s.actionIds=related;
 s.commit=pins.get(s.repo);
 const group=rules.find(g=>g.id===mapping[s.repo]);
 if("SA".includes(s.grade)){
  assert(group,s.repo);
  s.proposal={id:"MM-D-"+createHash("sha256").update(s.repo+"\n"+s.unique).digest("hex").slice(0,12),group:group.id,verify:group.verify,layers:group.layers,conflict:group.conflict,target:group.target};
 }
 s.scope=s.proposal?[s.proposal.id,group.title,group.target,group.verify,group.conflict,"差异候选，待测"].join(" · "):related.length?"限已关联动作，其他差异暂缓":"暂缓独立接入，未关联动作证据";
}
const db={priority,sources,rules};
writeFileSync("docs/reports/h3-database.json",JSON.stringify(db,null,2)+"\n");
console.log(sources.length,rules.length,seen.size,Object.entries(Object.groupBy(sources,x=>x.grade)).map(([k,v])=>[k,v.length]));
