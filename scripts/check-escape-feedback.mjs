import {mkdtempSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pcbReference,evaluateRouteResult} from '../runtime/mm/pcb-loop.mjs'
import {evaluateBoard} from '../runtime/mm/board-evaluation.mjs'
import {shiftEscapeGroup} from '../runtime/mm/escape-group.mjs'
import {routeOffline} from '../runtime/mm/route-offline.mjs'
import {repairOffline} from '../runtime/mm/pcb-repair.mjs'

import {join} from 'node:path'
import {tmpdir} from 'node:os'

const raw=readFileSync(process.argv[2])
const {board,rules}=JSON.parse(raw)
const budget={maxExpanded:3000,ripLimit:1}
const reference=pcbReference(board,{...rules,maxExpanded:budget.maxExpanded},budget)
const dir=mkdtempSync(join(tmpdir(),'r7-escape-'))
function trial(base,escapeEdit){
 const placement=evaluateBoard({stage:'placement',reference,board:base})
 if(!placement.passed)throw Error(JSON.stringify(placement.issues))
 const result=routeOffline(base,reference.rules,budget)
 return {base,board:result.board,...evaluateRouteResult({placement,reference,result}),
  feedback:result.feedback,expanded:result.expanded,algorithms:{escapeEdit}}
}
const initial=trial(board)
const best=repairOffline({initial,dir,limit:1,trial:(current,action,issue)=>{
 if(action!=='shiftEscapeGroup')throw Error('No group shift selected')
 const moved=shiftEscapeGroup(current.base,reference,issue)
 if(!moved)throw Error('No feasible group shift')
 return trial(moved.board,moved.escapeEdit)
}})
const summary=c=>({expanded:c.expanded,failed:c.feedback.map(f=>f.net),passed:c.rating.passed,
 stage:c.rating.stage,deferredPlanes:c.deferredPlanes,groundIssues:c.issues.filter(i=>i.net==='GND').map(i=>i.code)})
console.log(JSON.stringify({sha256:createHash('sha256').update(raw).digest('hex'),budget,dir,
 initial:summary(initial),best:summary(best),history:best.history.map(({escapeEdit,accepted,error,remainingRoutes,delta})=>
 ({escapeEdit,accepted,error,remainingRoutes,added:delta?.added.map(i=>[i.code,i.net])}))},null,2))
