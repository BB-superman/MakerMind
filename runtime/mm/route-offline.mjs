import {routePolicy} from './route-policy.mjs'
import {routeTree} from './route-tree.mjs'
import {findPath} from './path-search.mjs'
import {cleanRoutes} from './route-cleanup.mjs'
import {measureBranches} from './route-branches.mjs'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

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
 const policy=routePolicy(input,constraints)
 const {rules,issues}=policy
 const board={tracks:[],vias:[],pours:[],...input}
 if(board.tracks.length||board.vias.length||board.pours.length)
  issues.push({code:'requiresUnroutedInput',severity:'hard'})
 if(issues.some(i=>i.severity==='hard'))return {board,rules,issues,blocked:true}
 const {legs,...routed}=routeTree(board,policy,findPath,options)
 const cleaned=cleanRoutes(routed.board,{...rules,keepouts:[...(rules.keepouts??[]),...rules.routeKeepouts,
  ...policy.jobs.flatMap(j=>j.spec.keepouts??[])]},legs)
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
