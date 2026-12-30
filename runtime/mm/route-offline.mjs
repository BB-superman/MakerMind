import {routePolicy} from './route-policy.mjs'
import {routeTree} from './route-tree.mjs'
import {findPath} from './path-search.mjs'
import {cleanRoutes} from './route-cleanup.mjs'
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
 const routed=routeTree(board,policy,findPath,options)
 const cleaned=cleanRoutes(routed.board,{...rules,keepouts:[...(rules.keepouts??[]),...rules.routeKeepouts,
  ...policy.jobs.flatMap(j=>j.spec.keepouts??[])]})
 const constraintsFailed=[]
 for(const job of policy.jobs){
  const tracks=cleaned.board.tracks.filter(t=>t.net===job.net)
  const actual=tracks.reduce((s,t)=>s+Math.hypot(t.x1-t.x2,t.y1-t.y2),0)
  const required=job.spec.maxLengthMm
  if(actual>required)constraintsFailed.push({net:job.net,code:'lengthBudget',severity:'hard',actual,required})
  if(job.spec.maxBranchMm!=null&&job.pads.length>2)
   constraintsFailed.push({net:job.net,code:'branchReview',severity:'unknown',required:job.spec.maxBranchMm})
 }
 const prePour=cleaned.board
 const failed=routed.failures.map(f=>({...f,code:'routeFailed',severity:'hard'}))
 const feedback=routed.failures.map(({net,refs,at,reason})=>({net,refs,at,reason}))
 options.signal?.throwIfAborted()
 const copper=Object.keys(rules.planes).length&&!failed.length?planCopper(prePour,rules):
  {board:prePour,issues:[]}
 const findings=[...issues,...failed,...constraintsFailed,...cleaned.issues,...copper.issues]
 return {...routed,rules,prePour,board:copper.board,feedback,changes:cleaned.changes,
  issues:findings,copper:copper.measurements,
  blocked:findings.some(i=>i.severity==='hard'||i.severity==='unknown'),productionEligible:false}
}
