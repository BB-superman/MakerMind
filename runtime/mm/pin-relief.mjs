import {findPath,geometry} from './path-search.mjs'
import {routeTree} from './route-tree.mjs'
import {spanningTree} from './terminal-tree.mjs'
import {routePolicy} from './route-policy.mjs'
import {evaluateBoard} from './board-evaluation.mjs'
import {issueDelta} from './pcb-repair.mjs'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const point=(t,i)=>({x:t['x'+i],y:t['y'+i],layer:t.layer})
const move=(t,i,p)=>({...t,['x'+i]:p.x,['y'+i]:p.y})
const attach=(b,r)=>({...b,tracks:b.tracks.concat(r.tracks),vias:b.vias.concat(r.vias)})

// Slide a supply's terminal segment away from its trapped neighbour. Extend
// the existing diagonal elbow; leave the capacitor and all other nodes fixed.
export function *reliefOptions(board,pin,job,rules){
 const {net,width}=job
 if(job.protectedNet||job.pair||job.kind!=='power')return
 const pads=board.pads.filter(p=>p.net===net)
 for(const pad of pads.filter(p=>p.ref===pin.ref&&p.layer===pin.layer&&p.shape==='rect')){
  for(const line of board.tracks.filter(t=>t.net===net&&t.layer===pad.layer&&!t.locked&&!t.protected&&t.width===width)){
   for(const i of [1,2]){
    const toe=point(line,i),bend=point(line,3-i)
    const dx=bend.x-toe.x,dy=bend.y-toe.y
    if(Math.min(Math.abs(dx),Math.abs(dy))>1e-7||distance(toe,bend)<1e-6)continue
    const u=Math.round(dx/distance(toe,bend)),v=Math.round(dy/distance(toe,bend))
    const theta=(pad.angle??0)*Math.PI/180
    const span=Math.abs(u*Math.cos(theta)+v*Math.sin(theta))*pad.width+
     Math.abs(v*Math.cos(theta)-u*Math.sin(theta))*pad.height
    const away=Math.sign((pad.x-pin.x)*v+(pad.y-pin.y)*u)
    const reach=(toe.x-pad.x)*u+(toe.y-pad.y)*v-span/2
    if(!away||reach<0||reach>=width/2||distance(toe,pad)>Math.hypot(pad.width,pad.height)/2+width/2)continue
    const peers=board.tracks.filter(t=>t!==line&&t.net===net&&t.layer===line.layer&&
     [1,2].some(k=>distance(point(t,k),bend)<1e-6))
    if(peers.length!==1||peers[0].locked||peers[0].protected||peers[0].width!==width||
      board.vias.some(z=>distance(bend,z)<1e-6||distance(toe,z)<1e-6)||
      board.tracks.some(t=>t!==line&&t.net===net&&t.layer===line.layer&&
       [1,2].some(n=>distance(point(t,n),toe)<1e-6)))continue
    const elbow=peers[0],k=distance(point(elbow,1),bend)<1e-6?1:2
    const pivot=point(elbow,3-k),ax=bend.x-pivot.x,ay=bend.y-pivot.y
    if(Math.abs(Math.abs(ax)-Math.abs(ay))>1e-6||Math.abs(ax)<1e-6)continue
    // An unsimplified lead may have the chamfer at the pin end. Move it
    // back to the preceding pad without disturbing branches or vias.
    const removed=[elbow,line]
    let fixed=pivot
    if(distance(toe,bend)<width){
     const leads=board.tracks.filter(t=>t!==elbow&&t.net===net&&t.layer===line.layer&&
      [1,2].some(n=>distance(point(t,n),pivot)<1e-6))
     if(leads.length!==1||leads[0].locked||leads[0].protected||leads[0].width!==width||
       board.vias.some(z=>distance(pivot,z)<1e-6))continue
     const lead=leads[0]
     fixed=point(lead,distance(point(lead,1),pivot)<1e-6?2:1)
     if((fixed.x-pivot.x)*u+(fixed.y-pivot.y)*v<=0||
       Math.abs((fixed.x-pivot.x)*v-(fixed.y-pivot.y)*u)>1e-6)continue
     removed.push(lead)
    }
    const rest={...board,tracks:board.tracks.filter(t=>!removed.includes(t))}
    const clear=geometry(rest,{...rules,keepouts:[...rules.keepouts??[],...rules.routeKeepouts??[],
     ...job.spec.keepouts??[]].filter(z=>!z.allowNets?.includes(net))},net,...pads.slice(0,2))
    for(const fraction of [1/32,1/16,1/8]){
     const step=width*fraction
     const shift=step*away*Math.sign(ax*v+ay*u)
     const next={...bend,x:fixed.x+ax+shift*Math.sign(ax),y:fixed.y+ay+shift*Math.sign(ay)}
     // Shift sideways only. Preserve the original axial pad overlap.
     const tip={...toe,x:toe.x+step*v*away,y:toe.y+step*u*away}
     const lateral=Math.abs((tip.x-pad.x)*v+(tip.y-pad.y)*u)
     const side=pad.width+pad.height-span
     if(Math.hypot(reach,Math.max(0,lateral-side/2))>width*.375||
       distance(fixed,next)>(rules.maxDiagonalMm??Infinity)||distance(next,tip)<width||
       !clear(fixed,next,elbow.width)||!clear(next,tip,width))continue
     const added=[move(move(elbow,k,next),3-k,fixed),move(move(line,i,tip),3-i,next)]
     yield {board:attach(rest,{tracks:added,vias:[]}),net,step,removed,added}
    }
   }
  }
 }
}

export function relievePin(board,reference,issue,signal){
 signal?.throwIfAborted()
 const {jobs,rules}=routePolicy(board,reference.rules)
 const target=jobs.find(j=>j.net===issue.net)
 if(!target||target.protectedNet||target.pads.length!==2||target.pair)return null
 const pin=target.pads.find(p=>issue.blockedTerminals?.some(t=>t.ref===p.ref&&t.pin===p.pin&&
  t.code==='NO_LEGAL_PAD_EXIT'&&!Number.isFinite(t.maxPossibleGapMm)))
 if(!pin)return null
 const affected=jobs.filter(j=>j!==target&&!j.protectedNet&&!j.pair&&j.kind!=='power'&&
  j.pads.some(p=>p.ref===pin.ref)&&board.tracks.some(t=>t.net===j.net))
 // Existing signal routes may be irreplaceable. Try the local supply edit
 // first, sharing a single repair budget with the broader fallback.
 function *options(){
  for(const pending of [[],affected]){
   const displaced=new Set(pending.map(j=>j.net))
   if(pending===affected&&(!displaced.size||displaced.size>4||
     [...board.tracks,...board.vias].some(t=>displaced.has(t.net)&&(t.locked||t.protected))))return
   const local=displaced.size?{...board,tracks:board.tracks.filter(t=>!displaced.has(t.net)),
    vias:board.vias.filter(t=>!displaced.has(t.net))}:board
   for(const supply of jobs)for(const edit of reliefOptions(local,pin,supply,rules))yield {edit,pending}
  }
 }
 const evaluate=b=>evaluateBoard({stage:'prePour',reference,board:b}).issues
 const before=evaluate(board)
 if(before.some(i=>i.code==='copperEvidence'))return null
 let attempts=0,expanded=0
 for(const {edit,pending:reroute} of options()){
  signal?.throwIfAborted()
  if(++attempts>3)return null
  const opts={...rules,viaCost:(rules.viaCost??4)/4,searchWeight:2}
  const first=routeTree(edit.board,{jobs:[target],rules:opts},findPath,{signal,ripLimit:0,
   reverse:spanningTree(target.pads)[0].start!==pin})
  expanded+=first.expanded
  if(first.failures.length)continue
  let current=first.board,pending=reroute
  for(const reverse of [true,false]){
   if(!pending.length)break
   const trial=routeTree(current,{jobs:pending,rules:{...opts,gridMm:Math.max(rules.gridMm??.25,
    Math.min(.5,target.width+rules.minClearance)),maxExpanded:rules.budget?.escapeBudget??rules.maxExpanded}},
    findPath,{reverse,ripLimit:0,signal})
   expanded+=trial.expanded
   current=trial.board
   pending=pending.filter(j=>trial.failures.some(f=>f.net===j.net))
  }
  if(pending.length)continue
  const after=evaluate(current)
  if(after.some(i=>i.code==='copperEvidence'||i.code==='open'&&(i.net===target.net||i.net===edit.net))||
   issueDelta(before,after).added.some(i=>['hard','unknown'].includes(i.severity)))continue
  return {board:current,legs:first.legs,expanded,edit:{net:issue.net,ref:pin.ref,pin:pin.pin,supply:edit.net,
   step:edit.step,removed:edit.removed,added:edit.added,rerouted:reroute.map(j=>j.net)}}
 }
 return null
}

// Recover an edge pull-up trapped between a standoff and the supply rail.
// Only a leaf with one through via and a straight rail + chamfer can move.
export function slidePullup(board,reference,issue,signal){
 const {rules,jobs}=routePolicy(board,reference.rules)
 const pin=issue.blockedTerminals?.find(p=>p.code==='TRAPPED_PAD_ESCAPE')
 const part=board.parts.find(p=>p.ref===pin?.ref)
 const target=jobs.find(j=>j.net===issue.net)
 if(!part||!/^R\d/i.test(part.ref)||part.locked||target?.protectedNet||!target||
  rules.locks?.some(l=>l.ref===part.ref)||rules.criticalPairs?.some(p=>[p.a.ref,p.b.ref].includes(part.ref)))return null
 const pads=board.pads.filter(p=>p.ref===part.ref)
 const source=pads.find(p=>p.net!==target.net)
 const supply=jobs.find(j=>j.kind==='power'&&j.net===source?.net)
 if(pads.length!==2||!supply||supply.protectedNet||board.tracks.some(t=>t.net===target.net))return null
 const net=supply.net
 const tracks=board.tracks.filter(t=>t.net===net)
 const near=(a,b)=>distance(a,b)<1e-5
 const at=p=>tracks.filter(t=>near(point(t,1),p)||near(point(t,2),p))
 const other=(t,p)=>near(point(t,1),p)?point(t,2):point(t,1)
 const [stub,...extra]=at(source)
 if(!stub||extra.length)return null
 const end=other(stub,source),via=board.vias.find(v=>v.net===net&&near(v,end))
 const [rail,...rest]=at(end).filter(t=>t!==stub)
 if(!via||via.locked||via.protected||!rail||rest.length||rail.layer===stub.layer)return null
 const turn=other(rail,end)
 const [chamfer,...more]=at(turn).filter(t=>t!==rail)
 if(!chamfer||more.length||chamfer.layer!==rail.layer)return null
 const removed=[stub,rail,chamfer]
 if(removed.some(t=>t.locked||t.protected||t.width!==supply.width))return null
 const anchor=other(chamfer,turn)
 const axis=Math.abs(turn.x-end.x)>Math.abs(turn.y-end.y)?'x':'y',side=axis==='x'?'y':'x'
 const dir=Math.sign(turn[axis]-end[axis]),normal=Math.sign(anchor[side]-turn[side])
 if(!normal||Math.abs(turn[side]-end[side])>1e-5||Math.abs(end[side]-source[side])>1e-5||
  dir*(source[axis]-pin[axis])<=0||dir*(end[axis]-source[axis])<=0)return null
 const pitch=target.width+rules.minClearance
 const shift=(p,x,y=0)=>({...p,[axis]:p[axis]+dir*x,[side]:p[side]+normal*y})
 const line=(t,a,b)=>move(move(t,1,a),2,b)
 const before=evaluateBoard({stage:'prePour',reference,board}).issues
 let expanded=0
 for(const scale of [3,2.5,2]){
  signal?.throwIfAborted()
  const offset=pitch*scale,delta=pitch*7/8
  const moved=p=>p.ref===part.ref?shift(p,offset):p
  const foot=moved(source),tap=shift(foot,supply.width+via.diameter/2+rules.minClearance,delta)
  const knee=shift(tap,-delta,-delta)
  const elbow={...shift(anchor,-Math.abs(anchor[side]-tap[side])),[side]:tap[side]}
  if(dir*(elbow[axis]-tap[axis])<=0||distance(anchor,elbow)>rules.maxDiagonalMm)continue
  let added=[line(stub,foot,knee),line(stub,knee,tap),line(rail,tap,elbow),line(chamfer,elbow,anchor)]
  const shifted={...board,parts:board.parts.map(moved),pads:board.pads.map(moved),
   tracks:board.tracks.filter(t=>!removed.includes(t)),vias:board.vias.filter(v=>v!==via)}
  const clear=geometry(shifted,{...rules,keepouts:[...rules.keepouts??[],...rules.routeKeepouts??[],
   ...supply.spec.keepouts??[]].filter(z=>!z.allowNets?.includes(net))},net,...shifted.pads.filter(p=>p.net===net).slice(0,2))
  const legal=t=>clear(point(t,1),point(t,2),t.width)
  if(!clear(tap,tap,via.diameter,true)||!added.slice(0,2).every(legal))continue
  if(!added.slice(2).every(legal)){
   const start=shift(tap,4*pitch),end=shift(start,delta,-delta)
   if(dir*(turn[axis]-end[axis])<pitch)continue
   added=[...added.slice(0,2),line(rail,tap,start),line(rail,start,end),line(rail,end,turn),chamfer]
   if(!added.slice(2).every(legal))continue
  }
  const next=attach(shifted,{tracks:added,vias:[{...via,x:tap.x,y:tap.y}]})
  const base={...next,tracks:[],vias:[],pours:[]}
  if(!evaluateBoard({stage:'placement',reference,board:base}).passed)continue
  const job=routePolicy(next,rules).jobs.find(j=>j.net===target.net)
  const trial=routeTree(next,{jobs:[job],rules:{...rules,viaCost:(rules.viaCost??4)/4,searchWeight:2}},
   findPath,{signal,ripLimit:0})
  expanded+=trial.expanded
  if(trial.failures.length)continue
  const after=evaluateBoard({stage:'prePour',reference,board:trial.board}).issues
  if(after.some(i=>i.code==='open'&&i.net===target.net)||
   issueDelta(before,after).added.some(i=>['hard','unknown'].includes(i.severity)))continue
  return {board:trial.board,base,legs:trial.legs,expanded,edit:{net:issue.net,ref:part.ref,supply:net,
   axis,offset:dir*offset,removed,added,viaBefore:via,viaAfter:next.vias.at(-1)}}
 }
 return null
}
