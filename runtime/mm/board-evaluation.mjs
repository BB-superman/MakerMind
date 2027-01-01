import { packages } from './skill-catalog.mjs'
import {createHash} from "node:crypto";
import {rateEngineering} from "./evaluation-v3.mjs";
import {arrayReview} from "./placement-community.mjs";
import {measureSymmetry} from "./placement-symmetry.mjs";
import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {skillsDirectory} from "./skills.mjs";

const load=name=>import(pathToFileURL(join(skillsDirectory(),packages.geometry,"scripts",name+".mjs")));
const [{measurePlacement},{measureProcess},{measureRouting},{evaluateCandidate}]=await Promise.all(
 ["measure-placement","measure-process","measure-routing","evaluator-v2"].map(load));
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
export const fingerprintOf=x=>createHash("sha256").update(JSON.stringify(stable(x))).digest("hex");
const sorted=items=>items.map(item=>JSON.stringify(stable(item))).sort();
function inventory(board){
 const parts=new Map(board.parts.map(p=>[p.ref,p]));
 return {
  ...(board.holes?.length?{holes:sorted(board.holes)}:{}),
  parts:sorted(board.parts.map(({ref,footprint,width,height,module,group})=>({ref,footprint,width,height,module,group}))),
  pads:sorted(board.pads.map(({id,ref,pin,net,width,height,shape,drill,drillHeight,drill_h,plated,layers,x,y,angle=0,layer})=>{
   const part=parts.get(ref)??{},rad=-(part.angle??0)*Math.PI/180;
   const dx=x-part.x,dy=y-part.y,round=v=>Math.round(v*1e6)/1e6;
   const offset=[round(dx*Math.cos(rad)-dy*Math.sin(rad)),round(dx*Math.sin(rad)+dy*Math.cos(rad))];
   return {id,ref,pin,net,width,height,shape,drill,drillHeight,drill_h,plated,layers,layer,offset,
    angle:width===height&&(drillHeight??drill_h??drill)===drill?null:round(((angle-(part.angle??0))%180+180)%180)};
  }))
 };
}

// The caller retains the reference separately. Never derive it from a trial after editing.
export function scoringReference(board,rules){
 const reference=structuredClone({revision:board.revision,inventory:inventory(board),rules,
  maxWidth:rules.maxWidth??board.width,maxHeight:rules.maxHeight??board.height});
 return {...reference,fingerprint:fingerprintOf(reference)};
}
function copperGeometry(board,rules,stage){
 const installed=join(process.env.LOCALAPPDATA??"","Programs","Python","Python313","python.exe");
 const python=process.env.MAKERMIND_PYTHON||(existsSync(installed)?installed:"python");
 const result=spawnSync(python,["-I","-X","utf8",fileURLToPath(new URL("./measure-copper.py",import.meta.url))],
  {input:JSON.stringify({board,rules,stage}),encoding:"utf8",timeout:20000,windowsHide:true,maxBuffer:16*1024*1024});
 if(result.error||result.status!==0)throw Error(result.error?.message||result.stderr.trim().split("\n").at(-1));
 return JSON.parse(result.stdout);
}
export function geometryDigest(board){
 const {returnPaths,impedance,...geometry}=board;
 return fingerprintOf(geometry);
}

// All evidence is supplied by the evaluator, never by a score from the candidate.
export function evaluateBoard({id,board,reference,stage,evidence={}}){
 const {fingerprint,...fixed}=reference;
 const {rules}=fixed;
 const issues=[],checks={},metrics={},measurements={},skip=new Set();
 if(stage!=='placement')issues.push(...powerIssues(board,rules),...routeZoneIssues(board,rules));
 const digest=geometryDigest(board);
 const origins={
  placement:"H2-L-f69aa4bfe814ef03",space:"MM-G-55197910a9180ed7",thermal:"MM-T-395c208c00c8",
  maintenance:"H2-L-c33a76c5a0dab61a",visual:"MM-R-cf5cc792f219",signal:"MM-R-5e334a6767ad8b40",
  manufacturing:"H4.3 制造装配",power:"MM-R-30a71b648e07db38",routing:"H4.3 布线与通道"
 };
 const problem=(code,actual,required,reason,repair,severity="hard")=>
  issues.push({code,severity,source:"H4.4",actual,required,reason,repair});
 const post=["postPour","final"].includes(stage);
 const planeOnly=board.tracks?.length===0&&board.pads?.length>1&&board.pads.every(p=>
  p.net&&rules.planes?.[p.net]?.anchor&&rules.planes[p.net].layers?.length)
 if(!fingerprint||fingerprintOf(fixed)!==fingerprint||board.revision!==fixed.revision||!fixed.revision)
  problem("revision",board.revision,fixed.revision,"工程版本或约束摘要不匹配","重新读取同版基线");
 if(fingerprintOf(inventory(board))!==fingerprintOf(fixed.inventory))
  problem("inventory",inventory(board),fixed.inventory,"器件、焊盘或网络发生变化","恢复原始清单和封装");
 if(board.rules&&fingerprintOf(board.rules)!==fingerprintOf(rules))
  problem("rules",board.rules,rules,"候选覆盖工艺约束","恢复冻结的工艺参数");
 if(board.width>fixed.maxWidth||board.height>fixed.maxHeight)
  problem("expanded",[board.width,board.height],[fixed.maxWidth,fixed.maxHeight],"板框超过比较范围","恢复限定尺寸");
 if(!Array.isArray(rules.locks)||!rules.planes||!Number.isInteger(rules.layers))
  problem("constraints",null,"locks, planes, layers","缺少锁定、铜面或层数约束","补齐冻结输入","unknown");
 if(rules.forbidPlaneTracks)for(const t of board.tracks??[]){
  if(Object.hasOwn(rules.planes??{},t.net))
   issues.push({code:"planeTrack",source:"MM-D-724246a8f605",severity:"hard",net:t.net,layer:t.layer,
    at:[t.x1,t.y1],actual:Math.hypot(t.x1-t.x2,t.y1-t.y2),required:0,reason:"指定平面网禁止独立走线",repair:"调整铜面和地孔"});
 }
 if(!post&&board.pours?.length)problem("stalePour",board.pours.length,0,"铺铜前存在残留铜面","使用正确阶段的输入");
 if(stage==="placement")for(const name of ["routing","signal","power"])skip.add(name);
 if(planeOnly)skip.add("routing");
 if(!rules.supplies?.length&&Array.isArray(rules.supplies))skip.add("power");
 if(rules.highSpeed?.length===0&&rules.differentialPairs?.length===0)skip.add("signal");
 for(const [field,key] of [["thermalPairs","thermal"],["access","maintenance"],["alignmentGroups","visual"]])
  if(Array.isArray(rules[field])&&!rules[field].length&&
     !(key==="visual"&&rules.silkscreen)&&!(key==="thermal"&&rules.thermalVias?.length))skip.add(key);
 const bound=x=>x?.revision===fixed.revision&&x?.digest===digest&&x?.fingerprint===fingerprint&&
  typeof x?.source==="string"&&!!x.source.trim();
 let copper;
 try{
  copper=copperGeometry(board,rules,stage);
  measurements.copper=copper;
  issues.push(...copper.issues);
 }catch(error){
  problem("copperEvidence",null,"geometry",error.message,"补齐实铜几何与求解环境","unknown");
 }
 function run(name,fn){
  try{
   const result=fn();
   measurements[name]=result.measurements;
   for(const [key,value] of Object.entries(result.metrics))if(!skip.has(key))metrics[key]=value;
   issues.push(...result.issues.filter(i=>!skip.has(i.source)));
  }catch(error){
   problem(name,null,"geometry",error.message,"核对几何输入与规则","unknown");
  }
 }
 run("placement",()=>measurePlacement(board,rules));
 if(!skip.has("visual")&&rules.alignmentGroups?.length)run("arrays",()=>{
  const review=arrayReview(board,rules);
  const penalty=Math.min(20,review.issues.length*2);
  return {measurements:review.rows,
   metrics:metrics.visual==null?{}:{visual:Math.max(0,metrics.visual-penalty)},
   issues:review.issues.map(i=>({...i,source:"visual",severity:"quality",required:i.limit,
    reason:"阵列行列、节距或对称性偏差",repair:"保留锁定、引脚距离和装配空间后调整排列"}))};
 });
 if(rules.layoutVersion===3||rules.mirrorGroups?.length)run("symmetry",()=>{
  const review=measureSymmetry(board,rules);
  return {measurements:review.rows,
   metrics:metrics.visual==null?{}:{visual:Math.max(0,metrics.visual-2*review.cost)},
   issues:review.issues.map(i=>({...i,source:"visual/symmetry",reason:"局部对称、边距或空间分布待优化"}))};
 });
 const {pours,returnPaths,impedance,...bare}=board;
 if(post&&copper&&!copper.issues.length&&bound(evidence.returnPaths))bare.returnPaths=evidence.returnPaths.rows;
 run("process",()=>measureProcess(bare,rules,stage));
 if(stage!=="placement"){
  if(bound(evidence.impedance))bare.impedance=evidence.impedance.rows;
  run("routing",()=>measureRouting(bare,rules));
 }
 const clean=code=>copper&&!copper.issues.some(i=>i.code===code);
 checks.locks=!issues.some(i=>/lock/i.test(i.code));
 checks.process=metrics.manufacturing==null?undefined:metrics.manufacturing>0;
 checks.signalsConnected=clean("open");
 checks.noShorts=clean("short");
 checks.groundConnected=post?clean("anchor")&&clean("missingFill")&&clean("open"):null;
 checks.noIslands=post?clean("island"):null;
 if(stage==="final"){
  for(const key of ["reopened","netMatch","drc","independent"]){
   const proof=evidence[key];
   const valid=bound(proof)&&(
    key==="reopened"?proof.saved===true&&proof.closed===true&&proof.reloaded===true&&proof.readbackDigest===digest:
    Array.isArray(proof.errors)&&proof.errors.length===0&&proof.complete===true);
   checks[key]=valid;
   if(!valid)problem(key,proof?.errors?.length??null,"同版完整报告","最终检查不通过或缺失","取得保存重开、网表及检查报告",bound(proof)&&proof.errors?.length?"hard":"unknown");
  }
 }
 metrics.electrical=!copper?null:copper.issues.length?0:100;
 checks.geometry=!issues.some(i=>i.severity==="hard"||i.severity==="unknown");
 for(const key of ["electrical","placement","routing","power","signal","manufacturing","space","visual","thermal","maintenance"]){
  if(!skip.has(key)&&metrics[key]==null&&!issues.some(i=>i.source===key&&i.severity==="unknown"))
   problem("missing."+key,null,key,"适用维度缺少实测依据","补齐该阶段的规则和同版几何","unknown");
 }
 const rating=rateEngineering(evaluateCandidate({id,stage,fingerprint,checks,metrics,notApplicable:[...skip]}),
  {board,rules,post,proof:bound(evidence.loops)?evidence.loops:null});
 issues.push(...rating.issues);
 return {...rating,digest,revision:fixed.revision,checks,measurements,
  issues:issues.map(i=>({ref:null,net:null,layer:null,at:null,...i,ruleId:i.source+"."+i.code,strategy:origins[i.source.split("/").at(-1)]??i.source}))};
}

import {powerIssues,routeZoneIssues} from './path-search.mjs'
