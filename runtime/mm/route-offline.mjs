import {routePolicy} from './route-policy.mjs'
import {routeTree} from './route-tree.mjs'
import {findPath} from './path-search.mjs'
import {modulePathFinder} from './module-routes.mjs'
import {cleanRoutes} from './route-cleanup.mjs'
import {measureBranches} from './route-branches.mjs'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {probeRoutes} from './agent-solver.mjs'

export function planCopper(board,rules){
 const installed=join(process.env.LOCALAPPDATA??'','Programs','Python','Python313','python.exe')
 const python=process.env.MAKERMIND_PYTHON||(existsSync(installed)?installed:'python')
 const cmd=fileURLToPath(new URL('./plan-copper.py',import.meta.url))
 const result=spawnSync(python,['-I','-X','utf8',cmd],{input:JSON.stringify({board,rules}),
  encoding:'utf8',timeout:30000,windowsHide:true,maxBuffer:32*1024*1024})
 if(result.status!==0)return {board,issues:[{code:'copperSolver',severity:'unknown',
  reason:result.error?.message||result.stderr?.trim().split('\n').at(-1)}]}
 return JSON.parse(result.stdout)
}

// Offline geometry only. No EDA process, native DRC or manufacturing claim.
export function routeOffline(input,constraints,options={}){
 options.signal?.throwIfAborted()
 if(options.probePairs){
  const probe=probeRoutes(input,options.probePairs,constraints,options)
  return {board:input,probe,blocked:true,productionEligible:false,
   issues:[{code:'diagnosticOnly',severity:'unknown'}]}
 }
 const policy=routePolicy(input,constraints)
 const {rules,issues}=policy
 const board={tracks:[],vias:[],pours:[],...input}
 if(board.tracks.length||board.vias.length||board.pours.length)
  issues.push({code:'requiresUnroutedInput',severity:'hard'})
 if(issues.some(i=>i.severity==='hard'))return {board,rules,issues,blocked:true}
 const hints=[],search=options.preRoutes?.length?modulePathFinder(options.preRoutes,hints):findPath
 const {legs,...routed}=routeTree(board,policy,search,options)
 if(hints.length)routed.events.push(...hints)
 const cleanupRules={...rules,keepouts:[...(rules.keepouts??[]),...rules.routeKeepouts,
  ...policy.jobs.flatMap(j=>j.spec.keepouts??[])]}
 let cleaned=cleanRoutes(routed.board,cleanupRules,legs)
 // Compaction frees channels. Retry only exhausted, ordinary nets against
 // this fixed copper inventory. No displacement and no partial net commits.
 let jobs=policy.jobs.filter(j=>!j.protectedNet&&!j.pair&&
  routed.failures.some(f=>f.net===j.net&&f.reason==='SEARCH_LIMIT'))
 const grid=rules.gridMm??.25
 const coarse=Math.max(grid*1.2,Math.min(.5,grid*2))
 const passes=[...new Set([grid,grid*1.2,coarse])].map(gridMm=>({gridMm,reverse:false}))
 // Optional final escape budget applies only to unresolved signal trees.
 // Try both tree origins against already accepted copper, never rip it up.
 if(options.escapeBudget>0)for(const reverse of [false,true])
  passes.push({gridMm:reverse?grid:coarse,reverse,maxExpanded:options.escapeBudget})
 for(const {gridMm,reverse,maxExpanded=rules.maxExpanded} of passes){
  if(!jobs.length||(options.ripLimit??3)<=0||options.retryAfterCleanup===false)break
  const retry=routeTree(cleaned.board,{jobs,rules:{...rules,gridMm,maxExpanded,viaCost:(rules.viaCost??4)*.25,searchWeight:2}},
   findPath,{signal:options.signal,ripLimit:0,reverse})
  const expanded=retry.expanded
  routed.expanded+=expanded
  const recovered=jobs.filter(j=>!retry.failures.some(f=>f.net===j.net)).map(j=>j.net)
  // No path on one lattice does not rule out a path on another. Keep the
  // initial exhaustion and every retry visible, including the final blocker.
  const pending=new Map(retry.failures.map(f=>[f.net,f]))
  routed.events.push({action:'retryAfterCleanup',gridMm,reverse,maxExpanded,nets:jobs.map(j=>j.net),recovered,expanded,
   failures:retry.failures.map(({net,reason,expanded,refs})=>({net,reason,expanded,refs}))})
  routed.failures=routed.failures.map(f=>pending.has(f.net)?
   {...pending.get(f.net),initialReason:f.initialReason??f.reason}:f)
  jobs=jobs.filter(j=>['SEARCH_LIMIT','NO_PATH'].includes(pending.get(j.net)?.reason))
  if(recovered.length){
   const next=cleanRoutes(retry.board,{...cleanupRules,protectedNets:[...rules.protectedNets,
    ...policy.jobs.filter(j=>!recovered.includes(j.net)).map(j=>j.net)]},retry.legs)
   cleaned={...next,changes:cleaned.changes.concat(next.changes)}
   routed.failures=routed.failures.filter(f=>!recovered.includes(f.net))
  }
 }
 for(const hint of hints)if(hint.tracks)
  hint.retained=hint.tracks.every(t=>cleaned.board.tracks.some(q=>q.net===t.net&&q.layer===t.layer&&
   q.width===t.width&&['x1','x2','y1','y2'].every(k=>Math.abs(q[k]-t[k])<1e-7)))
 return finishOfflineRoute(policy,routed,cleaned,options)
}

// A local repair retains existing copper, but must pass the same branch,
// length, ground deferral and evidence gates as a fresh candidate.
export function reevaluateRepair(board,constraints,failures,signal,legs=[],target){
 const policy=routePolicy(board,constraints)
 const {rules}=policy
 const cleaned=cleanRoutes(board,{...rules,keepouts:[...rules.keepouts??[],...rules.routeKeepouts,
  ...policy.jobs.flatMap(j=>j.spec.keepouts??[])],protectedNets:policy.jobs
  .filter(j=>j.protectedNet||j.net!==target).map(j=>j.net)},legs)
 return finishOfflineRoute(policy,{failures},cleaned,{signal})
}
function finishOfflineRoute(policy,routed,cleaned,options){
 const {rules,issues}=policy
 routed.lengthMm=cleaned.board.tracks.reduce((s,t)=>s+Math.hypot(t.x1-t.x2,t.y1-t.y2),0)
 const constraintsFailed=[],branches=[]
 for(const job of policy.jobs){
  const tracks=cleaned.board.tracks.filter(t=>t.net===job.net)
  const actual=tracks.reduce((s,t)=>s+Math.hypot(t.x1-t.x2,t.y1-t.y2),0)
  const required=job.spec.maxLengthMm
  if(actual>required)constraintsFailed.push({net:job.net,code:'lengthBudget',severity:'hard',actual,required})
  if(job.pads.length>2&&(job.kind==='i2c'||job.spec.maxBranchMm!=null)){
   const report=measureBranches(cleaned.board,job)
   branches.push(report)
   if(report.status!=='pass'&&job.spec.maxBranchMm!=null){
    const failed=report.status==='fail'
    constraintsFailed.push({...report,code:failed?'branchBudget':'branchReview',
     severity:failed?'hard':'unknown',source:'netRules.maxBranchMm',
     repair:failed?'缩短支路或将支路器件移近主干':'核对连通性与主干两端焊盘'})
   }
  }
 }
 const prePour=cleaned.board
 const failed=routed.failures.map(f=>({...f,code:'routeFailed',severity:'hard'}))
 const feedback=routed.failures.map(({net,refs,at,reason,expanded,blockers,blockedTerminals,repair})=>
  ({net,refs,at,reason,expanded,blockers,blockedTerminals,repair}))
 options.signal?.throwIfAborted()
 const planes=Object.keys(rules.planes)
 const copper=planes.length&&!failed.length?planCopper(prePour,rules):
  {board:prePour,issues:[]}
 const deferredPlanes=failed.length?planes:(copper.deferredPlanes??[])
 const findings=[...issues,...failed,...constraintsFailed,...cleaned.issues,...copper.issues]
 return {...routed,rules,prePour,board:copper.board,feedback,changes:cleaned.changes,
  issues:findings,copper:copper.measurements,branches,deferredPlanes,
  blocked:findings.some(i=>i.severity==='hard'||i.severity==='unknown'),productionEligible:false}
}
