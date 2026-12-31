import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdirSync,mkdtempSync} from 'node:fs'
import {scoringReference,evaluateBoard,geometryDigest} from './board-evaluation.mjs'
import {planBoardDesign} from './engineering-intent.mjs'
import {routePolicy} from './route-policy.mjs'
import {routeOffline,reevaluateRepair} from './route-offline.mjs'
import {relievePin,slidePullup} from './pin-relief.mjs'
import {orientationOptions,preferOrientation,routeCost} from './route-orientation.mjs'
import {shiftEscapeGroup} from './escape-group.mjs'
import {repairOffline,issueDelta,resumeCheckpoint} from './pcb-repair.mjs'
import {generateCandidates,resolveStrategies,buildDesignConstraints,compareCandidates,
 exportStrategyEvidence,diagnoseFailures} from './design-loop.mjs'

const compact=({measurements,...rating})=>rating
const area=x=>x.board.width*x.board.height
const blocking=i=>['hard','unknown'].includes(i.severity)
export function comparePcb(a,b){
 if(a.rating.stage!==b.rating.stage&&a.rating.fingerprint&&a.rating.fingerprint===b.rating.fingerprint){
  // Rank diagnostic progress only. Scores from different stages are incomparable.
  const stages=['placement','prePour','postPour','final']
  return stages.indexOf(b.rating.stage)-stages.indexOf(a.rating.stage)
 }
 if(a.rating.passed&&b.rating.passed&&a.rating.fingerprint===b.rating.fingerprint&&
    a.rating.stage===b.rating.stage&&a.rating.notApplicable.join()===b.rating.notApplicable.join()){
  const delta=b.rating.metrics?.services-a.rating.metrics?.services
  if(Number.isFinite(delta)&&delta!==0)return delta
 }
 const ranked=compareCandidates(a.rating,b.rating)
 if(!a.rating.passed&&!b.rating.passed&&a.rating.stage==='prePour'){
  const failures=c=>c.issues.filter(i=>i.severity==='hard')
  const open=i=>i.net&&['open','routeFailed'].includes(i.code)
  const violations=c=>failures(c).filter(i=>!open(i)).length
  const disconnected=c=>new Set(failures(c).filter(open).map(i=>i.net)).size
  const delta=violations(a)-violations(b)||disconnected(a)-disconnected(b)
  if(delta)return delta
 }
 return ranked||
  a.issues.filter(blocking).length-b.issues.filter(blocking).length||
  area(a)-area(b)||a.expanded-b.expanded
}
export function pcbReference(board,input,budget){
 const rules=planBoardDesign(board,input)
 rules.locks=[...(rules.locks??[])]
 for(const {ref,x,y,angle=0,layer,locked} of board.parts)
  if(locked&&!rules.locks.some(l=>l.ref===ref))rules.locks.push({ref,x,y,angle,layer})
 const strategy=resolveStrategies(rules)
 const normalized=routePolicy(board,rules).rules
 const fixed=buildDesignConstraints({...normalized,budget,strategyVersion:'R3',strategy,
  maxWidth:Math.min(board.width??Infinity,rules.maxWidth??Infinity),
  maxHeight:Math.min(board.height??Infinity,rules.maxHeight??Infinity),
  roles:board.parts.map(({ref,role,allowedAngles,throughHole})=>({ref,role,allowedAngles,throughHole})).sort((a,b)=>a.ref.localeCompare(b.ref))})
 delete fixed.fingerprint
 return scoringReference(board,fixed)
}
export function evaluateRouteResult({id,reference,placement,result}){
 const evaluate=(stage,board)=>compact(evaluateBoard({id,board,stage,reference}))
 const prePour=result.prePour?evaluate('prePour',result.prePour):null
 const deferredPlanes=result.deferredPlanes??[]
 const post=prePour!=null&&!deferredPlanes.length
 const rating=post?evaluate('postPour',result.board):{...(prePour??placement)}
 const issues=[...rating.issues,...result.issues,...(post?prePour.issues.filter(blocking):[]),
  ...(prePour?placement.issues.filter(blocking):[])]
 if(!post||!placement.passed||!prePour.passed||result.blocked||issues.some(blocking)){
  rating.passed=false
  rating.gatesPassed=false
  rating.blockers=[...new Set([...rating.blockers,...issues.filter(blocking).map(i=>i.code),
   ...(deferredPlanes.length?['pourDeferred']:[])])]
 }
 return {prePour,rating,issues,deferredPlanes}
}
export function runPcbLoop({board,rules,checkpointDir,signal,budget={},resumePath,moduleLayout}){
 signal?.throwIfAborted()
 const limits={frameLimit:8,grid:7,limit:16,ripLimit:3,repairLimit:3,orientationLimit:2,...budget}
 const reference=pcbReference(board,rules,limits)
 const parent=checkpointDir??tmpdir()
 mkdirSync(parent,{recursive:true})
 const dir=mkdtempSync(join(parent,'pcb-'))
 const resume=resumePath?resumeCheckpoint(resumePath,reference.fingerprint):null
 const layouts=generateCandidates(board,reference.rules,{...limits,signal})
 const placements=layouts.filter(p=>p.feasible)
 // Keep the mechanics-qualified arrangement in the routing competition.
 // It still has to pass the same placement and copper checks as every trial.
 if(moduleLayout&&!['tracks','vias','pours'].some(k=>board[k]?.length)&&
    evaluateBoard({id:'moduleSeed',board,reference,stage:'placement'}).passed)
  placements.unshift({id:'moduleSeed',board,placementVariant:moduleLayout.variant,preRoutes:moduleLayout.preRoutes,
   pools:{selected:'moduleSeed',modules:moduleLayout.modules}})
 const rejected=layouts.filter(p=>!p.feasible)
 const cache=new Map()
 function run(layout,id,action,issue){
  const base=layout.board
  const r={...reference.rules}
  const route={ripLimit:limits.ripLimit,escapeBudget:limits.escapeBudget,signal}
  if(!action)route.preRoutes=layout.preRoutes
  if(action==='changeOrder')route.order=[issue.net]
  if(action==='reroute')route.reverse=true
  if(action==='changeChannel')r.gridMm=(r.gridMm??.25)*.75
  if(action==='adjustExit')r.minEscapeMm=(r.minEscapeMm??0)+r.minWidth
  if(action==='changeLayer')r.viaCost=(r.viaCost??4)*2
  if(action==='stitch')r.stitchMode='interior'
  if(action==='adjustPour')r.pourMarginMm=r.minClearance*.15
  const key=geometryDigest({base,action,net:issue?.net,preRoutes:route.preRoutes})
  const placementEvidence={placementVariant:layout.placementVariant,pools:layout.pools,visual:layout.visual,symmetry:layout.symmetry,servicePaths:layout.servicePaths,serviceEdits:layout.serviceEdits,escapeEdit:layout.escapeEdit}
  if(cache.has(key)){
   const saved=structuredClone(cache.get(key))
   return {...saved,id,layout:layout.id,algorithms:{...saved.algorithms,...placementEvidence},
    rating:{...saved.rating,id},placement:{...saved.placement,id},prePour:saved.prePour&&{...saved.prePour,id}}
  }
  const evaluate=(stage,b)=>compact(evaluateBoard({id,board:b,stage,reference}))
  signal?.throwIfAborted()
  const placement=evaluate('placement',base)
  const result=placement.passed?routeOffline(base,r,route):{board:base,issues:[],expanded:0}
  signal?.throwIfAborted()
  const {prePour,rating,issues,deferredPlanes}=evaluateRouteResult({id,reference,placement,result})
  const record={id,layout:layout.id,base,board:result.board,rating,issues,placement,prePour,deferredPlanes,
   algorithms:{...placementEvidence,congestion:result.congestion,corridors:result.copper?.corridors,branches:result.branches},
   expanded:result.expanded??0,feedback:result.feedback,changes:result.changes,events:result.events,
   diagnosis:diagnoseFailures({issues}),productionEligible:false}
  cache.set(key,structuredClone(record))
  return record
 }
 const initial=placements.map(p=>{
  const original=run(p,p.id)
  if(!original.prePour||!limits.orientationLimit)return original
  let best=original,expanded=original.expanded
  const trials=[]
  for(const option of orientationOptions(p.board,original.board,reference.rules).slice(0,limits.orientationLimit)){
   const trial=run({...p,board:option.board},p.id)
   expanded+=trial.expanded
   const accepted=preferOrientation(best,trial)
   trials.push({ref:option.ref,angle:option.angle,accepted,cost:routeCost(trial.board)})
   if(accepted)best=trial
  }
  return {...best,expanded,algorithms:{...best.algorithms,orientation:{before:routeCost(original.board),trials}}}
 })
 if(resume){
  const saved=resume.best
  if(!initial.some(c=>c.id===saved.id)||!placements.some(p=>p.id===saved.layout)||
   geometryDigest(saved.board)!==saved.rating.digest)throw Error('检查点与当前候选不一致')
  const checked=evaluateBoard({id:saved.id,board:saved.board,stage:saved.rating.stage,reference})
  if(saved.rating.passed&&!checked.passed)throw Error('恢复时复核未通过')
 }
 const candidates=initial.map(initial=>repairOffline({initial,signal,dir:join(dir,initial.id),
  limit:limits.repairLimit,resume:resume?.best.id===initial.id?resume:null,
  trial:(best,action,issue)=>{
   if(action==='relievePin'||action==='slidePullup'){
    const repair=(action==='relievePin'?relievePin:slidePullup)(best.board,reference,issue,signal)
    if(!repair)throw Error('未找到能保留电源、封装净距和既有信号的引脚出口')
    const remaining=best.issues.filter(i=>i.code==='routeFailed'&&i.net!==issue.net)
    const result=reevaluateRepair(repair.board,reference.rules,remaining,signal,repair.legs,issue.net)
    const base=repair.base??best.base
    const placement=compact(evaluateBoard({id:best.id,board:base,reference,stage:'placement'}))
    const review=evaluateRouteResult({id:best.id,reference,placement,result})
    return {...best,...review,base,placement,board:result.board,feedback:result.feedback,
     changes:[...best.changes,...result.changes],
     expanded:best.expanded+repair.expanded,diagnosis:diagnoseFailures({issues:review.issues}),
     algorithms:{...best.algorithms,escapeEdit:repair.edit,branches:result.branches},
     events:[...best.events,{action,net:issue.net,expanded:repair.expanded}]}
   }
   if(action==='shiftEscapeGroup'){
    const moved=shiftEscapeGroup(best.base,reference,issue,signal)
    if(!moved)throw Error('板边无满足机械、锁定与滤波回路约束的平移位置')
    return run({id:best.layout,...moved},best.id,action,issue)
   }
   const current={id:best.layout,board:best.base,...best.algorithms}
   const target={align:'balanced',rotate:'channel',movePassive:'electrical',shrink:'compact',
    replaceLayout:'channel'}[action]
   const pool=action==='replaceLayout'&&best.feedback?.length?
    generateCandidates(board,reference.rules,{...limits,signal,feedback:best.feedback}).filter(p=>p.feasible):placements
   const alternatives=pool.filter(p=>geometryDigest(p.board)!==geometryDigest(current.board))
   const selected=target?alternatives.find(p=>p.id===target)??alternatives[0]:current
   if(!selected)throw Error('无其他可行布局')
   return run(selected,best.id,action,issue)
  }}))
 candidates.sort(comparePcb)
 const winner=candidates.find(c=>c.rating.stage==='postPour'&&c.rating.passed)??null
 const diagnostic=winner?null:candidates[0]??null
 const comparisons=candidates.slice(1).map(c=>({from:c.id,to:candidates[0].id,
  ...issueDelta(c.issues,candidates[0].issues)}))
 const result={reference,candidates,winner,diagnostic,rejected,comparisons,dir,productionEligible:false}
 exportStrategyEvidence(join(dir,'summary.json'),{reference,comparisons,
  selected:winner?.id??null,diagnostic:diagnostic?.id??null,rejected,
  candidates:candidates.map(({id,layout,rating,history,issues,algorithms,deferredPlanes})=>({id,layout,rating,history,issues,algorithms,deferredPlanes}))})
 return result
}
