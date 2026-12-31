import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pcbReference,evaluateRouteResult} from '../runtime/mm/pcb-loop.mjs'
import {evaluateBoard} from '../runtime/mm/board-evaluation.mjs'
import {shiftEscapeGroup} from '../runtime/mm/escape-group.mjs'
import {routeOffline,planCopper} from '../runtime/mm/route-offline.mjs'
import {renderReviewImages} from '../runtime/mm/review-images.mjs'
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
// What-if only. Never feed partial-board copper back into candidate selection.
let diagnosticFill
if(process.argv.includes('--diagnostic-fill')&&best.deferredPlanes.length){
 const trialFill=planCopper(best.board,reference.rules)
 const {measurements:m,issues,board:filled}=trialFill
 const images=await renderReviewImages(filled)
 for(const name of ['topCopper','bottomCopper'])
  writeFileSync(join(dir,name+'.png'),Buffer.from(images[name].split(',')[1],'base64'))
 const planes=best.deferredPlanes.map(net=>{
  const anchor=reference.rules.planes[net].anchor
  const group=m?.groups?.[net]?.find(g=>g.includes(anchor))
  return {net,anchor,totalPads:filled.pads.filter(p=>p.net===net).length,
   anchoredPads:group?.length??null,tracks:filled.tracks.filter(t=>t.net===net).length}
 })
 diagnosticFill={productionEligible:false,native:false,planes,coverage:m?.coverage,stitches:m?.stitches,
  issues:issues.map(({code,net,ref,severity})=>({code,net,ref,severity}))}
 writeFileSync(join(dir,'diagnostic-fill.json'),JSON.stringify({...trialFill,productionEligible:false}))
}
console.log(JSON.stringify({sha256:createHash('sha256').update(raw).digest('hex'),budget,dir,diagnosticFill,
 initial:summary(initial),best:summary(best),history:best.history.map(({escapeEdit,accepted,error,remainingRoutes,delta})=>
 ({escapeEdit,accepted,error,remainingRoutes,added:delta?.added.map(i=>[i.code,i.net])}))},null,2))
