// Local trial placement in native mil. Operates on explicit, pre-cleared windows only.
import {edgeGap} from './copper-review.mjs'
import {mechanicalObstacles} from './routing-priority.mjs'

const gap=([l,b,r,t],[x,y,u,v])=>Math.hypot(Math.max(0,l-u,x-r),Math.max(0,b-v,y-t))
const box=([x,y],w,h)=>[x-w/2,y-h/2,x+w/2,y+h/2]
const length=t=>Math.hypot(t.a[0]-t.b[0],t.a[1]-t.b[1])
const sum=lines=>lines.reduce((s,l)=>s+length(l),0)
const inside=([x,y],[l,b,r,t])=>x>=l && x<=r && y>=b && y<=t
const point=p=>[p.x,p.y]

function padBox(p) {
  let [shape,w,h]=p.pad
  if (shape==='POLYGON') {
    const values=w.filter(Number.isFinite)
    const xs=values.filter((_,i)=>i%2===0),ys=values.filter((_,i)=>i%2)
    return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]
  }
  if (!(w>0 && h>0) || p.rotation%90) throw Error('需要正交焊盘或多边形包络')
  return p.rotation%180?box(point(p),h,w):box(point(p),w,h)
}
export function clearance(line,rect) {
  if (inside(line.a,rect)||inside(line.b,rect)) return -line.width/2
  const [l,b,r,t]=rect
  const pts=[[l,b],[l,t],[r,t],[r,b]]
  return Math.min(...pts.map((a,i)=>edgeGap(line,{a,b:pts[(i+1)%4],width:0})))
}

export function fromSnapshot(snapshot,plot) {
  const parts=plot.body.map(({ref,box})=>{
    const c=snapshot.Component.find(c=>c.designator===ref)
    if (!c) throw Error(ref)
    return {ref,box,x:c.x,y:c.y,rotation:c.rotation,locked:c.primitiveLock,id:c.primitiveId}
  })
  const pads=snapshot.Pad.map(p=>({
    ref:parts.find(c=>p.primitiveId.startsWith(c.id))?.ref,num:p.padNumber,
    net:p.net,layer:p.layer,box:padBox(p),x:p.x,y:p.y,
    oval:p.pad[0]==='OVAL'
  }))
  const lines=snapshot.Line.filter(t=>t.net).map(t=>({net:t.net,layer:t.layer,
    a:[t.startX,t.startY],b:[t.endX,t.endY],width:t.lineWidth,locked:t.primitiveLock}))
  const vias=snapshot.Via.map(v=>({net:v.net,a:point(v),b:point(v),layer:12,width:v.diameter,locked:v.primitiveLock}))
  return {parts,pads,lines,vias}
}

export function options(a,b) {
  const dx=b[0]-a[0],dy=b[1]-a[1]
  const d=Math.min(Math.abs(dx),Math.abs(dy))
  const sx=Math.sign(dx)*d,sy=Math.sign(dy)*d
  if (!d || Math.abs(dx)===Math.abs(dy)) return [[a,b]]
  const paths=[[a,[a[0]+sx,a[1]+sy],b],[a,[b[0]-sx,b[1]-sy],b]]
  // A straight pin escape at both ends can pass between offset obstacles.
  for (const fraction of [0.75,0.5,0.25]) {
    const x=sx*fraction,y=sy*fraction
    paths.push([a,[b[0]-x,a[1]],[b[0],a[1]+y],b],
      [a,[a[0],b[1]-y],[a[0]+x,b[1]],b])
  }
  return paths
}

export function transform(item,pivot,dx,dy,angle) {
  const m=Math.round(Math.cos(angle*Math.PI/180)),n=Math.round(Math.sin(angle*Math.PI/180))
  const rotate=([x,y])=>[pivot.x+dx+(x-pivot.x)*m-(y-pivot.y)*n,
    pivot.y+dy+(x-pivot.x)*n+(y-pivot.y)*m]
  const [l,b,r,t]=item.box
  const [x,y]=rotate(point(item))
  const [u,v]=rotate([(l+r)/2,(t+b)/2])
  return {...item,x,y,rotation:(item.rotation??0)+angle,
    box:n?box([u,v],t-b,r-l):box([u,v],r-l,t-b)}
}

export function conflict(line,board,min) {
  const foreign=obj=>obj.net!==line.net && (line.layer===12||obj.layer===12||obj.layer===line.layer)
  return board.pads.some(p=>foreign(p)&&clearance(line,p.box)<min-1e-6) ||
    board.lines.some(t=>foreign(t)&&edgeGap(line,t)<min-1e-6) ||
    board.vias.some(t=>foreign(t)&&edgeGap(line,t)<min-1e-6)
}

function connect(board,links,min,window,keepouts,mechanical) {
  const added=[]
  function visit(i) {
    if (i===links.length) return true
    const {net,layer,width,a,b}=links[i]
    if (!(width>0) || ![1,2].includes(layer) || ![...a,...b].every(Number.isFinite)) throw Error('无效试布端点')
    for (const pts of options(a,b)) {
      const path=pts.slice(1).map((p,k)=>({net,layer,width,a:pts[k],b:p})).filter(t=>length(t)>1e-6)
      if (pts.some(p=>!inside(p,window)) || path.some(t=>conflict(t,board,min)||
        mechanical.some(h=>edgeGap(t,h)<-1e-6)||keepouts.some(rect=>clearance(t,rect)<min))) continue
      board.lines.push(...path)
      added.push(...path)
      if (visit(i+1)) return true
      board.lines.length-=path.length
      added.length-=path.length
    }
    return false
  }
  return visit(0)?added:null
}

// The caller identifies cut traces and supplies pin-to-anchor links for each pose.
// Keep the baseline as an option when all searched poses are worse.
export function trialPlacement(source,job) {
  const {refs,poses,window,keepouts=[],min,bodyGap,cut,links}=job
  if (!(min>0 && bodyGap>0) || window?.length!==4 || !window.every(Number.isFinite)) throw Error('缺少试布边界或工艺间距')
  const moving=item=>refs.includes(item.ref)
  const mechanical=mechanicalObstacles(job.holes??[])
  const pivot=source.parts.find(p=>p.ref===refs[0])
  if (!pivot || refs.some(ref=>!source.parts.some(p=>p.ref===ref&&!p.locked))) throw Error('器件缺失或锁定')
  const removed=source.lines.filter(cut),holes=source.vias.filter(job.cutVia??(()=>false))
  if ([...removed,...holes].some(t=>t.locked)) throw Error('走线或过孔已锁定')
  const fixed=source.parts.filter(p=>!moving(p))
  const rejected={body:0,copper:0,path:0,contact:0}
  const contacts=source.pads.filter(moving).filter(p=>p.net && source.lines.some(t=>
    t.net===p.net && (p.layer===12||p.layer===t.layer) && clearance(t,p.box)<=0))
  const candidates=[]
  const cost=(lines,vias)=>sum(lines)+(job.viaCost??80)*vias.length
  let best=source,bestCost=cost(removed,holes),selected=null
  for (const pose of poses) {
    const [dx,dy,angle]=pose
    if (angle%90) throw Error('只支持直角旋转')
    const move=p=>moving(p)?transform(p,pivot,dx,dy,angle):p
    const parts=source.parts.map(move),pads=source.pads.map(move)
    if (parts.filter(moving).some(p=>!inside(p.box.slice(0,2),window)||!inside(p.box.slice(2),window)||
      mechanical.some(h=>clearance(h,p.box)<0)||fixed.some(q=>gap(p.box,q.box)<bodyGap)||keepouts.some(r=>gap(p.box,r)<bodyGap))) {
      rejected.body++
      continue
    }
    const board={parts,pads,lines:source.lines.filter(t=>!removed.includes(t)),vias:source.vias.filter(t=>!holes.includes(t))}
    const addedVias=job.vias?.(pose)??[]
    if (addedVias.some((v,i)=>!inside(v.a,window)||conflict(v,board,min)||keepouts.some(r=>clearance(v,r)<min)||
      mechanical.some(h=>edgeGap(v,h)<-1e-6)||board.pads.some(p=>clearance(v,p.box)<min)||[...board.vias,...addedVias.slice(0,i)].some(q=>edgeGap(v,q)<min)) ||
      pads.filter(moving).some(p=>pads.some(q=>!moving(q)&&gap(p.box,q.box)<min)||
        [...board.vias,...addedVias].some(v=>clearance(v,p.box)<min)||
        board.lines.some(t=>t.layer===p.layer&&t.net!==p.net&&clearance(t,p.box)<min))) {
      rejected.copper++
      continue
    }
    board.vias.push(...addedVias)
    const added=connect(board,links(board,pose),min,window,keepouts,mechanical)
    if (!added) {rejected.path++;continue}
    if (contacts.some(original=>{
      const pad=pads[source.pads.indexOf(original)]
      return !board.lines.some(t=>t.net===pad.net && (pad.layer===12||pad.layer===t.layer) &&
        clearance(t,pad.box)<=0)
    })) {
      rejected.contact++
      continue
    }
    const penalty=job.penaltyMil?.(board,pose)??0
    if (!Number.isFinite(penalty)||penalty<0) throw Error('无效布局代价')
    const score=cost(added,addedVias)+penalty
    const candidate={pose,lengthMm:sum(added)*.0254,viaCount:addedVias.length,score}
    candidates.push(candidate)
    const gainMm=(cost(removed,holes)-score)*.0254
    if (score<bestCost-1e-6 && gainMm>=(job.minGainMm??0)) {
      best=board
      bestCost=score
      selected={...candidate,added,addedVias}
    }
  }
  return {best,selected,rejected,candidates,baselineMm:sum(removed)*.0254,baselineVias:holes.length}
}
