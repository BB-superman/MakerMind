import {conflict, options} from './trial-placement.mjs'
import {edgeGap} from './copper-review.mjs'
import {mechanicalObstacles} from './routing-priority.mjs'

// One span between mandatory anchors. Board includes the proposed placement.
// Caller supplies a pre-cleared routing window and splits at every junction.
export function powerSpan(board, holes, {net,layer,width,a,b,escape=0,min=6}) {
  if (!net || !(width>0) || !Number.isInteger(escape) || escape<0 ||
      ![...a,...b,min].every(Number.isFinite) || min<0) throw Error('Invalid span')
  const obstacles=mechanicalObstacles(holes)
  // Model oblong pads as capsules so their empty corners remain routable.
  const capsules=board.pads.filter(p=>p.oval).map(({net,layer,box})=>{
    const [l,d,r,t]=box
    const width=Math.min(r-l,t-d), radius=width/2
    return {net,layer,width,a:[l+radius,d+radius],b:[r-radius,t-radius]}
  })
  const copper={...board,pads:board.pads.filter(p=>!p.oval),lines:board.lines.concat(capsules)}
  const candidates=options(a,b)
  for (let axis=0;axis<2;axis++) {
    const delta=b[axis]-a[axis]
    for (let d=1;d<=Math.min(escape,Math.abs(delta)-1);d++) {
      const p=[...a]
      p[axis]+=Math.sign(delta)*d
      for (const tail of options(p,b).slice(0,2)) candidates.push([a,...tail])
    }
  }
  const valid=[]
  for (const points of candidates) {
    const lines=points.slice(1).map((p,i)=>({net,layer,width,a:points[i],b:p}))
    let length=0, previous
    const ok=lines.every(line=>{
      const dx=line.b[0]-line.a[0], dy=line.b[1]-line.a[1]
      const size=Math.hypot(dx,dy)
      if (!size || (dx && dy && Math.abs(dx)!==Math.abs(dy))) return false
      if (previous) {
        const dot=(previous[0]*dx+previous[1]*dy)/size
        if (dot<0.7071 || dot>0.9999) return false
      }
      previous=[dx/size,dy/size]
      length+=size
      return !conflict(line,copper,min) && obstacles.every(h=>edgeGap(line,h)>=0)
    })
    if (ok) valid.push({lines,length})
  }
  valid.sort((x,y)=>x.lines.length-y.lines.length || x.length-y.length)
  return valid[0]?.lines ?? null
}
