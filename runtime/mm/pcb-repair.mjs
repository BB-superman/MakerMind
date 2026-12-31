import {mkdirSync,writeFileSync,renameSync,readFileSync} from 'node:fs'
import {join} from 'node:path'

const families=[
 [/^open$|routeFailed|signalsConnected|UNROUTED/i,['changeOrder','reroute','replaceLayout']],
 [/short|clearance|BODY_CROSSING/i,['reroute','changeChannel','replaceLayout']],
 [/island|anchor|missingFill|neck|contact|stitch|transitionReturn|returnCorridor|referenceGap|spoke/i,['stitch','adjustPour','replaceLayout']],
 [/critical_distance|loop|decoupl/i,['movePassive','replaceLayout']],
 [/alignment|pitch|^angle$|misaligned|rowOffset|symmetry|visualBalance/i,['align','rotate','replaceLayout']],
 [/mountMargins/i,['replaceLayout']],
 [/diagonal|fragment|acute|right|bend|fold|detour/i,['adjustExit','changeChannel','reroute']],
 [/viaCount|via_|_vias/i,['changeLayer','reroute']],
 [/oversize|density|space|expanded/i,['shrink','replaceLayout']],
 [/thermal_gap|edge|keepout|access|setback/i,['replaceLayout']]
]
const sealed=i=>i.blockedTerminals?.some(p=>Number.isFinite(p.maxPossibleGapMm)&&p.maxPossibleGapMm<p.clearance)
export function actionsFor(i){
 if(sealed(i))return []
 if(i.code==='routeFailed'&&i.blockedTerminals?.some(p=>p.code==='TRAPPED_PAD_ESCAPE'&&/^R\d/i.test(p.ref)))
  return ['slidePullup','shiftEscapeGroup','replaceLayout']
 if(i.code==='routeFailed'&&i.blockedTerminals?.some(p=>p.code==='NO_LEGAL_PAD_EXIT')&&i.blockers?.length)
  return ['relievePin','shiftEscapeGroup','replaceLayout']
 if(i.code==='routeFailed'&&i.blockedTerminals?.length)return ['shiftEscapeGroup','changeChannel','replaceLayout']
 return families.find(([re])=>re.test(i.code))?.[1]??[]
}
// Physical coordinates and generated track indices are deliberately absent.
export function problemId(i){
 const ref=/^(?:track|via|pour)-\d+$/.test(i.ref)?null:i.ref
 const code=/^(open|routeFailed|UNROUTED)$/i.test(i.code)?'open':i.code
 return JSON.stringify([code,i.net??null,code==='open'?null:ref??null,i.pin??null])
}
const hard=i=>i.severity==='hard'||i.severity==='unknown'
export function issueDelta(before,after){
 const remaining=[...before],added=[],retained=[]
 for(const i of after){
  const index=remaining.findIndex(j=>problemId(i)===problemId(j)&&j.severity===i.severity)
  if(index<0)added.push(i)
  else{remaining.splice(index,1);retained.push(i)}
 }
 return {added,resolved:remaining,retained}
}
export function mayAdopt(before,after,delta){
 // A repair completing the last signal must independently clear both gates.
 // Never compare scores across a stage transition.
 if(before.rating.stage==='prePour'&&after.rating.stage==='postPour'){
  return !!before.rating.fingerprint&&before.rating.fingerprint===after.rating.fingerprint&&
   after.prePour?.fingerprint===before.rating.fingerprint&&after.prePour.passed&&
   after.rating.passed&&after.rating.checks?.locks===true&&!delta.added.some(hard)
 }
 if(before.rating.fingerprint!==after.rating.fingerprint||before.rating.stage!==after.rating.stage||
  JSON.stringify(before.rating.notApplicable)!==JSON.stringify(after.rating.notApplicable)||
  !before.rating.fingerprint||after.rating.checks?.locks!==true||delta.added.some(hard))return false
 if(before.rating.passed&&!after.rating.passed)return false
 if(before.rating.passed&&before.rating.serviceMeasurements?.some((row,i)=>{
  const next=after.rating.serviceMeasurements?.[i]
  return !next||next.distance>row.distance+1e-8
 }))return false
 return delta.resolved.some(hard)||after.rating.passed&&(!before.rating.passed||
   after.rating.score>before.rating.score||after.rating.score===before.rating.score&&
   (after.board.width*after.board.height<before.board.width*before.board.height||
   delta.resolved.length>delta.added.length))
}
function store(file,data){
 writeFileSync(file+'.tmp',JSON.stringify(data))
 renameSync(file+'.tmp',file)
}
export function resumeCheckpoint(path,fingerprint){
 const record=JSON.parse(readFileSync(path,'utf8'))
 if(!fingerprint||record.best.rating.fingerprint!==fingerprint)throw Error('修复输入已变化')
 return record
}
export function repairOffline({initial,dir,trial,limit=3,signal,resume}){
 mkdirSync(dir,{recursive:true})
 let best=resume?.best??initial
 const history=[...(resume?.history??[])],seen=new Set(history.map(j=>j.token))
 const attempted=new Map()
 for(const row of history)attempted.set(row.key,(attempted.get(row.key)??0)+1)
 while(history.length<limit){
  signal?.throwIfAborted()
  // A generic open from the evaluator must not mask a more specific route
  // diagnosis, or spend the retry budget on a proven footprint constraint.
  const failed=new Set(best.issues.filter(i=>i.code==='routeFailed').map(i=>i.net))
  const priority=i=>Number(hard(i))*4+(i.code==='routeFailed'?(actionsFor(i)[0]==='relievePin'?3:i.blockedTerminals?.length?2:1):0)
  const issues=best.issues.filter(i=>!failed.has(i.net)||!/^open$|^UNROUTED$|^signalsConnected$|^MISSING_NET_ROUTE$/i.test(i.code))
   .sort((a,b)=>priority(b)-priority(a))
  let job
  for(const issue of issues){
   const key=problemId(issue)
   if(attempted.get(key)>=3)continue
   const action=actionsFor(issue).find(a=>!seen.has(key+a))
   if(action){job={action,key,token:key+action,issue};break}
  }
  if(!job)break
  const file=join(dir,'before-'+history.length+'.json')
  store(file,{best,history})
  const row={...job,checkpoint:file,accepted:false}
  seen.add(job.token)
  attempted.set(job.key,(attempted.get(job.key)??0)+1)
  try{
   const next=trial(structuredClone(best),job.action,job.issue)
   signal?.throwIfAborted()
   if(['shiftEscapeGroup','relievePin','slidePullup'].includes(job.action))row.escapeEdit=next.algorithms?.escapeEdit
   if(next.feedback)row.remainingRoutes=next.feedback.map(({net,reason,blockedTerminals})=>({net,reason,blockedTerminals}))
   row.delta=issueDelta(best.issues,next.issues)
   row.score=next.rating.score
   if(mayAdopt(best,next,row.delta)){best=next;row.accepted=true}
  }catch(error){
   if(signal?.aborted||error.name==='AbortError')throw error
   row.error=error.message
  }
  history.push(row)
  store(join(dir,'latest.json'),{best,history})
 }
 return {...best,history}
}
