import {createRequire} from "node:module";
import {isolatedGroundPads} from "./native-netdiff.mjs";
import {groundBridge,officialScripts,shortenPairs,repairBends} from "./c3-tools.mjs";
import {checkPlacement} from "./check-c3-placement.mjs";
import {reviewRouting} from "./review-c3-routing.mjs";
import {antennaRegions} from "./c3-regions.mjs";
import {readFileSync,writeFileSync,mkdirSync,readdirSync,mkdtempSync,copyFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
const hash=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const pcb="C3Climate.eprj3/pcb/PCB1.epcb2";
export function copy(a,b){
  mkdirSync(b);
  for(const f of readdirSync(a,{withFileTypes:true})){
    if(f.name===".tmp")continue;
    const x=join(a,f.name),y=join(b,f.name);
    if(f.isDirectory())copy(x,y);
    else if(f.isFile())copyFileSync(x,y);
  }
}
function attempt(src,base,bin,root,blocked,spacing){
const read=name=>JSON.parse(readFileSync(join(src,name+".json"),"utf8"));
const before=read("route-review"),source=join(src,pcb),original=hash(source);
if(before.counts.pours)throw Error("仅允许铺铜前改线");
const geometry=spacing?createRequire(import.meta.url)(join(officialScripts,"lib","drc.js")).pcbGeometry(source):undefined;
const limit=spacing?before.scope.rules.clearanceMil:before.scope.rules.trackGapMil;
const patched=spacing==="ground"?groundBridge(readFileSync(source,"utf8"),geometry,
  isolatedGroundPads(read("native-placement")),before.scope.rules):spacing==="pair"?shortenPairs(readFileSync(source,"utf8"),geometry,["USB_DM","USB_DP"],limit):repairBends(readFileSync(source,"utf8"),read("native-placement"),{blocked,limit,geometry,fanout:spacing==="fanout",viaMode:spacing==="via"});
if(spacing===true){
  const fanout=repairBends(patched.text,read("native-placement"),{limit,geometry,fanout:true,
    blocked:[...blocked,...patched.edits.flatMap(e=>e.ids)]});
  patched.text=fanout.text;
  patched.edits.push(...fanout.edits.map(e=>({...e,kind:"fanout"})));
}
if(!patched.edits.length)return;
const work=mkdtempSync(join(root,spacing==="ground"?"c3-ground-":spacing==="pair"?"c3-pair-":spacing==="fanout"?"c3-fanout-":spacing==="via"?"c3-via-":spacing?"c3-spacing-":"c3-bend-"));
copy(join(src,"C3Climate.eprj3"),join(work,"C3Climate.eprj3"));
for(const f of ["geometry","design","router","route-input"])copyFileSync(join(src,f+".json"),join(work,f+".json"));
const file=join(work,pcb);
writeFileSync(file,patched.text);
const candidate=hash(file);
const report={limit,blocked,original,candidate,edits:patched.edits,productionEligible:false};
const save=()=>writeFileSync(join(work,"bend-review.json"),JSON.stringify(report,null,2));
save();
antennaRegions(work,bin,before.scope.rules.antenna);
checkPlacement(work,bin);
const check=JSON.parse(readFileSync(join(work,"native-placement.json"),"utf8")).check;
const after=reviewRouting(work,resolve(base),work);
if(spacing==="via")report.verifiedVias=verifyMovedVias(readFileSync(source,"utf8"),readFileSync(file,"utf8"),patched.edits);
const stats=r=>({fingerprint:r.scope.fingerprint,tracks:r.counts.tracks,vias:r.counts.vias,
  d001:r.findings.D001??0,length:r.copper.mm,netMatch:r.netMatch,native:r.nativeDrc,drc:r.drcErrors,pad:r.padErrors,
  padWarnings:r.padWarnings,warnings:r.drcWarnings,failures:r.failures});
Object.assign(report,{unconnected:JSON.parse(readFileSync(join(work,"netcheck-review.json"),"utf8")).summary.unconnected,before:stats(before),after:stats(after),sourceUnchanged:original===hash(source),
  candidateUnchanged:candidate===hash(file),remaining:after.copperReview.conflicts.length});
save();
return {work,report,violations:check.violations??[]};
}

// A trial can feed a separate pour experiment, never a manufacturing release.
export function improvesSpacing({before:a,after:b,remaining,sourceUnchanged,candidateUnchanged,unconnected}){
  return sourceUnchanged&&candidateUnchanged&&a.fingerprint===b.fingerprint&&unconnected===0&&
    b.native==="passed"&&b.netMatch&&remaining===0&&b.d001<a.d001&&b.drc<a.drc&&
    b.tracks===a.tracks&&b.vias===a.vias&&b.warnings<=a.warnings&&b.padWarnings<=a.padWarnings&&
    Object.entries(b.pad).every(([key,n])=>n<=(a.pad[key]??0))&&
    b.failures.every(key=>["clearance","INTRA"].includes(key));
}

export function repairCandidates(src,base,bin,root,spacing=false,budget=3){
  const blocked=new Set(),runs=[];
  if(spacing==="pair"||spacing==="ground")budget=Math.min(budget,1);
  for(let i=0;i<Math.min(3,budget);i++){
    const next=attempt(src,base,bin,root,[...blocked],spacing);
    if(!next)break;
    runs.push(next);
    const {report:r,violations}=next;
    if(!r.sourceUnchanged||!r.candidateUnchanged||r.before.fingerprint!==r.after.fingerprint)
      throw Error("布线基线或候选已改变");
    if(r.after.native==="passed")break;
    const count=blocked.size;
    for(const v of violations)for(const id of [v.obj1,v.obj2])
      if(r.edits.some(e=>e.ids.includes(id)))blocked.add(id);
    if(count===blocked.size)break;
  }
  return runs;
}

export function verifyMovedVias(before,after,edits){
  function index(text){
    const records=new Map();
    for(const line of text.split(/\r?\n/)){
      if(!/^\{"type":"(LINE|VIA)"/.test(line))continue;
      const [head,body]=line.split("||");
      if(body&&body!=="|")records.set(JSON.parse(head).id,JSON.parse(body.replace(/\|$/,"")));
    }
    return records;
  }
  const original=index(before),current=index(after);
  return edits.filter(e=>e.via).map(({via,net,ids})=>{
    const a=original.get(via.id),b=current.get(via.id);
    const center=(v,p)=>v.centerX===p[0]&&v.centerY===p[1];
    if(!center(a,via.from)||!center(b,via.to)||a.netName!==net||b.netName!==net||
      a.holeDiameter!==b.holeDiameter||a.viaDiameter!==b.viaDiameter)throw Error("过孔属性已变化 "+via.id);
    const endpoints=(map,xy)=>{
      const points=[];
      for(const id of ids.filter(i=>i!==via.id)){
        const l=map.get(id);
        if(l.netName!==net||l.width!==original.get(id).width||l.layerId!==original.get(id).layerId)
          throw Error("走线属性已变化 "+id);
        for(const side of ["start","end"])points.push([l.layerId,l[side+"X"],l[side+"Y"]].join(","));
      }
      const anchors=[];
      for(const layer of [1,2]){
        const key=[layer,...xy].join(",");
        if(points.filter(p=>p===key).length!==1)throw Error("换层端点不匹配 "+via.id);
        points.splice(points.indexOf(key),1);
      }
      for(const p of new Set(points))if(points.filter(q=>p===q).length===1)anchors.push(p);
      if(anchors.length!==2)throw Error("过孔分支未闭合 "+via.id);
      return anchors.sort();
    };
    const anchors=endpoints(current,via.to);
    if(JSON.stringify(anchors)!==JSON.stringify(endpoints(original,via.from)))throw Error("过孔外侧端点已移动");
    return {id:via.id,net,anchors,hole:b.holeDiameter,diameter:b.viaDiameter};
  });
}
