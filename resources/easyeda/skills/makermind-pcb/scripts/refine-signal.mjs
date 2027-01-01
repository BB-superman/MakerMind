// Local rip-up on an explicit signal scope, mil. All edits are proposed in memory.
import {edgeGap} from './copper-review.mjs'
import {clearance,conflict,options} from './trial-placement.mjs'
import {mechanicalObstacles} from './routing-priority.mjs'

const same=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-5
const length=t=>Math.hypot(t.a[0]-t.b[0],t.a[1]-t.b[1])
const total=lines=>lines.reduce((sum,t)=>sum+length(t),0)
const overlap=(a,b)=>a.layer===b.layer || a.layer===12 || b.layer===12
const touch=(a,b)=>overlap(a,b) && edgeGap(a,b)<=1e-5
const hasPad=(t,p)=>overlap(t,p)&&clearance(t,p.box)<=1e-5
const ends=t=>[t.a,t.b]

function chain(lines) {
  const left=new Set(lines)
  const tips=lines.flatMap(ends).filter(p=>lines.filter(t=>ends(t).some(q=>same(p,q))).length===1)
  if (tips.length!==2) throw Error('请选择一条无分支连续路径')
  const points=[tips[0]]
  while (left.size) {
    const tip=points.at(-1)
    const matches=[...left].filter(t=>ends(t).some(q=>same(q,tip)))
    if (matches.length!==1) throw Error('存在断线或分支')
    const line=matches[0]
    left.delete(line)
    points.push(same(line.a,tip)?line.b:line.a)
  }
  return points
}

function paths(points,via,next) {
  const a=points[0],b=points.at(-1)
  if (!via) return options(a,b)
  if (same(a,via.a)) return options(next,b)
  if (same(b,via.a)) return options(a,next)
  // A via may land inside a segment rather than at a vertex.
  const result=[]
  for (const left of options(a,next)) for (const right of options(next,b)) {
    const u=left.at(-2),v=right[1]
    const dx=next[0]-u[0],dy=next[1]-u[1]
    const ex=v[0]-next[0],ey=v[1]-next[1]
    if (dx*ex+dy*ey<=0) continue
    const straight=Math.abs(dx*ey-dy*ex)<1e-6
    result.push([...left.slice(0,-1),...right.slice(straight?1:0)])
  }
  return result
}

export function refineSignal(board,job) {
  const {net,window,min,select,viaAt,radius=0,step=5,holes=[],keepouts=[],protectedNets=[]}=job
  if (!net || protectedNets.includes(net) || !(min>0 && step>0 && radius>=0) || radius/step>50 ||
      !Number.isFinite(radius) || window?.length!==4 || !window.every(Number.isFinite)) throw Error('精修范围或规则无效')
  const inside=([x,y],r)=>x>=window[0]+r && y>=window[1]+r && x<=window[2]-r && y<=window[3]-r
  const old=board.lines.filter(t=>t.net===net && select(t))
  const via=viaAt && board.vias.find(v=>v.net===net && same(v.a,viaAt))
  if (!old.length || old.some(t=>t.locked||t.width!==old[0].width) || (viaAt && (!via||via.locked)))
    throw Error('检查锁定、过孔和线宽')
  const fixed={...board,lines:board.lines.filter(t=>!old.includes(t)),vias:board.vias.filter(v=>v!==via)}
  const neighbors=[...fixed.lines,...fixed.vias].filter(t=>t.net===net)
  const pads=board.pads.filter(p=>p.net===net)
  const mechanical=mechanicalObstacles(holes)
  const reference=fixed.lines.filter(t=>protectedNets.includes(t.net))
  const blocked=t=>!ends(t).every(p=>inside(p,t.width/2))||conflict(t,fixed,min)||
    mechanical.some(h=>edgeGap(t,h)<0)||keepouts.some(r=>clearance(t,r)<min)||
    reference.some(q=>q.layer!==t.layer&&edgeGap(t,q)<0)
  const layers=[...new Set(old.map(t=>t.layer))]
  if (layers.length!==(via?2:1) || via && neighbors.some(t=>touch(t,via))) throw Error('过孔支路未完整纳入')
  const groups=layers.map(layer=>{
    const lines=old.filter(t=>t.layer===layer)
    if (via && !lines.some(t=>touch(t,via))) throw Error('过孔未接触原路径')
    return {layer,originalLines:lines,points:chain(lines),contacts:neighbors.filter(q=>lines.some(t=>touch(t,q))),
      anchors:pads.filter(p=>lines.some(t=>hasPad(t,p)))}
  })
  let best=null,tried=0
  const original=total(old)
  const style=job.axisStyle
  const score=lines=>style?.simplify ? total(lines)+32*lines.length : total(lines)+(style?16:8)*lines.length+(style?lines.reduce((sum,t)=>
    sum+Math.max(0,Math.min(Math.abs(t.a[0]-t.b[0]),Math.abs(t.a[1]-t.b[1]))-style.corner),0):0)
  for (let dx=-radius;dx<=radius;dx+=step) for (let dy=-radius;dy<=radius;dy+=step) {
    const next=via && [via.a[0]+dx,via.a[1]+dy]
    const moved=via && {...via,a:next,b:next}
    if (moved && (blocked(moved)||pads.some(p=>clearance(moved,p.box)<min)||
      neighbors.some(t=>edgeGap(moved,t)<min))) continue
    const chosen=[]
    for (const {layer,points,contacts,anchors,originalLines} of groups) {
      const canKeep=(!via || same(next,via.a)) && !originalLines.some(blocked)
      let local=canKeep ? {lines:originalLines,cost:score(originalLines)} : null
      const candidates=paths(points,via,next)
      if(style && !via){
        const [x,y]=points[0], [u,v]=points.at(-1)
        const dx=Math.sign(u-x),dy=Math.sign(v-y)
        const span=Math.min(Math.abs(x-u),Math.abs(y-v))
        const c=style.corner
        if(!style.simplify) for(const lead of [c,2*c,3*c]){
          if(span<2*lead+1.5*c)continue
          const start=[x+dx*lead,y+dy*lead],end=[u-dx*lead,v-dy*lead]
          candidates.push([[x,y],start,[end[0]-dx*c,start[1]],[end[0],start[1]+dy*c],end,[u,v]],
            [[x,y],start,[start[0],end[1]-dy*c],[start[0]+dx*c,end[1]],end,[u,v]])
        }
        if(!style.simplify) for(const fraction of [.25,.5,.75]){
          const midX=x+Math.round((u-x)*fraction),midY=y+Math.round((v-y)*fraction)
          if(Math.min(Math.abs(midX-x),Math.abs(midX-u))>=c*1.5 && Math.abs(y-v)>=3*c)
            candidates.push([[x,y],[midX-dx*c,y],[midX,y+dy*c],[midX,v-dy*c],[midX+dx*c,v],[u,v]])
          if(Math.min(Math.abs(midY-y),Math.abs(midY-v))>=c*1.5 && Math.abs(x-u)>=3*c)
            candidates.push([[x,y],[x,midY-dy*c],[x+dx*c,midY],[u-dx*c,midY],[u,midY+dy*c],[u,v]])
        }
        for(const cut of [style.corner,style.corner*1.5,style.corner*2]){
          if(span<cut+style.corner)continue
          candidates.push([[x,y],[u-dx*cut,y],[u,y+dy*cut],[u,v]],
            [[x,y],[x,v-dy*cut],[x+dx*cut,v],[u,v]])
        }
      }
      for (const pts of candidates) {
        tried++
        const lines=pts.slice(1).map((b,i)=>({net,layer,a:pts[i],b,width:old[0].width}))
        if (lines.some(t=>length(t)<1e-5||blocked(t)) ||
          contacts.some(q=>ends(q).some(p=>{
            const probe={a:p,b:p,width:0,layer}
            return originalLines.some(t=>touch(t,probe)) && !lines.some(t=>touch(t,probe))
          })) ||
          contacts.some(q=>!lines.some(t=>touch(t,q))) ||
          anchors.some(p=>!lines.some(t=>hasPad(t,p))) ||
          neighbors.some(q=>!contacts.includes(q)&&lines.some(t=>touch(t,q))) ||
          pads.some(p=>!anchors.includes(p)&&lines.some(t=>hasPad(t,p)))) continue
        if(style && (total(lines)>original*style.maxRatio || lines.length>old.length+4 ||
          !style.accept(lines,fixed)))continue
        const cost=score(lines)
        if (!local||cost<local.cost) local={cost,lines}
      }
      if (!local) break
      chosen.push(local)
    }
    if (chosen.length!==groups.length) continue
    const lines=chosen.flatMap(c=>c.lines)
    const saved=original-total(lines)
    if (!style && (saved < -1e-5 || lines.length>old.length || (lines.length===old.length && saved<5))) continue
    const benefit=style?score(old)-score(lines):saved+8*(old.length-lines.length)-0.12*Math.hypot(dx,dy)
    if (benefit>0 && (!best || benefit>best.benefit)) best={lines,moved,saved,benefit}
  }
  if (!best) return {board,net,tried,changed:false}
  return {net,tried,changed:true,savedMm:best.saved*.0254,old,via,added:best.lines,moved:best.moved,
    board:{...fixed,lines:fixed.lines.concat(best.lines),vias:best.moved?fixed.vias.concat(best.moved):fixed.vias}}
}
