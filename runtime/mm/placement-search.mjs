import { packages } from './skill-catalog.mjs'
import {placementGraph} from './placement-graph.mjs'
import {moduleFloorplans} from './module-floorplan.mjs'
import {placementFrames} from './placement-frames.mjs'
import {placementIntent} from './placement-intent.mjs'
import {placementPressure} from './placement-pressure.mjs'
import {guardedRefinement} from './placement-pools.mjs'
import {arrayReview} from './placement-community.mjs'
import {measureSymmetry} from './placement-symmetry.mjs'
import {measureServicePaths} from './service-path.mjs'
import {planCriticalLoops} from './loop-intent.mjs'
import {transformPart,placementBounds} from './placement-transform.mjs'
import {skillsDirectory} from './skills.mjs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
const {measurePlacement,edgeOverhang}=await import(pathToFileURL(join(skillsDirectory(),packages.geometry, 'scripts/measure-placement.mjs')))

// Relative search costs only. Final engineering scores use the H4 evaluator.
const basicProfiles={
 compact:{area:4,pin:1,channel:.3,align:2},
 electrical:{area:.2,pin:6,channel:.6,align:1},
 channel:{area:.3,pin:1,channel:5,align:1},
 balanced:{area:1,pin:2,channel:1,align:4}
}
const eps=1e-7
// Keep the established anchor and service order inside each functional block.
// An anchored block gets first choice of nearby space for its peripherals.
export function moduleOrder(order,modules,priority){
 const groups=new Map()
 for(const p of order){
  const key=modules[p.ref]??p.ref
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(p)
 }
 const anchors=order.filter(p=>priority(p)<2).sort((a,b)=>priority(a)-priority(b))
 const anchored=new Set(anchors.map(p=>modules[p.ref]??p.ref))
 const blocks=[...groups].sort(([a],[b])=>Number(anchored.has(b))-Number(anchored.has(a)))
 return anchors.concat(blocks.flatMap(([,parts])=>parts.filter(p=>priority(p)>=2)))
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const gap=(a,b)=>Math.max(a.left-b.right,b.left-a.right,a.top-b.bottom,b.top-a.bottom)
const same=(a,b)=>a.layer==null||b.layer==null||a.layer===b.layer||a.throughHole||b.throughHole
const key=(a,b)=>JSON.stringify([a,b].sort())
const pin=(item,id)=>item.pads.find(p=>String(p.pin)===String(id))
const entry=(part,pads)=>({part,pads,box:placementBounds(part,pads)})
function entries(board){
 return board.parts.map(p=>entry(p,board.pads.filter(q=>q.ref===p.ref)))
}
function assemble(board,items){
 const map=new Map(items.map(i=>[i.part.ref,{...i,index:0}]))
 return {...board,parts:board.parts.map(p=>map.get(p.ref).part),
  pads:board.pads.map(p=>{const value=map.get(p.ref);return value.pads[value.index++]})}
}
function sample(frames,n){
 if(frames.length<=n)return frames
 return Array.from({length:n},(_,i)=>frames[Math.round(i*(frames.length-1)/Math.max(n-1,1))])
}

export function generatePlacements(board,input={},options={}){
 const profiles=options.v3||input.layoutVersion===3||input.mirrorGroups?.length?
  {...basicProfiles,mechanical:{area:1,pin:3,channel:2,align:1,access:8},
   visual:{area:1,pin:2,channel:1,align:9}}:{...basicProfiles}
 const {signal,frameLimit=8,limit=16,grid=7,feedback=[]}=options
 if(options.modulePlan)profiles.rigidModules={...basicProfiles.electrical}
 signal?.throwIfAborted()
 const graph=input.engineering?.relations??placementGraph(board,input)
 const rules=placementIntent(board,input,graph)
 const pathRules=rules.engineering?.electrical||!rules.criticalPairs?.some(p=>p.kind==='filter')?rules:
  {...rules,engineering:{...rules.engineering,electrical:planCriticalLoops(board,rules,graph)}}
 const probes=new WeakMap()
 function probe(b){
  if(!probes.has(b))probes.set(b,measureServicePaths(b,pathRules,{signal}))
  return probes.get(b)
 }
 function serviceRisk(b){
  return probe(b).reduce((s,p)=>s+(p.withinLimit===false?10000:0)+(p.pathMm===null?100:0)+(p.vias??0),0)
 }
 rules.locks=[...(input.locks??[])]
 for(const p of board.parts.filter(p=>p.locked)){
  const {ref,x,y,angle=0,layer}=p
  if(!rules.locks.some(l=>l.ref===ref))rules.locks.push({ref,x,y,angle,layer})
 }
 const {locks=[],access=[],keepouts=[],criticalPairs=[],thermalPairs,alignmentGroups,softHeatPairs,
  minEdge:edge=0,minClearance=0,minAssembly=0}=rules
 const clearance=Math.max(minClearance,minAssembly)
 const locked=new Map(locks.map(p=>[p.ref,p]))
 const ports=new Map(access.map(p=>[p.ref,p]))
 const zones=keepouts.map(p=>entry(p,[]))
 const thermal=new Map(thermalPairs.map(p=>[key(p.a,p.b),p.minDistance]))
 const soft=new Set(softHeatPairs.map(p=>key(p.a,p.b)))
 const services=[...graph.services,...criticalPairs]
 const filters=criticalPairs.filter(s=>s.kind==="filter").map(s=>s.a.ref)
 // Reuse the input collision analysis only as extra sites. The normal
 // geometry, lock and service checks still apply to every proposed move.
 const escapeSites=new Map()
 if(board.parts.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))){
  for(const {separation:s} of measurePlacement(board,rules).issues){
   if(!s||locked.has(s.move)||ports.has(s.move)||filters.includes(s.move))continue
   if(!escapeSites.has(s.move))escapeSites.set(s.move,[])
   escapeSites.get(s.move).push(s)
  }
 }
 const groups=new Map(alignmentGroups.flatMap(g=>g.refs.map(r=>[r,g])))
 const budget={frameLimit,limit,grid}
 const fail=reason=>Object.keys(profiles).map(id=>({id,budget,feasible:false,reason,board:null}))
 if(input.engineering?.conflicts?.length)return fail('engineering_conflict')
 if(board.parts.some(p=>p.locked&&(['x','y','layer'].some(k=>p[k]!==locked.get(p.ref)[k])||
  (p.angle??0)!==(locked.get(p.ref).angle??0))))return fail('conflicting_lock')
 if(['tracks','vias','pours'].some(k=>board[k]?.length))return fail('requires_unrouted_input')
 const refs=new Set(board.parts.map(p=>p.ref))
 if(board.pads.some(p=>!refs.has(p.ref))||!board.pads.length)return fail('incomplete_pad_inventory')
 if(locks.some(l=>l.layer!=null&&board.parts.find(p=>p.ref===l.ref)?.layer!==l.layer))return fail('layer_lock')
 // Work in free space before deriving any outline. Existing absolute
 // mechanical constraints are handled by the anchored search below.
 const free=!locks.length&&!rules.fixedSize&&!board.outline&&!board.holes?.length&&
  !rules.mountingHoles?.length&&!keepouts.length&&!board.locked&&frameLimit>0
 const plans=free?moduleFloorplans(board,rules,{graph,signal,beam:Math.min(8,frameLimit)}):[]
 const usable=plans.filter(({board:b})=>{
  const fixedSize={width:b.width,height:b.height}
  return placementFrames(board,{...rules,fixedSize}).length&&acceptable(b)&&
   entries(b).every((i,k,all)=>valid(i,all.slice(0,k),b))
 })
 const available=usable.length?[]:placementFrames(board,rules)
 const priority=new Set()
 for(const group of alignmentGroups.filter(g=>g.pitch)){
  const axis=group.axis==='x'?'width':'height'
  const span=group.pitch*(group.refs.length-1)+2*edge+
   Math.max(...board.parts.filter(p=>group.refs.includes(p.ref)).map(p=>p[axis]))
  const frame=available.find(f=>f[axis]>=span-eps)
  if(frame)priority.add(frame)
 }
 const frames=[...priority,...sample(available.filter(f=>!priority.has(f)),Math.max(0,frameLimit-priority.size))].slice(0,frameLimit)
 if(!frames.length&&!usable.length)return fail('frame_constraints')
 const links=new Map(graph.edges.map(e=>[key(e.a,e.b),e.weight]))
 for(const {net,refs} of feedback){
  if(!refs?.length)continue
  for(const e of graph.edges)if(e.net===net&&refs.some(r=>r===e.a||r===e.b)){
   const k=key(e.a,e.b)
   links.set(k,Math.max(links.get(k)??0,4*e.weight))
  }
 }
 const order=[]
 const pending=new Set(board.parts)
 while(pending.size){
  let best,value=-Infinity
  for(const p of pending){
   const role=p.role??graph.roles[p.ref]
   const rank=locked.has(p.ref)?7:ports.has(p.ref)?6:
    ['ic','mcu','display','processor'].includes(role)?5:
    rules.intent.heatSources.includes(p.ref)||role==='sensor'&&criticalPairs.some(s=>s.b.ref===p.ref)?4:
    role==='sensor'?2:services.some(s=>s.a.ref===p.ref||s.b.ref===p.ref)?3:1
   const index=filters.indexOf(p.ref)
   const cost=rank*1e6+(index<0?0:10000-index*100)+p.width*p.height+order.reduce((s,q)=>s+(links.get(key(p.ref,q.ref))??0),0)
   if(cost>value){best=p;value=cost}
  }
  pending.delete(best);order.push(best)
 }
 function valid(i,others,f){
  const {part:p,box:b}=i
  const margins={left:b.left,right:f.width-b.right,bottom:f.height-b.bottom,top:b.top}
  if(Math.min(...Object.values(margins))<edge-eps){
   const allowed=edgeOverhang(i.part,rules,i.pads,f)
   if(!allowed||Object.entries(margins).some(([s,d])=>d<(allowed.side===s?-allowed.maxMm:edge)-eps))return false
  }
  if(zones.some(z=>same(p,z.part)&&gap(b,z.box)<-eps))return false
  for(const q of others){
   if(same(p,q.part)&&gap(b,q.box)<clearance-eps)return false
   const t=thermal.get(key(q.part.ref,p.ref))
   if(t&&Math.hypot(Math.max(0,b.left-q.box.right,q.box.left-b.right),
    Math.max(0,b.top-q.box.bottom,q.box.top-b.bottom))<t-eps)return false
  }
  return true
 }
 function local(i,others,w){
  const p=i.part,group=groups.get(p.ref)
  let cost=0
  for(const q of others){
   const k=key(p.ref,q.part.ref),d=dist(p,q.part)
   cost+=d*((links.get(k)??0)+(graph.modules[p.ref]===graph.modules[q.part.ref] ? .5 : 0))
   if(soft.has(k))cost+=100/(d+.1)
   if(rules.balanceSpacingMm && !filters.includes(p.ref) && !group?.refs.includes(q.part.ref)){
    const spacing=Math.max(0,gap(i.box,q.box))
    cost+=Math.max(0,1-spacing/rules.balanceSpacingMm)**2*6
   }
   if(group?.refs.includes(q.part.ref)){
    if(group.adjacent)cost+=w.align*(Math.max(0,gap(i.box,q.box)-clearance)*5+
     (p.angle===q.part.angle?0:10))
    const cross=group.axis==='x'?'y':'x'
    const pitch=group.pitch*Math.abs(group.refs.indexOf(p.ref)-group.refs.indexOf(q.part.ref))
    const offset=group.autoAxis?Math.min(Math.abs(p.x-q.part.x),Math.abs(p.y-q.part.y)):Math.abs(p[cross]-q.part[cross])
    cost+=w.align*(offset*8+(p.angle===q.part.angle?0:3)+
     (pitch?Math.abs(d-pitch)*5:0))
   }
   if(same(p,q.part))cost+=w.channel/(.1+Math.max(0,gap(i.box,q.box)))
  }
  for(const s of services){
   const [a,b]=s.a.ref===p.ref?[s.a,s.b]:[s.b,s.a]
   if(a.ref!==p.ref)continue
   const other=others.find(j=>j.part.ref===b.ref)
   if(!other)continue
   const x=pin(i,a.pin),y=pin(other,b.pin)
   if(!x||!y)continue
   const d=dist(x,y)
   cost+=d*(s.kind==="filter"?100:w.pin*3)+Math.max(0,d-(s.maxDistance??Infinity))*1000
  }
  return cost
 }
 function acceptable(b){
  const result=measurePlacement(b,rules)
  return !result.issues.some(i=>i.severity==='hard'||['thermal_gap','critical_distance','critical_pair','thermal_pair'].includes(i.code))
 }
 function move(b,ref,x,y,angle,repair=null){
  const allowed=board.parts.find(p=>p.ref===ref)?.allowedAngles
  if(locked.has(ref)||ports.has(ref)||(allowed&&!allowed.includes(angle)))return null
  const {part,pads}=transformPart(board,ref,x,y,angle)
  const item=entry(part,pads),others=entries(b).filter(i=>i.part.ref!==ref)
  if(!valid(item,others,b))return null
  const next=assemble(b,[...others,item])
  // Aesthetic and congestion refinements must not push a filter away from its pin.
  if(!preservesFilterDistances(b,next,criticalPairs.filter(p=>p!==repair)))return null
  return acceptable(next)?next:null
 }
 // A geometrically short connection may be inaccessible. Only relax the
 // distance preference for that particular pair when a legal route replaces
 // a failed probe. All other service paths must remain usable.
 function improveFilters(initial){
  let b=initial
  const edits=[]
  const pairs=criticalPairs.filter(p=>p.kind==='filter')
  for(const [index,pair] of pairs.entries()){
   const before=probe(b),row=before[index],ref=pair.a.ref
   if(!row.centerMm||locked.has(ref)||ports.has(ref))continue
   const items=entries(b),host=items.find(i=>i.part.ref===pair.b.ref)
   const part=items.find(i=>i.part.ref===ref).part,target=pin(host,pair.b.pin)
   const hostRef=host.part.ref
   if(row.pathMm===null&&!locked.has(hostRef)&&!ports.has(hostRef)&&
      pairs.filter(p=>p.b.ref===hostRef).length===1){
    const pitch=Math.max(minClearance,rules.minWidth??0)
    for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]]){
     const translated=items.map(item=>{
      const p=item.part
      if(p.ref!==hostRef&&p.ref!==ref)return item
      const t=transformPart(b,p.ref,p.x+u*pitch,p.y+v*pitch,p.angle)
      return entry(t.part,t.pads)
     })
     const next=assemble(b,translated)
     if(translated.some(i=>[ref,hostRef].includes(i.part.ref)&&!valid(i,translated.filter(q=>q!==i),b)))continue
     if(!acceptable(next)||!preservesFilterDistances(b,next,criticalPairs))continue
     const after=probe(next),q=after[index]
     if(q.pathMm===null||q.withinLimit===false||after.some((p,i)=>before[i].pathMm!==null&&
       (p.pathMm===null||p.vias>before[i].vias||p.pathMm>before[i].pathMm+eps)))continue
     edits.push({ref,hostRef,dx:u*pitch,dy:v*pitch,from:row.centerMm,to:q.centerMm,oldPath:null,newPath:q.pathMm})
     b=next
     break
    }
    if(probe(b)[index].pathMm!==null)continue
   }
   const choices=[]
   for(const angle of part.allowedAngles??[0,90,180,270]){
    const t=transformPart(b,ref,0,0,angle),box=placementBounds(t.part,t.pads)
    const pad=pin(t,pair.a.pin),dx=target.x-pad.x,dy=target.y-pad.y
    for(const [x,y] of [[dx,host.box.top-clearance-box.bottom],[dx,host.box.bottom+clearance-box.top],
     [host.box.left-clearance-box.right,dy],[host.box.right+clearance-box.left,dy]]){
     const d=Math.hypot(x-dx,y-dy)
     if(d>(row.maxDistanceMm??Infinity)+eps||row.pathMm!=null&&d>=row.centerMm-.001)continue
     choices.push({x,y,angle,d})
    }
   }
   for(const {x,y,angle} of choices.sort((a,b)=>a.d-b.d)){
    const next=move(b,ref,x,y,angle,row.pathMm===null?pair:null)
    if(!next)continue
    const after=probe(next),q=after[index]
    if(q.pathMm===null||q.withinLimit===false||after.some((p,i)=>before[i].pathMm!==null&&
       (p.pathMm===null||p.vias>before[i].vias||p.pathMm>before[i].pathMm+eps)))continue
    edits.push({ref,from:row.centerMm,to:q.centerMm,oldPath:row.pathMm,newPath:q.pathMm})
    b=next
    break
   }
  }
  return {board:b,edits}
 }
 // Reserve input/output capacitors together before committing a regulator pose.
 // Offsets are local to the actual package pads, independent of board size.
 function filterBank(host,pairs){
  // Three filters serving two edge pins. Centre the two outer signal pads
  // around their targets, leaving the shared supply reservoir between them.
  const target=s=>pin(host,s.b.pin)
  if(pairs.some(s=>!target(s)||locked.has(s.a.ref)||ports.has(s.a.ref)))return null
  const shared=pairs.filter(s=>pairs.filter(t=>t.b.pin===s.b.pin).length===2)
  if(shared.length!==2)return null
  const single=pairs.find(s=>!shared.includes(s))
  const a=target(shared[0]),b=target(single)
  const vertical=Math.abs(a.y-b.y)>Math.abs(a.x-b.x)
  const axis=vertical?'y':'x',cross=vertical?'x':'y',sign=Math.sign(a[cross]-host.part[cross])
  if(!sign||Math.sign(b[cross]-host.part[cross])!==sign)return null
  let best,min=Infinity
  for(const angle of [0,90,180,270]){
   const data=[shared[0],shared[1],single].map(s=>{
    const ref=s.a.ref,p=board.parts.find(p=>p.ref===ref)
    if(!p||p.allowedAngles&&!p.allowedAngles.includes(angle))return null
    const t=transformPart(board,ref,0,0,angle),box=placementBounds(t.part,t.pads),pad=pin(t,s.a.pin)
    if(!pad||pad.net!==target(s).net)return null
    return {ref,pad,box,s}
   })
   if(data.some(t=>!t))continue
   const pitch=clearance+Math.max(...data.map(({box:q})=>vertical?q.bottom-q.top:q.right-q.left))
   const start=vertical?'left':'top',end=vertical?'right':'bottom'
   const u=sign<0?host.box[start]-clearance-Math.max(...data.map(t=>t.box[end])):
    host.box[end]+clearance-Math.min(...data.map(t=>t.box[start]))
   const mid=(a[axis]+b[axis]-data[0].pad[axis]-data[2].pad[axis])/2
   const items=data.map(({ref},k)=>{
    const v=mid+(1-k)*pitch*Math.sign(a[axis]-b[axis])
    const t=transformPart(board,ref,vertical?u:v,vertical?v:u,angle)
    return entry(t.part,t.pads)
   })
   const ds=data.map(({s},k)=>dist(pin(items[k],s.a.pin),target(s)))
   if(ds.some((d,k)=>d>data[k].s.maxDistance))continue
   const cost=ds[0]*2+ds[1]+ds[2]
   if(cost<min){best=items;min=cost}
  }
  return best
 }
 function filterCluster(host,compact){
  const pairs=criticalPairs.filter(s=>s.kind==='filter'&&s.b.ref===host.part.ref)
  if(compact&&pairs.length===3&&new Set(pairs.map(s=>s.a.ref)).size===3&&locked.has(host.part.ref))return filterBank(host,pairs)
  if(![1,2].includes(pairs.length)||new Set(pairs.map(s=>s.a.ref)).size!==pairs.length)return null
  const items=[host]
  for(const s of pairs){
   const ref=s.a.ref,part=board.parts.find(p=>p.ref===ref),target=pin(host,s.b.pin)
   if(!target||!part||locked.has(ref)||ports.has(ref)||order.indexOf(part)<=order.findIndex(p=>p.ref===host.part.ref))return null
   let best,min=Infinity
   for(const a of part.allowedAngles??[0,90,180,270]){
    const t=transformPart(board,ref,0,0,a),b=placementBounds(t.part,t.pads),contact=pin(t,s.a.pin)
    if(!contact||contact.net!==target.net)continue
    const dx=target.x-contact.x,dy=target.y-contact.y
    for(const [x,y] of [[dx,host.box.top-clearance-b.bottom],[dx,host.box.bottom+clearance-b.top],
     [host.box.left-clearance-b.right,dy],[host.box.right+clearance-b.left,dy]]){
     const distance=Math.hypot(x-dx,y-dy)
     const d=distance+(compact ? .25*Math.hypot(x,y) : 0)
     if(d>=min||distance>s.maxDistance)continue
     const pose=transformPart(board,ref,x,y,a),i=entry(pose.part,pose.pads)
     if(items.some(q=>gap(i.box,q.box)<clearance-eps))continue
     best=i;min=d
    }
   }
   if(!best)return null
   items.push(best)
  }
  return items.slice(1)
 }
 // Preserve a block's local layout through a rigid transform. A locked
 // anchor fixes that transform. Reject incompatible locks rather than
 // moving them. Reserve all mechanical anchors before fitting free blocks.
 function fitModules(plan,f,w,anchorsOnly=false){
  const placed=anchorsOnly?board.parts.filter(p=>locked.has(p.ref)).map(p=>{
   const l=locked.get(p.ref),t=transformPart(board,p.ref,l.x,l.y,l.angle)
   return entry(t.part,t.pads)
  }):[]
  if(placed.some((i,k)=>!valid(i,placed.slice(0,k),f)))return null
  const byRef=new Map(plan.board.parts.map(p=>[p.ref,p]))
  const blocks=plan.modules.map(({refs})=>refs.map(r=>byRef.get(r)))
  const anchored=block=>block.some(p=>locked.has(p.ref))
  for(const original of blocks.sort((a,b)=>Number(anchored(b))-Number(anchored(a)))){
   signal?.throwIfAborted()
   if(anchorsOnly&&anchored(original))continue
   // If the complete block cannot fit between locked interfaces, keep
   // its host and local filters rigid and let passives use nearby slots.
   const block=anchorsOnly&&original.some(p=>filters.includes(p.ref))?
    original.filter((p,i)=>!i||filters.includes(p.ref)):original
   const host=block.find(p=>locked.has(p.ref))??block[0],lock=locked.get(host.ref)
   let best,min=Infinity
   for(const turn of lock?[(lock.angle??0)-host.angle]:[0,90,180,270]){
    const cos=Math.round(Math.cos(turn*Math.PI/180)),sin=Math.round(Math.sin(turn*Math.PI/180))
    const poses=block.map(p=>{
     const dx=p.x-host.x,dy=p.y-host.y
     const angle=((p.angle+turn)%360+360)%360
     const t=transformPart(board,p.ref,cos*dx-sin*dy,sin*dx+cos*dy,angle)
     return entry(t.part,t.pads)
    })
    if(poses.some(({part:p})=>p.allowedAngles&&!p.allowedAngles.includes(p.angle)))continue
    const sites=[]
    if(lock)sites.push([lock.x,lock.y])
    else{
     const x0=edge-Math.min(...poses.map(i=>i.box.left)),x1=f.width-edge-Math.max(...poses.map(i=>i.box.right))
     const y0=edge-Math.min(...poses.map(i=>i.box.top)),y1=f.height-edge-Math.max(...poses.map(i=>i.box.bottom))
     // Make room for a via outside a fine-pitch pad row, even when
     // a centre-aligned grid would only sample the edge itself.
     const reserve=(rules.viaDiameter??0)+minClearance+Math.max(0,(rules.minViaEdgeMm??edge)-edge)
     const external=poses.flatMap(i=>i.pads).filter(p=>p.net&&!rules.planes?.[p.net]&&
      !/^NC[_-]/i.test(p.net)&&board.pads.some(q=>q.net===p.net&&q.ref!==p.ref))
     const exits=external.map(p=>placementBounds(p))
     const xs=[x0,x1,edge+reserve-Math.min(...exits.map(b=>b.left)),f.width-edge-reserve-Math.max(...exits.map(b=>b.right))]
     const ys=[y0,y1,edge+reserve-Math.min(...exits.map(b=>b.top)),f.height-edge-reserve-Math.max(...exits.map(b=>b.bottom))]
     if(exits.length)for(const x of xs)for(const y of ys)sites.push([x,y])
     for(let u=0;u<=grid;u++)for(let v=0;v<=grid;v++)sites.push([x0+(x1-x0)*u/grid,y0+(y1-y0)*v/grid])
     for(const q of [...placed,...zones]){
      const d=zones.includes(q)?0:clearance
      const xs=[q.box.left-d+x1-f.width+edge,q.box.right+d+x0-edge]
      const ys=[q.box.top-d+y1-f.height+edge,q.box.bottom+d+y0-edge]
      for(const x of xs)for(const y of [y0,y1,q.part.y])sites.push([x,y])
      for(const y of ys)for(const x of [x0,x1,q.part.x])sites.push([x,y])
     }
     if(exits.length){
      for(const [x,y] of sites.slice()){
       if(x===x0||x===x1)sites.push([xs[x===x0?2:3],y])
       if(y===y0||y===y1)sites.push([x,ys[y===y0?2:3]])
      }
     }
    }
    for(const [x,y] of sites){
     const items=[]
     let cost=0
     for(const {part:p} of poses){
      const l=locked.get(p.ref)
      if(l&&(Math.abs(l.x-x-p.x)>eps||Math.abs(l.y-y-p.y)>eps||((l.angle??0)-p.angle)%360))break
      const t=transformPart(board,p.ref,l?.x??x+p.x,l?.y??y+p.y,l?.angle??p.angle)
      const i=entry(t.part,t.pads)
      if(!valid(i,[...placed,...items],f))break
      cost+=local(i,placed,w)
      if(!lock&&i.pads.length>=4)for(const pad of i.pads){
       if(!pad.net||rules.planes?.[pad.net]||/^NC[_-]/i.test(pad.net))continue
       const b=placementBounds(pad)
       const margin=Math.min(b.left,b.top,f.width-b.right,f.height-b.bottom)
       const needed=(rules.minViaEdgeMm??edge)+(rules.viaDiameter??0)+minClearance
       cost+=Math.max(0,needed-margin)*100
      }
      items.push(i)
     }
     if(items.length===poses.length&&cost<min){best=items;min=cost}
    }
   }
   if(!best)return null
   placed.push(...best)
  }
  return anchorsOnly?placed:assemble({...board,...f},placed)
 }
 function place(f,w,clustered){
  const placed=clustered==='module-partial'?fitModules(options.modulePlan,f,w,true):[]
  if(!placed)return {failed:'module-fit'}
  const priority=p=>locked.has(p.ref)||ports.has(p.ref)?0:
   criticalPairs.some(s=>s.kind==='filter'&&s.a.ref===p.ref&&locked.has(s.b.ref))?1:2
  const sequence=clustered==='module'?moduleOrder(order,graph.modules,priority):
   clustered?[...order].sort((a,b)=>priority(a)-priority(b)):order
  for(const p of sequence){
   signal?.throwIfAborted()
   if(placed.some(i=>i.part.ref===p.ref))continue
   const lock=locked.get(p.ref),port=ports.get(p.ref),group=groups.get(p.ref)
   let best,min=Infinity
   const angles=lock?[lock.angle??p.angle??0]:port?[port.angle]:p.allowedAngles??[0,90,180,270]
   for(const angle of angles){
    if(p.allowedAngles&&!p.allowedAngles.includes(angle))continue
    const origin=transformPart(board,p.ref,0,0,angle)
    const box=placementBounds(origin.part,origin.pads)
    const caps=clustered&&criticalPairs.some(s=>s.kind==='filter')?filterCluster({...origin,box},clustered!=='nearest'):null
    const mateRef=(clustered==='array'||clustered==='module-partial')&&group?.adjacent&&group.refs.length===2&&
     !lock&&!port&&!caps&&group.refs.find(r=>r!==p.ref)
    const mate=mateRef&&board.parts.find(q=>q.ref===mateRef&&!placed.some(i=>i.part.ref===mateRef)&&
     !locked.has(q.ref)&&!ports.has(q.ref)&&!filters.includes(q.ref)&&!filters.includes(p.ref)&&
     (!q.allowedAngles||q.allowedAngles.includes(angle))&&q.width===p.width&&q.height===p.height)
    const offsets=[]
    if(mate){
     const dx=box.right-box.left+clearance,dy=box.bottom-box.top+clearance
     if(group.autoAxis||group.axis==='x')offsets.push([dx,0],[-dx,0])
     if(group.autoAxis||group.axis==='y')offsets.push([0,dy],[0,-dy])
    }
    const x0=edge-box.left,x1=f.width-edge-box.right,y0=edge-box.top,y1=f.height-edge-box.bottom
    const points=[]
    if(lock)points.push([lock.x,lock.y])
    else{
     if(angle===(p.angle??0))for(const s of escapeSites.get(p.ref)??[])
      points.push([p.x+s.dx,p.y+s.dy])
     for(let u=0;u<=grid;u++)for(let v=0;v<=grid;v++)
      points.push([x0+(x1-x0)*u/grid,y0+(y1-y0)*v/grid])
     points.push([f.width/2,f.height/2])
     if(caps){
      const xs=[x0,x1],ys=[y0,y1]
      for(const b of [box,...caps.map(i=>i.box)]){
       xs.push(edge-b.left,f.width-edge-b.right)
       ys.push(edge-b.top,f.height-edge-b.bottom)
       for(const j of [...placed,...zones]){
        const d=zones.includes(j)?0:clearance
        xs.push(j.box.left-d-b.right,j.box.right+d-b.left)
        ys.push(j.box.top-d-b.bottom,j.box.bottom+d-b.top)
       }
      }
      const rows=[...new Set(ys)].filter(y=>y>=y0-eps&&y<=y1+eps)
      for(const x of new Set(xs))if(x>=x0-eps&&x<=x1+eps)for(const y of rows)points.push([x,y])
     }
     if(group&&!group.pitch&&!filters.includes(p.ref)&&group.refs.length>=3){
      // Centered uniform pitch for matching packages, using transformed pad
      // envelopes. A compact row is a proposal; normal constraints still win.
      const offset=group.refs.indexOf(p.ref)-(group.refs.length-1)/2
      if(group.autoAxis||group.axis==='x')points.push([f.width/2+offset*(box.right-box.left+clearance),f.height/2])
      if(group.autoAxis||group.axis==='y')points.push([f.width/2,f.height/2+offset*(box.bottom-box.top+clearance)])
     }
     if(group?.pitch){
      const offset=(group.refs.indexOf(p.ref)-(group.refs.length-1)/2)*group.pitch
      points.push([f.width/2+(group.axis==='x'?offset:0),f.height/2+(group.axis==='y'?offset:0)])
     }
     if(rules.mountingHoles){
      const xs=[x0,x1],ys=[y0,y1]
      for(const j of [...placed,...zones]){
       const d=zones.includes(j)?0:clearance
       xs.push(j.box.left-d-box.right,j.box.right+d-box.left)
       ys.push(j.box.top-d-box.bottom,j.box.bottom+d-box.top)
      }
      const rows=[...new Set(ys)].filter(v=>v>=y0-eps&&v<=y1+eps)
      for(const u of new Set(xs))if(u>=x0-eps&&u<=x1+eps)
       for(const v of rows)points.push([u,v])
     }
     for(const j of placed){
      const {x,y,ref}=j.part
      const pad=clearance+(w.channel>1?(rules.minWidth??0)+minClearance:0)
      points.push([j.box.left-pad-box.right,y],[j.box.right+pad-box.left,y],
       [x,j.box.top-pad-box.bottom],[x,j.box.bottom+pad-box.top])
      if(group?.adjacent&&group.refs.includes(ref)){
       if(group.autoAxis||group.axis==='x')points.push([j.box.left-clearance-box.right,y],[j.box.right+clearance-box.left,y])
       if(group.autoAxis||group.axis==='y')points.push([x,j.box.top-clearance-box.bottom],[x,j.box.bottom+clearance-box.top])
      }
      if(group?.pitch&&group.refs.includes(ref)){
       const delta=group.pitch*(group.refs.indexOf(p.ref)-group.refs.indexOf(ref))
       points.push(group.axis==='x'?[x+delta,y]:[x,y+delta])
      }
      for(const s of services){
       const [a,b]=s.a.ref===p.ref?[s.a,s.b]:[s.b,s.a]
       if(a.ref!==p.ref||b.ref!==ref)continue
       const here=pin(origin,a.pin),there=pin(j,b.pin)
       if(!here||!there)continue
       for(const u of [j.box.left-clearance-box.right,j.box.right+clearance-box.left])points.push([u,there.y-here.y])
       for(const v of [j.box.top-clearance-box.bottom,j.box.bottom+clearance-box.top])points.push([there.x-here.x,v])
      }
     }
    }
    for(let [x,y] of points){
     if(port&&!lock){
      if(port.side==='left')x=x0
      if(port.side==='right')x=x1
      if(port.side==='top')y=y0
      if(port.side==='bottom')y=y1
     }
     const part={...origin.part,x,y}
     const i={part,box:{left:x+box.left,right:x+box.right,top:y+box.top,bottom:y+box.bottom}}
     if(lock)i.pads=origin.pads.map(q=>({...q,x:q.x+x,y:q.y+y}))
     if(!valid(i,placed,f))continue
     if(mate){
      let least=Infinity
      for(const [u,v] of offsets){
       const t=transformPart(board,mate.ref,x+u,y+v,angle),other=entry(t.part,t.pads)
       if(!valid(other,[...placed,i],f))continue
       const cost=local(other,placed,w)
       if(cost<least){least=cost;i.cluster=[other]}
      }
      if(!i.cluster)continue
     }
     if(caps){
      i.cluster=[]
      for(const cap of caps){
       const t=transformPart(board,cap.part.ref,x+cap.part.x,y+cap.part.y,cap.part.angle)
       const moved=entry(t.part,t.pads)
       if(!valid(moved,[...placed,i,...i.cluster],f))break
       i.cluster.push(moved)
      }
      if(i.cluster.length!==caps.length)continue
     }
     i.pads??=origin.pads.map(q=>({...q,x:q.x+x,y:q.y+y}))
     const c=local(i,placed,w)+w.area*dist(part,{x:f.width/2,y:f.height/2})*.15+
      (group?.pitch?Math.abs(part[group.axis]-((group.axis==='x'?f.width:f.height)/2+
       (group.refs.indexOf(p.ref)-(group.refs.length-1)/2)*group.pitch))*w.align:0)+
      (angle===(group?.angle??p.angle??0)?0:.02)
     if(c<min){min=c;best=i}
    }
   }
   if(!best)return {failed:p.ref}
   placed.push(best,...(best.cluster??[]))
  }
  return {board:assemble({...board,...f},placed)}
 }
 return Object.entries(profiles).map(([id,w])=>{
  const rejected=[]
  function score(b,pressure){
   const items=entries(b)
   const imbalance=measurePlacement(b,rules).measurements.whitespace.reduce((s,m)=>s+100-m.balance,0)
   const failedNets=new Set(feedback.map(f=>f.net))
   const risk=pressure.conflicts.filter(c=>failedNets.has(c.net)).length
   const symmetry=measureSymmetry(b,rules)
   const accessCost=w.access?items.filter(i=>rules.intent.interfaces.includes(i.part.ref))
    .reduce((sum,{box})=>sum+Math.max(0,Math.min(box.left,box.top,b.width-box.right,b.height-box.bottom)-edge),0):0
   return risk*50+(w.access??0)*accessCost+w.align*(arrayReview(b,rules).cost+symmetry.cost)+w.area*(Math.sqrt(b.width*b.height)+imbalance*.03)+pressure.cost*w.channel+
    items.reduce((s,item,k)=>s+local(item,items.slice(0,k),w),0)
  }
  let best
  const paired=criticalPairs.some(s=>s.kind==='filter'&&[1,2,3].includes(criticalPairs.filter(t=>t.kind==='filter'&&t.b.ref===s.b.ref).length))
  for(const plan of usable){
   const b=plan.board,pressure=placementPressure(b,rules)
   const cost=score(b,pressure),risk=paired?serviceRisk(b):0
   if(!best||risk<best.risk||risk===best.risk&&cost<best.cost)
    best={board:b,cost,risk,variant:'module-first',modules:plan.modules}
  }
  if(id==='rigidModules')for(const frame of frames){
   const b=fitModules(options.modulePlan,frame,w)
   if(!b||!acceptable(b))continue
   const risk=paired?serviceRisk(b):0,cost=score(b,placementPressure(b,rules))
   if(!best||risk<best.risk||risk===best.risk&&cost<best.cost)
    best={board:b,cost,risk,variant:'module-fit',modules:options.modulePlan.modules}
  }
  const variants=id==='rigidModules'?[]:paired?['compact','nearest',false]:[false]
  if(id!=='rigidModules'&&paired&&alignmentGroups.some(g=>g.adjacent))variants.unshift('array')
  const modules=new Set(Object.values(graph.modules))
  if(id!=='rigidModules'&&modules.size>1&&modules.size<order.length)variants.unshift('module')
  if(id==='rigidModules'&&locks.length)variants.unshift('module-partial')
  for(const frame of frames)for(const clustered of variants){
   let {board:b,failed}=place(frame,w,clustered)
   if(!b||!acceptable(b)){
    rejected.push({frame,failed,issues:b?measurePlacement(b,rules).issues:[]})
    continue
   }
   const correction=paired&&input.layoutVersion===3?improveFilters(b):null
   if(correction)b=correction.board
   const pressure=placementPressure(b,rules),cost=score(b,pressure)
   const risk=paired?serviceRisk(b):0
   const dominates=(a,b)=>preservesFilterDistances(b,a,criticalPairs)&&!preservesFilterDistances(a,b,criticalPairs)
   if(!best||risk<best.risk||risk===best.risk&&
     (dominates(b,best.board)||(!dominates(best.board,b)&&cost<best.cost)))best={board:b,cost,risk,edits:correction?.edits,variant:clustered||'individual'}
  }
  if(!best)return {id,feasible:false,budget,rejected,reason:'search_exhausted',board:null}
  let result=best.modules?{board:best.board,cost:best.cost,pressure:placementPressure(best.board,rules),
   attempts:0,pools:{selected:best.variant,modules:best.modules}}:guardedRefinement(best.board,rules,{move,score,limit,signal,
   protect:(before,after)=>preservesFilterDistances(before,after,criticalPairs)})
  if(paired&&serviceRisk(result.board)>best.risk)
   result={...result,board:best.board,cost:best.cost,pressure:placementPressure(best.board,rules),
    pools:{...result.pools,selected:'initial',reason:'service-path-regression'}}
  return {id,feasible:true,budget,rejected,...result,graph,rules,placementVariant:best.variant,
   preRoutes:(options.modulePlan??plans[0])?.preRoutes,
   visual:arrayReview(result.board,rules),symmetry:measureSymmetry(result.board,rules),
   serviceEdits:best.edits,servicePaths:probe(result.board),placement:measurePlacement(result.board,rules)}
 })
}

export function preservesFilterDistances(before,after,pairs){
 return pairs.filter(s=>s.kind==='filter').every(({a,b})=>{
  function length(board){
   const ends=[a,b].map(t=>board.pads.filter(p=>p.ref===t.ref&&String(p.pin)===String(t.pin)))
   return ends.every(ps=>ps.length===1)?dist(ends[0][0],ends[1][0]):NaN
  }
  return length(after)<=length(before)+eps
 })
}
