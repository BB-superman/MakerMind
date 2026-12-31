import {createHash} from "node:crypto";
import {writeFileSync,readFileSync,mkdirSync,mkdtempSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {skillsDirectory} from "./skills.mjs";
import {snapshot} from "./native-net-snapshot.mjs";
import {compareNative} from "./native-netdiff.mjs";
import {actionsFor,problemId,issueDelta} from "./pcb-repair.mjs";
export {generateCandidates} from "./placement-v2.mjs";
export {analyzeEngineeringIntent,planBoardDesign,compareEngineeringDelta} from "./engineering-intent.mjs";
export {buildComponentRelations} from "./component-relations.mjs";
export {reviewEngineeringDesign} from "./engineering-review.mjs";
export {reviewCycle} from "./review-cycle.mjs";
export const {evaluateCandidate,compareCandidates}=await import(pathToFileURL(join(skillsDirectory(),"makermind-hardware","scripts","evaluator-v2.mjs")));
const digest=data=>createHash("sha256").update(data).digest("hex");
export function resolveStrategies({layers,lowSpeed,isolated,rf,analogGround,highCurrent,climate=false}){
 const ordinary=layers===2&&lowSpeed===true&&!isolated&&!rf&&!analogGround&&!highCurrent;
 return {plane:ordinary||climate&&layers===2&&!isolated&&!analogGround&&!highCurrent?"GND":null,
  antennaKeepoutRequired:!!(climate||rf),maxDiagonalMm:ordinary||climate?3:null,router:"makermind"};
}
export function buildDesignConstraints(input){
 const data=structuredClone(input);
 return {...data,strategies:resolveStrategies(data),fingerprint:digest(JSON.stringify(data))};
}
const remedies={
 layoutTrial:["electrical","channel","balanced"],signalsConnected:["changeOrder","reroute","replaceLayout"],noShorts:["reroute","replaceLayout"],
 groundConnected:["adjustPour","stitch","replaceLayout"],noIslands:["adjustPour","stitch"],
 geometry:["align","rotate","replaceLayout"],process:["checkFootprint"],locks:[],
 longDiagonal:["adjustExit","reroute"],right:["adjustExit","reroute"],acute:["changeChannel","reroute"],
 misaligned:["align","rotate"],viaCount:["changeLayer"],oversize:["shrink"],decoupling:["movePassive"]
};
export function diagnoseFailures({checks={},issues=[]}){
 const failed=Object.keys(checks).filter(k=>checks[k]===false).map(code=>({code}));
 return [...issues,...failed].map(i=>({...i,actions:remedies[i.code]??actionsFor(i)}));
}
export function exportStrategyEvidence(path,data){
 writeFileSync(path,JSON.stringify({...data,productionEligible:false},null,2));
}
export function verifyNativeBoard(bin,project,cli,prior={}){
 const file=join(project,"pcb","PCB1.epcb2"),before=digest(readFileSync(file));
 const {sch,pcb,check,placement}=snapshot(bin,project,cli,true);
 const diff=compareNative(sch,pcb,check);
 const after=digest(readFileSync(file));
 const reopened=prior.saved===true&&prior.closed===true&&prior.sha256===before&&before===after&&
  placement.length>0&&placement.length===diff.components&&prior.placementDigest===digest(JSON.stringify(placement));
 return {before,after,diff,placement,productionEligible:false,checks:{
  reopened,
  metadataMatch:!diff.metadata.length,netMatch:diff.matchedPins>0&&!diff.parts.length&&!diff.pins.length,
  drc:check.state==="passed"&&check.totalCount===0&&Array.isArray(check.violations)&&check.violations.length===0}};
}
// Every transform operates on a disposable copy. No mutation of the selected version.
export async function repairCandidate({candidate,inspect,actions,dir,signal}){
 mkdirSync(dir,{recursive:true});
 const work=mkdtempSync(join(dir,"repair-")),history=[],seen=new Set(),counts=new Map();
 let best=structuredClone(candidate),input=await inspect(best),rating=evaluateCandidate(input);
 const fingerprint=input.fingerprint;
 for(let n=0;n<36&&!rating.passed;n++){
  signal?.throwIfAborted();
  const jobs=diagnoseFailures(input).flatMap(issue=>issue.actions.map(action=>{
   const key=problemId(issue);
   return {issue,action,key,token:key+action};
  }));
  const job=jobs.find(j=>Object.hasOwn(actions,j.action)&&!seen.has(j.token)&&(counts.get(j.key)??0)<3);
  if(!job)break;
  seen.add(job.token);counts.set(job.key,(counts.get(job.key)??0)+1);
  const checkpoint=join(work,n+".json");
  writeFileSync(checkpoint,JSON.stringify(best));
  const row={checkpoint,action:job.action,issue:job.issue,accepted:false};
  history.push(row);
  try{
   const trial=await actions[job.action](structuredClone(best),job.issue,signal);
   const next=await inspect(trial),score=evaluateCandidate(next);
   row.rating=score;
   if(next.fingerprint!==fingerprint||next.stage!==input.stage||!fingerprint)throw Error("工程约束发生变化");
   const keys=Object.keys(input.checks);
   row.delta=issueDelta(input.issues??[],next.issues??[]);
   const regression=row.delta.added.some(i=>i.severity!=="quality")||next.notApplicable?.join()!==input.notApplicable?.join()||keys.some(k=>input.checks[k]===true&&next.checks[k]!==true)||
    Object.keys(next.checks).some(k=>next.checks[k]===false&&input.checks[k]!==false);
   const improved=keys.some(k=>input.checks[k]===false&&next.checks[k]===true);
   if(!regression&&next.checks.locks===true&&(improved||compareCandidates(score,rating)<0)){
    best=trial;input=next;rating=score;row.accepted=true;
   }
  }catch(e){signal?.throwIfAborted();row.error=e.message}
  exportStrategyEvidence(join(work,"history.json"),{history,fingerprint});
 }
 return {candidate:best,rating,history,previewOnly:!rating.passed||rating.stage!=="final",productionEligible:false};
}

