import {repairBends} from "./c3-tools.mjs";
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
function attempt(src,base,bin,root,blocked){
const read=name=>JSON.parse(readFileSync(join(src,name+".json"),"utf8"));
const before=read("route-review"),source=join(src,pcb),original=hash(source);
const patched=repairBends(readFileSync(source,"utf8"),read("native-placement"),{blocked,limit:before.scope.rules.trackGapMil});
if(!patched.edits.length)return;
const work=mkdtempSync(join(root,"c3-bend-"));
copy(join(src,"C3Climate.eprj3"),join(work,"C3Climate.eprj3"));
for(const f of ["geometry","design","router","route-input"])copyFileSync(join(src,f+".json"),join(work,f+".json"));
const file=join(work,pcb);
writeFileSync(file,patched.text);
const candidate=hash(file);
const report={blocked,original,candidate,edits:patched.edits,productionEligible:false};
const save=()=>writeFileSync(join(work,"bend-review.json"),JSON.stringify(report,null,2));
save();
antennaRegions(work,bin,before.scope.rules.antenna);
checkPlacement(work,bin);
const check=JSON.parse(readFileSync(join(work,"native-placement.json"),"utf8")).check;
const after=reviewRouting(work,resolve(base),work);
const stats=r=>({fingerprint:r.scope.fingerprint,tracks:r.counts.tracks,vias:r.counts.vias,
  length:r.copper.mm,netMatch:r.netMatch,native:r.nativeDrc,drc:r.drcErrors,pad:r.padErrors,
  padWarnings:r.padWarnings,warnings:r.drcWarnings,failures:r.failures});
Object.assign(report,{before:stats(before),after:stats(after),sourceUnchanged:original===hash(source),
  candidateUnchanged:candidate===hash(file),remaining:after.copperReview.conflicts.length});
save();
return {work,report,violations:check.violations??[]};
}

export function repairCandidates(src,base,bin,root){
  const blocked=new Set(),runs=[];
  for(let i=0;i<3;i++){
    const next=attempt(src,base,bin,root,[...blocked]);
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
