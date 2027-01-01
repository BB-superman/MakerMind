import { packages } from './skill-catalog.mjs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {skillsDirectory} from './skills.mjs'
import {findPath} from './path-search.mjs'
import {routePolicy} from './route-policy.mjs'
const {edgeGap}=await import(pathToFileURL(join(skillsDirectory(),packages.geometry, 'scripts/copper-review.mjs')))
const positive=v=>Number.isFinite(v)&&v>0
const same=(a,b)=>a?.ref&&a.ref===b?.ref&&a.pin!=null&&String(a.pin)===String(b.pin)
const pairMatch=(p,a,b)=>(same(p.a,a)&&same(p.b,b))||(same(p.a,b)&&same(p.b,a))
const xy=p=>[p.x,p.y]
const unique=rows=>rows.length===1?rows[0]:null

// edgeGap is homogeneous in its arguments. All segments here are in mm.
// Include containment: the boundary distance alone can be positive inside a pad.
function shape(p){
 if(![p.x,p.y,p.angle??0].every(Number.isFinite)||!positive(p.width)||!positive(p.height))return null
 const center=xy(p)
 if(p.shape==='circle'&&p.width===p.height)
  return {center,edges:[{a:center,b:center,width:p.width}],contains:([x,y])=>Math.hypot(x-p.x,y-p.y)<=p.width/2}
 if((p.shape??'rect')!=='rect')return null
 const angle=(p.angle??0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
 const w=p.width/2,h=p.height/2
 const pts=[[w,h],[-w,h],[-w,-h],[w,-h]].map(([x,y])=>[p.x+x*c-y*s,p.y+x*s+y*c])
 return {center,edges:pts.map((a,i)=>({a,b:pts[(i+1)%4],width:0})),
  contains:([x,y])=>Math.abs(c*(x-p.x)+s*(y-p.y))<=w&&Math.abs(c*(y-p.y)-s*(x-p.x))<=h}
}
function edgeDistance(a,b){
 if(a.contains(b.center)||b.contains(a.center))return 0
 return Math.max(0,Math.min(...a.edges.flatMap(x=>b.edges.map(y=>edgeGap(x,y)))))
}
function restrictions(row,pair,rules,pads){
 const matches=(rules.datasheetPairs??[]).filter(p=>pairMatch(p,pair.a,pair.b)&&
  (!p.net||p.net===row.net)&&p.evidence&&positive(p.maxDistance))
 row.datasheet=matches.map(p=>({source:p.evidence,maxDistanceMm:p.maxDistance}))
 if(!matches.length)row.unknown.push('datasheet')
 const limits=[pair.maxDistance,...matches.map(p=>p.maxDistance)].filter(positive)
 if(limits.length)row.maxDistanceMm=Math.min(...limits)
 const loop=unique((rules.engineering?.electrical?.loops??[]).filter(l=>l.net===row.net&&
  pairMatch(pair,l.capacitor,l.host)))
 row.returnNet=loop?.returnNet??null
 row.returnPins=(loop?.returnPins??[]).filter(t=>row.returnNet&&unique(pads.filter(p=>same(t,p)))?.net===row.returnNet)
 if(!row.returnNet||![pair.a,pair.b].every(t=>row.returnPins.some(p=>p.ref===t.ref)))
  row.unknown.push('returnPins')
}

// A bounded, disposable placement probe. Never append trial copper or interpret a
// layer transition count as proof of a complete high-frequency return loop.
export function measureServicePaths(board,rules,{signal}={}){
 signal?.throwIfAborted()
 const pairs=(rules.criticalPairs??[]).filter(p=>p.kind==='filter')
 if(!pairs.length)return []
 const policy=routePolicy(board,rules)
 const shapes=new Map(board.pads.map(p=>[p,shape(p)]))
 return pairs.map(pair=>{
  signal?.throwIfAborted()
  const {a,b}=pair
  const [start,end]=[a,b].map(t=>unique(board.pads.filter(p=>same(t,p))))
  const net=pair.net??start?.net??null
  const row={a,b,net,centerMm:null,edgeMm:null,obstacles:[],pathMm:null,vias:null,expanded:0,
   reason:null,maxDistanceMm:null,withinLimit:null,datasheet:[],returnNet:null,returnPins:[],
   returnVerified:false,unknown:['returnPath','highFrequencyLoop']}
  const fail=reason=>{row.reason=reason;row.unknown.push('trialPath');return row}
  if(!start||!end||start===end||!net||start.net!==net||end.net!==net)return fail('SERVICE_PIN_UNKNOWN')
  restrictions(row,pair,rules,board.pads)
  if(!shapes.get(start)||!shapes.get(end))return fail('UNSUPPORTED_PAD')
  row.centerMm=Math.hypot(start.x-end.x,start.y-end.y)
  row.edgeMm=edgeDistance(shapes.get(start),shapes.get(end))
  if(row.maxDistanceMm!==null)row.withinLimit=row.centerMm<=row.maxDistanceMm+1e-8
  if(board.pours?.length||board.tracks?.some(t=>t.net===net))return fail('EXISTING_COPPER')
  const job=policy.jobs.find(j=>j.net===net)
  if(!job||!positive(job.width)||!positive(rules.minClearance))return fail('ROUTE_RULES_UNKNOWN')
  const {width,spec}=job
  const line={a:xy(start),b:xy(end),width}
  for(const [p,geometry] of shapes){
   if(!geometry)return fail('UNSUPPORTED_PAD')
   if(p===start||p===end||p.net===net||!(p.drill||p.throughHole||p.layer===start.layer||p.layer===end.layer))continue
   const gapMm=geometry.contains(line.a)||geometry.contains(line.b)?-width/2:Math.min(...geometry.edges.map(e=>edgeGap(e,line)))
   if(gapMm<rules.minClearance-1e-7)row.obstacles.push({ref:p.ref,pin:p.pin,net:p.net,layer:p.layer,gapMm})
  }
  const holes=(board.holes??[]).map(h=>({...h,width:h.drill,height:h.drillHeight??h.drill_h??h.drill,throughHole:true}))
  if(holes.some(h=>!positive(h.width)||!positive(h.height)))return fail('HOLE_GEOMETRY_UNKNOWN')
  const keepouts=[...(rules.keepouts??[]),...policy.rules.routeKeepouts,...(spec.keepouts??[]),...holes]
   .filter(z=>!z.allowNets?.includes(net))
  const path=findPath(board,{...policy.rules,keepouts,maxExpanded:Math.min(rules.maxExpanded??4096,4096)},
   {net,start,end,width,signal})
  row.expanded=path.expanded
  if(path.reason||!path.tracks.length)return fail(path.reason??'NO_TRACK')
  row.pathMm=path.tracks.reduce((s,t)=>s+Math.hypot(t.x2-t.x1,t.y2-t.y1),0)
  row.vias=path.vias.length
  return row
 })
}
