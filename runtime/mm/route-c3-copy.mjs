import {copyFileSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {routeIndependent} from "./c3-independent-route.mjs";
import {pourCopy,previewGround} from "./c3-pour.mjs";
import {checkedC3Route} from "./c3-mm-adapter.mjs";
import {repairCandidates,improvesSpacing} from "./c3-bend-repair.mjs";
import {checkPlacement} from "./check-c3-placement.mjs";
import {reviewRouting} from "./review-c3-routing.mjs";
import {antennaRegions,verifyRegions} from "./c3-regions.mjs";
import {routeScope} from "./c3-tools.mjs";
const base=resolve(process.argv[2]),bin=process.argv[3];
const report=JSON.parse(readFileSync(join(base,"build-report.json"),"utf8"));
if(report.pcb.mode!=="placed-only"||report.pcb.tracks||!report.netcheck.match)throw Error("Expected placed-only PCB");
const work=process.argv[5]?resolve(process.argv[5]):mkdtempSync(resolve("local-data/c3-route-"));
console.log(work);
const project=join(work,"C3Climate.eprj3");
function clone(src,dst){
  mkdirSync(dst);
  for(const entry of readdirSync(src,{withFileTypes:true})){
    if(entry.name===".tmp")continue;
    const a=join(src,entry.name),b=join(dst,entry.name);
    if(entry.isDirectory())clone(a,b);
    else if(entry.isFile())copyFileSync(a,b);
  }
}
clone(join(base,"C3Climate.eprj3"),project);
const geometryRoot=process.argv[4]||base;
copyFileSync(join(geometryRoot,"geometry.json"),join(work,"geometry.json"));
copyFileSync(join(base,"design.json"),join(work,"design.json"));
const placement=JSON.parse(readFileSync(join(base,"placement.json"),"utf8"));
if(placement.offlineDiagnostics)throw Error("离线候选未通过，保留诊断并停止布线");
const zone=placement.antennaKeepoutMil;
const input=name=>JSON.parse(readFileSync(join(work,name+".json"),"utf8"));
const scope=routeScope(input("design"),input("geometry"),placement,readFileSync(join(project,"pcb","PCB1.epcb2")));
writeFileSync(join(work,"route-input.json"),JSON.stringify(scope,null,2));
function verify(create){
  const regions=antennaRegions(work,bin,zone,create);
  const text=readFileSync(join(project,"pcb","PCB1.epcb2"),"utf8");
  if(!verifyRegions(text,zone,regions))throw Error("Antenna regions missing or changed");
}
const offline=placement.offlineRoute?checkedC3Route(
  JSON.parse(readFileSync(join(base,"pcb-loop-winner.json"),"utf8")),
  input("design"),input("geometry"),placement):undefined;
verify(true);
await routeIndependent(work,zone,offline);
if(offline){
  const preview=await previewGround(project,bin,input("design").board,zone);
  writeFileSync(join(work,"pcb-loop-ground.json"),JSON.stringify(preview,null,2));
  if(!preview.fillsVerified)throw Error("GND 原生填充未通过重开核对");
}
verify(false);
checkPlacement(work,bin);
let result=reviewRouting(work,base,work);
let pourSource=work,remainingAttempts=3;
if(!offline&&result.nativeDrc==="failed"&&result.netMatch&&result.regionsVerified&&result.placement.placementMatches){
  const log={runs:[],adopted:false};
  try{
    log.runs=repairCandidates(work,base,bin,work,"ground",1);
    remainingAttempts-=log.runs.length;
    const candidate=log.runs[0];
    if(candidate){
      const after=JSON.parse(readFileSync(join(candidate.work,"route-review.json"),"utf8"));
      const report=candidate.report;
      if(report.unconnected===0&&after.nativeDrc==="passed"&&after.netMatch&&after.placement.placementMatches&&
         after.regionsVerified&&!after.antennaConflicts.length&&after.nativePins===result.scope.pins&&
         !after.pinDifferences.length&&!after.missingParts.length&&after.drcErrors<=result.drcErrors&&
         after.copperReview.conflicts.length<=result.copperReview.conflicts.length&&
         Object.entries(after.padErrors).every(([key,n])=>n<=(result.padErrors[key]??0))){
        result=after;
        pourSource=candidate.work;
        log.adopted=true;
      }
    }
  }catch(error){log.error=error.message}
  writeFileSync(join(work,"ground-candidates.json"),JSON.stringify(log,null,2));
}
const routed=pourSource;
if(!offline&&result.copperReview.conflicts.length&&result.nativeDrc==="passed"){
  const log={runs:[],adopted:false};
  try{
    log.runs=repairCandidates(routed,base,bin,routed,false,remainingAttempts);
    remainingAttempts-=log.runs.length;
    const last=log.runs.at(-1);
    if(last?.report.after.native==="passed"&&last.report.after.netMatch&&last.report.remaining===0&&
      last.report.after.drc<=result.drcErrors)pourSource=last.work;
  }catch(error){log.error=error.message}
  writeFileSync(join(routed,"bend-candidates.json"),JSON.stringify(log,null,2));
}
if(!offline&&result.nativeDrc==="passed"&&result.netMatch&&result.regionsVerified&&!result.counts.pours&&
   (!result.copperReview.conflicts.length||pourSource!==routed)){
  if(result.findings.D001&&remainingAttempts>0){
    const spacing={runs:[],selectedForPour:false,adopted:false};
    try{
      spacing.runs=repairCandidates(pourSource,base,bin,work,true,remainingAttempts);
      remainingAttempts-=spacing.runs.length;
      const trial=spacing.runs.at(-1);
      if(trial&&improvesSpacing(trial.report)){
        spacing.selectedForPour=true;
        pourSource=trial.work;
      }
      if(remainingAttempts>0){
        const viaRuns=repairCandidates(pourSource,base,bin,work,"via",remainingAttempts);
        spacing.viaRuns=viaRuns;
        const via=viaRuns.at(-1);
        if(via&&improvesSpacing(via.report)){
          spacing.viaSelectedForPour=true;
          pourSource=via.work;
        }
      }
    }catch(error){spacing.error=error.message}
    writeFileSync(join(routed,"spacing-candidates.json"),JSON.stringify(spacing,null,2));
  }
  let log;
  try{
    const candidate=pourCopy(pourSource,base,bin,work);
    log={...candidate,adopted:false};
  }catch(error){log={error:error.message,adopted:false}}
  writeFileSync(join(routed,"pour-candidate.json"),JSON.stringify(log,null,2));
}
console.log(result);
if(result.failures.length)process.exitCode=2;
