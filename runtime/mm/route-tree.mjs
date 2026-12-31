// Bounded negotiated routing. A failed terminal never commits a partial net.
// Only copper created by this call can be ripped up.
const length=t=>Math.hypot(t.x2-t.x1,t.y2-t.y1)
const distance=(x,y,t)=>{
 const dx=t.x2-t.x1,dy=t.y2-t.y1
 const f=Math.max(0,Math.min(1,((x-t.x1)*dx+(y-t.y1)*dy)/(dx*dx+dy*dy||1)))
 return Math.hypot(x-t.x1-f*dx,y-t.y1-f*dy)
}
import {routeHistory} from './route-history.mjs'
import {spanningTree} from './terminal-tree.mjs'
import {routeTreeLeg} from './tree-access.mjs'
const append=(b,r)=>({...b,tracks:[...b.tracks,...r.tracks],vias:[...b.vias,...r.vias]})
const center=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const phase=j=>j.kind==='power'?0:j.pair||j.kind==='usb'?1:2
export function priorityOrder(jobs,order=[]){
 const rank=j=>order.includes(j.net)?10000-order.indexOf(j.net):j.priority
 const remaining=new Set(jobs),queue=[]
 for(const job of [...jobs].sort((a,b)=>phase(a)-phase(b)||rank(b)-rank(a)||b.pads.length-a.pads.length)){
  if(!remaining.delete(job))continue
  if(job.pair){
   const other=jobs.find(j=>j.net===(job.net===job.pair.p?job.pair.n:job.pair.p))
   if(remaining.delete(other)){
    // The inner, shorter lane has less room to detour. Respect an explicit
    // priority or user order before using geometry to break a tie.
    const span=({pads:[a,b]})=>Math.hypot(a.x-b.x,a.y-b.y)
    if(rank(job)===rank(other)&&job.pads.length===2&&other.pads.length===2&&span(other)<span(job))
     queue.push(other,job)
    else queue.push(job,other)
    continue
   }
  }
  queue.push(job)
 }
 return queue
}
function segment(a,b){return {x1:a.x,y1:a.y,x2:b.x,y2:b.y}}
export function routeTree(board,policy,findPath,{signal,order=[],ripLimit=3,reverse=false}={}){
 const {rules,jobs}=policy
 const congestion=routeHistory(rules.gridMm)
 const accepted=new Map(),events=[],failures=[],deferred=[]
 let expanded=0
 const queue=priorityOrder(jobs,order)
 const materialize=()=>[...accepted.values()].reduce(append,board)
 function attempt(job,flip,avoid=[],alternate=false,pairRetry=false,detour=undefined){
  const {net,width,pair,spec}=job
  const initial=materialize()
  let current=initial
  const tracks=[],vias=[],legs=[]
  const twin=pair&&!pair.inferred?initial.tracks.filter(t=>t.net===(net===pair.n?pair.p:pair.n)):[]
  const isolated=[...rules.keepouts??[],...rules.routeKeepouts??[],...spec.keepouts??[]]
   .filter(z=>!z.allowNets?.includes(net))
  if(job.kind==='power'&&!alternate){
   for(const j of jobs.filter(j=>j.pair||j.kind==='usb'))for(const p of j.pads){
    const chip=board.parts?.find(c=>c.ref===p.ref&&/^(IC|U)\d/i.test(c.ref))
    if(!chip)continue
    const dx=p.x-chip.x,dy=p.y-chip.y
    const vertical=Math.abs(dy)>Math.abs(dx)
    const len=2*(j.width+rules.minClearance+(rules.viaDiameter??.6))
    isolated.push({x:p.x+(vertical?0:Math.sign(dx)*len/2),y:p.y+(vertical?Math.sign(dy)*len/2:0),
     width:vertical?j.width:len,height:vertical?len:j.width,layer:p.layer})
   }
  }
  const routing={...rules,keepouts:isolated}
  if(detour!==undefined)routing.maxDetourMm=detour
  // Re-sample the escape corridor from the other end. Copper dimensions,
  // layer restrictions and pair constraints stay identical.
  if(pairRetry)routing.gridMm=Math.max(rules.gridMm??.25,Math.min(.5,width+rules.minClearance))
  if(pair?.inferred)routing.searchWeight=rules.searchWeight??2
  if(alternate&&!job.protectedNet){
   routing.searchWeight=rules.searchWeight??2
   routing.viaCost=rules.viaCost??2
  }
  const pitch=width+rules.minClearance
  // Penalise paths entering scarce exits of nets still to be routed.
  const exits=queue.filter(j=>!accepted.has(j.net)&&j!==job).flatMap(j=>j.pads)
  function history(x,y,layer){
   let penalty=congestion.penalty(net,x,y,layer)
   for(const p of exits)if((p.layer===layer||p.drill)&&Math.abs(x-p.x)<pitch*2&&Math.abs(y-p.y)<pitch*2)
    penalty+=.4
   for(const t of avoid)if(t.layer===layer&&distance(x,y,t)<pitch)penalty+=2
   if(twin.length){
    let deviation=Infinity
    for(const t of twin)if(t.layer===layer){
     const gap=distance(x,y,t)-(width+t.width)/2
     deviation=Math.min(deviation,Math.max(0,(pair.minGapMm??rules.minClearance)-gap,gap-(pair.maxGapMm??pitch)))
    }
    penalty+=Math.min(4,deviation*4)
   }
   return penalty
  }
  const bus=job.kind==='power'&&!pair?powerBus(initial,routing,job):null
  const joined=new Set(bus?.pads)
  if(bus){tracks.push(...bus.tracks);vias.push(...bus.vias);current=append(initial,{tracks,vias})}
  if(job.kind==='power')routing.bendCost=rules.bendCost??1.2
  for(const {start,end} of spanningTree(job.pads,flip,joined)){
   signal?.throwIfAborted()
   const feedback=congestion.record(net,start,end)
   const connected=job.protectedNet?[]:[...joined]
   // Count distinct rejected grid cells, not A* visits or repeated directions.
   const blockers=new Map(),step=rules.gridMm??.25
   routing.onCopperBlock=(other,x,y,layer)=>{
    if(!accepted.has(other))return
    if(!blockers.has(other))blockers.set(other,new Set())
    blockers.get(other).add([layer,Math.round(x/step),Math.round(y/step)].join(':'))
   }
   const request={net,width,start,end,history,signal,connected,reject:feedback.reject}
   let leg=alternate?routeTreeLeg(findPath,current,routing,request,tracks):findPath(current,routing,request)
   // Retry the requested pad pair before moving either endpoint to a tap.
   // Keep width, clearance, via and keepout policy unchanged.
   const coarse=Math.min(.4,pitch)
   if(job.kind==='power'&&leg.reason==='SEARCH_LIMIT'&&step<coarse&&ripLimit>0){
    expanded+=leg.expanded??0
    leg=findPath(current,{...routing,gridMm:coarse},request)
    events.push({action:'powerResample',net,gridMm:coarse,start:start.ref,end:end.ref,
     expanded:leg.expanded,reason:leg.reason})
   }
   if(leg.reason&&job.kind==='power'&&tracks.length){
    const dist=p=>Math.hypot(p.x-end.x,p.y-end.y)
    const taps=tracks.flatMap(t=>[1,2].map(i=>({x:t['x'+i],y:t['y'+i],net,layer:t.layer})))
    const unique=[...new Map(taps.map(t=>[[t.layer,t.x,t.y].join(),t])).values()]
    const locator=isolated.some(z=>z.kind==='locator'&&z.owner===end.ref)
    for(const tap of unique.sort((a,b)=>dist(a)-dist(b)).slice(0,6)){
     expanded+=leg.expanded??0
     leg=locator?findPath(current,{...routing,gridMm:Math.max(step,Math.min(.4,pitch))},
      {...request,start:end,end:tap,connected:[]}):findPath(current,routing,{...request,start:tap,connected:[]})
     if(!leg.reason)break
    }
   }
   expanded+=leg.expanded??0
   if(leg.reason){
    if(['NO_PATH','SEARCH_LIMIT'].includes(leg.reason))feedback.miss()
    return {reason:leg.reason,net,start,end,at:center(start,end),expanded:leg.expanded,
     blockedTerminals:leg.blockedTerminals,
     blockers:[...blockers].map(([net,cells])=>({net,cells:cells.size})).sort((a,b)=>b.cells-a.cells)}
   }
   joined.add(start);joined.add(end)
   if(!job.protectedNet&&!pair&&!spec.maxLengthMm&&!leg.vias.length&&leg.tracks.length>=3)
    legs.push({net,tracks:leg.tracks})
   tracks.push(...leg.tracks);vias.push(...leg.vias)
   current=append(current,leg)
  }
  return {tracks,vias,legs}
 }
 for(const job of queue){
  signal?.throwIfAborted()
  if(deferred.length&&phase(deferred[0].job)!==phase(job))flushDeferred()
  // Bound a short competing signal before accepting a board-scale detour.
  // Reorder only movable peers. Never relax an explicit search envelope.
  const corridor=job.kind==='signal'&&job.pads.length===2&&!job.protectedNet&&!job.pair&&
   rules.maxDetourMm==null&&rules.autoCorridor!==false&&ripLimit>0&&
   !rules.highSpeed?.some(h=>h.net===job.net)&&
   queue.some(q=>accepted.has(q.net)&&phase(q)===phase(job)&&!q.protectedNet)
    ?4*(rules.gridMm??.25):undefined
  let result=attempt(job,reverse,[],false,false,corridor)
  const limited=corridor!==undefined&&result.reason&&result.blockers.length>0
  if(corridor!==undefined&&result.reason&&!limited)result=attempt(job,reverse)
  // When no routed copper was hit, spend the first retry on the opposite
  // escape direction instead of evicting an unrelated neighbour.
  let remaining=ripLimit
  if(remaining>0&&result.reason==='SEARCH_LIMIT'&&(!result.blockers.length||job.pair)){
   result=attempt(job,!reverse,[],job.pads.length>2,!!job.pair)
   remaining--
   events.push({action:'reverseSearch',net:job.net,reason:result.reason})
  }
  if(!result.reason){
   accepted.set(job.net,result)
   events.push({action:'route',net:job.net})
   continue
  }
  const direct=segment(result.start,result.end)
  const proximity=j=>Math.min(...accepted.get(j.net).tracks.map(t=>
   Math.min(distance(t.x1,t.y1,direct),distance(t.x2,t.y2,direct),distance(result.at.x,result.at.y,t))))
  const hits=new Map(result.blockers.map(b=>[b.net,b.cells]))
  const victims=result.blockedTerminals?.length&&!hits.size?[]:queue.filter(j=>phase(j)===phase(job)&&accepted.has(j.net)&&!j.protectedNet&&(!hits.size||hits.has(j.net)))
   .sort((a,b)=>(hits.get(b)??0)-(hits.get(a)??0)||proximity(a)-proximity(b)).slice(0,remaining)
  for(const old of victims){
   const original=accepted.get(old.net)
   accepted.delete(old.net)
   const retry=attempt(job,!reverse,[],result.reason==='SEARCH_LIMIT',false,limited?corridor:undefined)
   if(!retry.reason){
    accepted.set(job.net,retry)
    const replacement=attempt(old,!reverse,original.tracks)
    if(!replacement.reason){
     accepted.set(old.net,replacement)
     events.push({action:'reroute',net:job.net,displaced:old.net,removed:original,added:replacement})
     result=retry
     break
    }
    accepted.delete(job.net)
   }
   accepted.set(old.net,original)
   events.push({action:'restore',net:job.net,displaced:old.net,blockedCells:hits.get(old.net)??0})
  }
  if(limited&&result.reason){
   result=attempt(job,reverse)
   events.push({action:'corridorFallback',net:job.net,reason:result.reason})
   if(!result.reason){accepted.set(job.net,result);continue}
  }
  if(result.reason==='SEARCH_LIMIT'&&remaining>victims.length&&!job.protectedNet){
   deferred.push({job,result})
   continue
  }
  if(result.reason)recordFailure(job,result)
 }
 // Finish pending tree access before moving to a lower priority phase.
 flushDeferred()
 function flushDeferred(){
  for(const {job,result} of deferred.splice(0)){
   const extra=attempt(job,reverse,[],true)
   events.push({action:'treeAccess',net:job.net,initialReason:result.reason,reason:extra.reason})
   if(extra.reason)recordFailure(job,extra)
   else accepted.set(job.net,extra)
  }
 }
 function recordFailure(job,result){
  failures.push({...result,critical:job.protectedNet,refs:[result.start.ref,result.end.ref],
   repair:result.blockedTerminals?.length?'核对焊盘出口与走线净距':result.reason==='SEARCH_LIMIT'?'调整搜索预算或通道顺序':'调整引脚出口、网络顺序或布局'})
 }
 const routed=materialize()
 const legs=[...accepted.values()].flatMap(r=>r.legs)
 return {board:routed,legs,failures,events,expanded,congestion:congestion.stats(),lengthMm:routed.tracks.reduce((s,t)=>s+length(t),0)}
}

import {geometry} from './path-search.mjs'
export function powerBus(board,rules,{net,pads,width}){
 let best
 for(const axis of ['x','y']){
  const along=axis==='x'?'y':'x',groups=new Map()
  for(const p of pads){
   const key=[p.layer,p[axis].toFixed(4)].join('/')
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(p)
  }
  for(const group of groups.values()){
   if(group.length<3||group.length<=(best?.pads.length??0))continue
   group.sort((a,b)=>a[along]-b[along])
   const clear=geometry(board,rules,net,...group.slice(0,2))
   for(const bottom of rules.powerBusBackFirst?[true,false]:[false,true]){
   if(best?.pads===group||bottom&&(rules.layers!==2||group.length>(rules.maxVias??Infinity)))break
   for(const offset of [0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6]){
    const taps=group.map(p=>({...p,[axis]:group[0][axis]+offset*(rules.gridMm??.25)}))
    const diameter=rules.viaDiameter??.6,drill=rules.viaDrill??.3
    const vias=bottom?taps.map(({x,y})=>({net,x,y,diameter,drill})):[]
    if(vias.some((v,i)=>!clear(v,v,diameter,true)||i&&v[along]-vias[i-1][along]<diameter+rules.minClearance))continue
    const rail=taps.map(p=>({...p,layer:bottom?3-p.layer:p.layer}))
    const edges=[[rail[0],rail.at(-1)],...group.map((p,i)=>[p,taps[i]])].filter(([a,b])=>Math.hypot(a.x-b.x,a.y-b.y)>1e-6)
    if(!edges.every(([a,b])=>clear(a,b,width)&&clear(b,a,width)))continue
    best={pads:group,vias,tracks:edges.map(([a,b])=>({...segment(a,b),net,width,layer:a.layer}))}
    break
   }
   }
  }
 }
 return best
}
