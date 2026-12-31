import {transformPart} from './placement-transform.mjs'
import {issueDelta,mayAdopt} from './pcb-repair.mjs'

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
export function orientationOptions(base,board,rules){
 const options=[]
 for(const p of base.parts){
  if(!/^R\d+$/i.test(p.ref)||p.locked||p.throughHole||p.protected||
    rules.locks?.some(l=>l.ref===p.ref))continue
  const pads=base.pads.filter(t=>t.ref===p.ref)
  const angle=((p.angle??0)+180)%360
  if(pads.length!==2||pads.some(t=>t.locked||t.protected||t.hole||rules.protectedNets?.includes(t.net)||
     rules.differentialPairs?.some(pair=>pair.p===t.net||pair.n===t.net))||
     (p.allowedAngles&&!p.allowedAngles.includes(angle)))continue
  const pose=transformPart(base,p.ref,p.x,p.y,angle)
  let gain=0
  for(const [i,pad] of pads.entries()){
   const peers=base.pads.filter(q=>q.net===pad.net&&q.ref!==p.ref)
   if(!pad.net||peers.length!==1||rules.planes?.[pad.net])continue
   const ts=board.tracks.filter(t=>t.net===pad.net)
   if(ts.length<2)continue
   gain+=distance(pad,peers[0])-distance(pose.pads[i],peers[0])
  }
  if(gain<=1e-6)continue
  let i=0
  options.push({ref:p.ref,angle,gain,board:{...base,
   parts:base.parts.map(q=>q===p?pose.part:q),
   pads:base.pads.map(q=>q.ref===p.ref?pose.pads[i++]:q)}})
 }
 return options.sort((a,b)=>b.gain-a.gain||a.ref.localeCompare(b.ref))
}

export function routeCost(board){
 let length=0,diagonal=0
 for(const t of board.tracks){
  const x=Math.abs(t.x1-t.x2),y=Math.abs(t.y1-t.y2)
  length+=Math.hypot(x,y)
  if(Math.min(x,y)>1e-6)diagonal+=Math.hypot(x,y)
 }
 return {length,diagonal,segments:board.tracks.length,vias:board.vias.length}
}

export function preferOrientation(old,next){
 if(!next.placement.passed||!next.prePour)return false
 const delta=issueDelta(old.issues,next.issues)
 if(delta.resolved.some(i=>i.severity==='hard')&&mayAdopt(old,next,delta))return true
 if(old.rating.stage!==next.rating.stage||
   (old.rating.passed&&!next.rating.passed)||
   next.rating.metrics?.services<old.rating.metrics?.services)return false
 const blockers=c=>c.issues.filter(i=>['hard','unknown'].includes(i.severity))
   .map(i=>JSON.stringify([i.code,i.net,i.ref,i.severity]))
 const remaining=blockers(old)
 for(const key of blockers(next)){
  const i=remaining.indexOf(key)
  if(i<0)return false
  remaining.splice(i,1)
 }
 const a=routeCost(old.board),b=routeCost(next.board)
 return b.vias<=a.vias&&b.length<=a.length+1e-6&&b.segments<=a.segments&&
   (b.diagonal<a.diagonal-1e-6||b.segments<a.segments&&b.diagonal<=a.diagonal+1e-6)
}
