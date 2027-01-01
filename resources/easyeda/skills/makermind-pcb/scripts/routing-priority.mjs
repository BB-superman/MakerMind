import {edgeGap} from './copper-review.mjs'
import {reviewPaths} from './path-review.mjs'

// Coordinates, copper widths and mechanical clearances are in native mil.
// A slot is represented by its two centreline ends and cutter diameter.
export function mechanicalObstacles(holes) {
  return holes.map(({a,b=a,diameter,clearance},index)=>{
    if (a?.length!==2 || b?.length!==2 || ![...a,...b,diameter,clearance].every(Number.isFinite)
      || diameter<=0 || clearance<0) throw Error('无效机械孔 '+index)
    return {a,b,width:diameter+2*clearance,index,clearance}
  })
}

export function routingPasses(snapshot,groups) {
  const nets=new Set(snapshot.Pad.map(p=>p.net).filter(Boolean))
  const remaining=new Set(nets)
  const passes=[]
  for (const name of ['power','critical','buses','local','ground']) {
    const members=groups[name]??[]
    for (const net of members) {
      if (!remaining.delete(net)) throw Error('未知或重复分组的网络 '+net)
    }
    passes.push({name,nets:[...members]})
  }
  if (remaining.size) throw Error('请补充分组 '+[...remaining].join(', '))
  return passes
}

export function routingAudit(snapshot,groups,holes) {
  const passes=routingPasses(snapshot,groups)
  const review=reviewPaths(snapshot,groups)
  const mechanical=mechanicalObstacles(holes)
  const violations=[]
  let minimumReserveMil=null
  const tracks=snapshot.Line.filter(t=>t.net && [1,2].includes(t.layer))
    .map(t=>({net:t.net,a:[t.startX,t.startY],b:[t.endX,t.endY],width:t.lineWidth}))
  const vias=snapshot.Via.map(v=>({net:v.net,a:[v.x,v.y],b:[v.x,v.y],width:v.diameter}))
  for (const trace of [...tracks,...vias]) {
    for (const hole of mechanical) {
      const reserve=edgeGap(trace,hole)
      if (!Number.isFinite(reserve)) throw Error('无效铜几何')
      minimumReserveMil=Math.min(minimumReserveMil??Infinity,reserve)
      if (reserve < -1e-6) violations.push({net:trace.net,at:trace.a,hole:hole.index,
        gapMil:reserve+hole.clearance,requiredMil:hole.clearance})
    }
  }
  for (const pass of passes) {
    const rows=review.rows.filter(r=>pass.nets.includes(r.net))
    pass.vias=rows.reduce((s,r)=>s+r.vias,0)
    pass.lengthMm=Number(rows.reduce((s,r)=>s+r.lengthMm,0).toFixed(4))
  }
  return {passes,violations,minimumReserveMil,mechanicalCount:holes.length,
    crossings:review.findings.filter(f=>f.type==='referenceReview'),review}
}
