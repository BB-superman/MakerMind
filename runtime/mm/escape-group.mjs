import {measureServicePaths} from './service-path.mjs'
import {evaluateBoard} from './board-evaluation.mjs'

// Translate the complete filter group, retaining the original pin vectors.
// Proposals are made on untracked layout inputs and always require full rerouting.
export function shiftEscapeGroup(base,reference,issue,signal){
 const {rules}=reference
 const pin=issue.blockedTerminals?.find(p=>!Number.isFinite(p.maxPossibleGapMm))
 if(!pin||!base.parts.some(p=>p.ref===pin.ref))return null
 const refs=new Set([pin.ref])
 const filters=(rules.criticalPairs??[]).filter(p=>p.kind==='filter')
 for(let n=0;n!==refs.size;){
  n=refs.size
  for(const {a,b} of filters)if(refs.has(a.ref)||refs.has(b.ref)){
   refs.add(a.ref)
   refs.add(b.ref)
  }
 }
 if([...(rules.locks??[]),...(rules.access??[]),...base.parts.filter(p=>p.locked||p.antenna)]
    .some(p=>refs.has(p.ref)))return null
 const pitch=pin.width+pin.clearance
 if(!(pitch>0&&Number.isFinite(pitch)))return null
 const directions=[[pin.x,1,0],[base.width-pin.x,-1,0],[pin.y,0,1],[base.height-pin.y,0,-1]]
 directions.sort((a,b)=>a[0]-b[0])
 const before=measureServicePaths(base,rules,{signal})
 for(const [distance,u,v] of directions){
  if(distance>(rules.minEdgeMm??rules.minEdge??0)+3*pitch)break
  const steps=pin.code==='TRAPPED_PAD_ESCAPE'?[1,1.5,2,2.5,3].filter(s=>pitch*s>=pin.minimumShiftMm):[1,1.5,.75]
  for(const step of steps){
   signal?.throwIfAborted()
   const dx=pitch*step*u,dy=pitch*step*v
   const translate=p=>refs.has(p.ref)?{...p,x:p.x+dx,y:p.y+dy}:p
   const board={...base,parts:base.parts.map(translate),pads:base.pads.map(translate)}
   if(!evaluateBoard({stage:'placement',reference,board}).passed)continue
   const servicePaths=measureServicePaths(board,rules,{signal})
   if(before.some((p,i)=>p.pathMm!=null&&(servicePaths[i].pathMm==null||
     servicePaths[i].pathMm>p.pathMm+1e-7||servicePaths[i].vias>p.vias)))continue
   return {board,servicePaths,escapeEdit:{net:issue.net,pin:pin.pin,ref:pin.ref,refs:[...refs],dx,dy}}
  }
 }
 return null
}
