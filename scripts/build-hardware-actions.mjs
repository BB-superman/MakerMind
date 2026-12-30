import {readFileSync,writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const read=k=>JSON.parse(readFileSync("docs/reports/"+k+".json"));
const files=read("h2-files"), trees=read("h1-trees"), seen=new Set(), cards=[];
const domains="需求 方案 选型 原理图 封装 板框 分区 布局 布线 电源 地铜 高速 模拟射频 电机功率 热设计 制造 装配 丝印 仿真 结构 固件 验证 修复 交付 AI流程 失败经验".split(" ");
const sha=s=>createHash("sha256").update(s).digest("hex");
function add({repo,path,start,end,category,action,condition,limit}){
 const source=files.find(d=>d.repo===repo);
 const [,blob,state]=source.files.find(r=>r[0]===path);
 assert.equal(state,"cached");
 const bytes=gunzipSync(readFileSync("local-data/h2-text/"+blob));
 assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),blob);
 assert(start>0&&end>=start&&end<=bytes.toString().split("\n").length,repo+" "+path+" "+end);
 assert(/^[A-Z]$/.test(category)&&action&&condition&&limit);
 const url="https://github.com/"+repo+"/blob/"+source.commit+"/"+path+"#L"+start+"-L"+end;
 const id="MM-"+category+"-"+sha(url+action).slice(0,12);
 assert(!seen.has(id));seen.add(id);
 cards.push({id,repo,path,blob,start,end,url,category,domain:domains[category.charCodeAt(0)-65],action,condition,limit,
   evidence:{distilled:url,coded:null,integrated:null,tested:null,effective:null},decision:"待融合"});
}
for(const key of ["h2-general","h2-routing"])for(const a of read(key))add(a);
let i=0;
for(const d of read("122-placement").sources)for(const a of d.strategies)
 add({...a,repo:d.repo,category:"HIWEWVWVVKEEHVVVVKKIIHHHHIIVIHTFYVHHVVF"[i++],action:a.summary,condition:a.conditions,limit:a.limits});
const conditions="矩形板边界已知|重建后能读取填充图元|已按网建立连通图|已得到独立铜岛|存在悬空地焊盘|直达孔不可用|候选换层|两层为同一网络|已有合法孔位候选|改变现有过孔|已获得真实填充几何|可比较的完成布线|已知板厚和工艺|已确认供电支路|叠层已知|已确认电源和地脚|同网同层|存在自由端|存在同网环路|已布线多端网|有变更前后图元表|网名和实体焊盘已知|已知板边界和避让|已扣除孔和避让|候选换层|开窗影响参考层|双面成像铜可用|多网共享通道|去耦两脚网络明确|已标定可移动器件|可枚举引脚出口|已有去耦基线|已知部分压降及预算|单画布原生文件|已知线宽与投影|已指定并行间距|已知参考网|完成重铺".split("|");
read("122-routing").items.forEach((a,i)=>add({repo:a.repo,path:a.file,start:a.lines[0],end:a.lines.at(-1),category:"KKKKKKIIWWKIPJJJIWII VKKKKKVIJHHJJVLLKK".replaceAll(" ","")[i],action:a.decision,condition:conditions[i],limit:a.boundary}));
const gerber="staystrongluo-eng/lceda-layout-skill",sch="qiao-1f/easyeda-pcb-layout";
for(const [repo,start,end,category,action,condition,limit] of [
 [sch,95,118,"D","按端点落线合并导线分量，区分 T 接与普通交叉","同页且坐标系一致","无显式接点的 X 交叉不推断导通，跨页需另核网络"],
 [sch,121,144,"D","只纳入属于导线组的非零线段并核对网络标签","原生页和导线父对象可读","绘图边框不算电气连线，空组应单列"],
 [gerber,85,116,"P","比较导出板框宽高与设计外框","具备可解析板框和单位","上游 0.1 mm 仅作对比参考，同尺寸不能证明槽孔或轮廓一致"],
 [gerber,85,118,"P","按钻孔文件核对过孔命中数量","实际提供过孔钻孔文件","缺失文件不能用零次命中代替，数量相等不能证明位置正确"],
 [gerber,96,131,"X","对照飞针位号集合和行数，区分附加独立焊盘","提供飞针表和完整位号","缺表或无位号保留未验证，禁止只按数量放行"],
 [gerber,109,135,"X","将导出铜层清单与设计叠层独立比较","已明确层映射","上游汇总通过值未要求层集一致，固定扩展名不能覆盖任意层数"]
])add({repo,path:repo===sch?"scripts/check_schematic_paths.py":"tools/gerber_gate.py",start,end,category,action,condition,limit});
const startDoc="SKILL.md",hw="references/hardware-rules.md";
const community=read("120-community-detail").data;
for(const [idx,path,start,end,category,action,condition,limit] of [
 [13,startDoc,53,61,"A","把非关键缺项列作假设并留待确认","功能描述不含详细选型","安规、隔离和负载类型影响方案时必须先澄清"],
 [13,startDoc,69,69,"B","先生成模块和电源树草稿，显式附待确认项","立项方案尚未确认","不把模型建议写成用户要求"],
 [13,startDoc,105,105,"C","按必选料号核实参数、封装、库存与生命周期","需要绑定具体采购型号","不能用近似封装或过期库存代替实际核对"],
 [13,startDoc,113,115,"V","回读器件引脚并按网比较设计意图与导出网表","原理图写入后","网表一致不证明电路工作正常"],
 [13,startDoc,136,145,"G","按机械锚点、热源、核心与就近器件排序，先审阅功能区","网表和结构限制明确","先核去耦和接口方向，不能只比较分区面积"],
 [13,startDoc,198,198,"I","对故意保留的补偿路径登记位号、网络与理由","检查残线和冗余铜前","豁免项仍须经过真实间距与连通复核"],
 [1,hw,174,176,"M","按源阻抗和采样时间评估 ADC 输入稳定，比较储能电容与缓冲","SAR ADC 高阻采样","不得直接照搬容量，须核带宽和建立时间"],
 [1,hw,177,178,"N","从分流电阻独立取样并分别约束两条检测线","毫欧电流检测","不能把大电流铜面任意位置视为等势采样点"],
 [1,hw,184,186,"N","逐个识别感性负载断流时的能量释放路径","开关驱动线圈","按拓扑选择钳位，不能直接套用单向续流方案"],
 [1,hw,61,61,"O","核实裸露焊盘所属网络与散热孔向内层的热路径","具有散热焊盘的功率器件","孔数与盘中孔工艺依赖封装手册和装配能力"],
 [1,hw,144,144,"J","温升电流和饱和电流分别对照负载和峰值","开关电源电感","余量按温度和纹波重算，不固化示例倍率"],
 [1,startDoc,47,47,"R","分面渲染复查接口顺序、档位、极性与遮挡","完成丝印排布后","可读性不能代替电气核验"],
 [17,startDoc,34,36,"Q","比较阻容两侧铜面积、过孔、开口和焊盘的热平衡","小封装回流焊","不可为热对称破坏低阻抗去耦或功率散热"],
 [17,startDoc,16,16,"S","保留原模型，在副本核对采样比例、极性、限流和故障时序","已有电源控制仿真模型","仿真不能证明实板保护及额定性能"]
])add({repo:community[idx].repo,path:path===startDoc?community[idx].doc.split(community[idx].commit+"/")[1]:path,start,end,category,action,condition,limit});
const screen=["a","b","c"].flatMap(k=>read("h1-"+k));
assert.equal(new Set(screen.map(d=>d.repo)).size,413);
for(const row of screen){
 const tree=trees.find(t=>t.repo===row.repo);
 assert(tree.commit?row.url.includes("/blob/"+tree.commit+"/"):tree.error==="HTTP 409"&&row.decision==="exclude",row.repo);
}
const stats={sources:trees.length,retained:screen.filter(x=>x.decision==="relevant").length,excluded:screen.filter(x=>x.decision==="exclude").length,
 cachedText:files.flatMap(d=>d.files).filter(a=>a[2]==="cached").length,extractedFiles:new Set(cards.map(c=>c.blob)).size,rawActions:cards.length};
console.log(stats);
writeFileSync("docs/reports/h2-actions.json",JSON.stringify({stats,domains,cards},null,2)+"\n");

