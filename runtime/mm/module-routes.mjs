import {geometry,findPath} from './path-search.mjs'
import {candidates,legal} from './route-trunk.mjs'
import {routePolicy} from './route-policy.mjs'
import {spanningTree} from './terminal-tree.mjs'

const eps=1e-7
const key=p=>JSON.stringify([p.ref,p.pin,p.id])
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const surface=p=>!p.drill&&!p.hole&&!p.throughHole&&p.width>0
const localKinds=['power','signal','i2c']
const segments=(points,{net,width,start})=>points.slice(1).map((p,i)=>({
 net,width,layer:start.layer,x1:points[i].x,y1:points[i].y,x2:p.x,y2:p.y
}))
function escape(a,b,rules){
 const angle=Math.atan2(b.y-a.y,b.x-a.x)-(a.angle??0)*Math.PI/180
 return Math.min(a.width/Math.abs(Math.cos(angle)),(a.height??a.width)/Math.abs(Math.sin(angle)))/2+
  (rules.minEscapeMm??0)
}
// A straight segment terminating at a pad may still make a bad bend with
// the previous leg. Leave those exits to tree search and its alternate roots.
function badExtension(a,b,tracks,net){
 const rays=[]
 for(const t of tracks??[]){
  if(t.net!==net||t.layer!==a.layer)continue
  for(const i of [1,2])if(Math.hypot(t['x'+i]-a.x,t['y'+i]-a.y)<eps)
   rays.push([t['x'+(3-i)]-a.x,t['y'+(3-i)]-a.y])
 }
 return rays.length===1&&(b.x-a.x)*rays[0][0]+(b.y-a.y)*rays[0][1]>=-eps
}
function usable(points,board,rules,request){
 const {start,end,width,net}=request
 if(points.length<2||!surface(start)||!surface(end)||
    start.layer!==end.layer||!Number.isInteger(start.layer)||start.layer<1||start.layer>rules.layers||
    !points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))||
    distance(start,points[0])>eps||distance(end,points.at(-1))>eps)return false
 if(distance(start,points[1])+eps<escape(start,points[1],rules)||
    distance(end,points.at(-2))+eps<escape(end,points.at(-2),rules)||
    badExtension(start,points[1],board.tracks,net)||badExtension(end,points.at(-2),board.tracks,net))return false
 // The trunk checker rounds headings to the nearest 45 degrees. Replayed
 // offsets must already be axial or diagonal before that classification.
 for(let i=1;i<points.length;i++){
  const dx=Math.abs(points[i].x-points[i-1].x),dy=Math.abs(points[i].y-points[i-1].y)
  if(Math.min(dx,dy,Math.abs(dx-dy))>eps)return false
 }
 const clear=geometry(board,rules,net,start,end)
 return legal(points,rules,(a,b,w)=>clear(a,b,w)&&clear(b,a,w),width,start.layer)
}

// Provisional centre-to-centre paths in the block's own coordinate system.
// No global board, route graph, or output copper is mutated at this stage.
export function planModuleRoutes(blocks,input,signal){
 if(!(input.minWidth>0&&input.minClearance>0&&input.layers>=1))return []
 const result=[]
 for(const {name,items,box} of blocks){
  signal?.throwIfAborted()
  if(items.length<2)continue
  const move=p=>({...p,x:p.x-box.left,y:p.y-box.top})
  const local={width:box.right-box.left,height:box.bottom-box.top,tracks:[],vias:[],
   parts:items.map(i=>move(i.part)),pads:items.flatMap(i=>i.pads.map(move))}
  const policy=routePolicy(local,input)
  const rules={...policy.rules,minEdge:0,minEdgeMm:0,keepouts:[]}
  const jobs=policy.jobs.filter(j=>!j.pair&&!j.protectedNet&&localKinds.includes(j.kind))
  for(const {net,width,pads} of jobs.sort((a,b)=>Number(b.kind==='power')-Number(a.kind==='power'))){
   for(const {start,end} of spanningTree(pads)){
    if(start.ref===end.ref||!surface(start)||!surface(end))continue
    const request={net,width,start,end}
    const points=candidates(start,end,rules,width).sort((a,b)=>a.length-b.length)
     .find(ps=>usable(ps,local,rules,request))
    if(!points)continue
    local.tracks.push(...segments(points,request))
    result.push({module:name,net,width,layer:start.layer,first:key(start),last:key(end),
     angle:start.angle??0,endAngle:end.angle??0,offsets:points.map(p=>[p.x-start.x,p.y-start.y])})
   }
  }
 }
 return result
}

// A hint may only replace a leg requested by the real tree in its normal
// phase. Swapped endpoints and quarter turns preserve the original geometry.
export function modulePathFinder(plans,events){
 const pending=new Map()
 for(const p of plans){
  pending.set(JSON.stringify([p.net,p.first,p.last]),[p,false])
  pending.set(JSON.stringify([p.net,p.last,p.first]),[p,true])
 }
 return (board,rules,request)=>{
  const {start,end,net,width,signal}=request
  signal?.throwIfAborted()
  const hit=pending.get(JSON.stringify([net,key(start),key(end)]))
  if(!hit)return findPath(board,rules,request)
  const [plan,reverse]=hit
  pending.delete(JSON.stringify([net,plan.first,plan.last]))
  pending.delete(JSON.stringify([net,plan.last,plan.first]))
  const [a,b]=reverse?[end,start]:[start,end]
  const turn=(a.angle??0)-plan.angle
  const fallback=reason=>{
   events.push({action:'moduleFallback',net,module:plan.module,reason})
   return findPath(board,rules,request)
  }
  const kind=rules.netRules?.[net]?.kind
  if(rules.protectedNets?.includes(net)||(kind&&!localKinds.includes(kind))||
     turn%90||((b.angle??0)-plan.endAngle-turn)%360||plan.layer!==a.layer||
     plan.width!==width||rules.highSpeed?.some(h=>h.net===net)||rules.differentialPairs?.some(p=>[p.p,p.n].includes(net)))
   return fallback('changed-constraints')
  const c=Math.round(Math.cos(turn*Math.PI/180)),s=Math.round(Math.sin(turn*Math.PI/180))
  const points=plan.offsets.map(([x,y])=>({x:a.x+c*x-s*y,y:a.y+s*x+c*y}))
  if(reverse)points.reverse()
  if(!usable(points,board,rules,request))return fallback('geometry')
  const tracks=segments(points,request)
  events.push({action:'moduleLeg',net,module:plan.module,turn,tracks})
  return {tracks,vias:[],expanded:0}
 }
}
