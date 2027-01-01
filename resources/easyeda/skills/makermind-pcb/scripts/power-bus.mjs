import {powerSpan} from './refine-power.mjs'
import {clearance, conflict} from './trial-placement.mjs'
import {edgeGap} from './copper-review.mjs'
import {mechanicalObstacles} from './routing-priority.mjs'

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const between=(x,a,b)=>x>=Math.min(a,b) && x<=Math.max(a,b)
const same=(a,b)=>distance(a,b)<1e-6

// Work in native mil inside a caller-cleared window. Only the selected
// replaceable chain has been removed from board.lines. No editor writes.
export function planPowerBus(board,holes,job) {
  const {net,layer,source,end,pads,width,endWidth=width,grid=1,min=6,window}=job
  const inside=([x,y])=>between(x,window[0],window[2]) && between(y,window[1],window[3])
  if (!net || !(grid>0 && width>0 && endWidth>0 && min>=0) ||
      !inside(source) || !inside(end) || same(source,end) || !pads.length) throw Error('Invalid bus')
  const taps=pads.map(({ref,num,width,load})=>{
    const matches=board.pads.filter(p=>p.ref===ref && p.net===net &&
      (p.layer===layer || p.layer===12) && (num==null || p.num===num))
    if (matches.length!==1 || !(width>0)) throw Error('Check pad '+ref)
    const pad=matches[0]
    const point=[pad.x,pad.y].map(x=>Math.round(x/grid)*grid)
    const [l,b,r,t]=pad.box
    if (!inside(point) || !between(point[0],l,r) || !between(point[1],b,t)) throw Error('Off pad '+ref)
    if (load && (!inside(load) || !board.pads.some(p=>p.net===net &&
        (p.layer===layer || p.layer===12) && clearance({a:load,b:load,width:0},p.box)<=0))) throw Error('Check load')
    return {point,width,load}
  })
  const candidates=[]
  for (const axis of [0,1]) {
    const other=1-axis
    const dx=end[axis]-source[axis],dy=end[other]-source[other]
    if (!dx) continue
    const corner=[...source]
    corner[axis]=end[axis]
    const limit=Math.min(Math.abs(dx),Math.abs(dy))
    const bends=new Set(dy?[grid,limit]:[0])
    for (const {point} of taps) {
      bends.add(Math.abs(point[axis]-corner[axis]))
      bends.add(Math.abs(point[other]-corner[other]))
    }
    for (const cut of bends) {
      if (cut>limit || (dy && !cut)) continue
      const turn=[...corner],exit=[...corner]
      turn[axis]-=Math.sign(dx)*cut
      exit[other]+=Math.sign(dy)*cut
      const legs=[{a:source,b:turn,k:axis,width},{a:exit,b:end,k:other,width:endWidth}]
      const spans=[]
      let valid=true
      for (const leg of legs) leg.nodes=[leg.a,leg.b]
      for (const {point,width,load} of taps) {
        const choices=[]
        for (const leg of legs) {
          const {a,b,k}=leg
          if (same(a,b) || !between(point[k],a[k],b[k])) continue
          const foot=[...a]
          foot[k]=point[k]
          choices.push({leg,foot,length:distance(point,foot)})
        }
        const best=choices.sort((a,b)=>a.length-b.length)[0]
        if (!best) {valid=false;break}
        best.leg.nodes.push(best.foot)
        if (width>best.leg.width && best.leg!==legs[0]) {valid=false;break}
        if (best.length) spans.push({a:best.foot,b:point,width})
        if (load) spans.push({a:point,b:load,width})
      }
      if (!valid) continue
      for (const {nodes,k,width} of legs) {
        nodes.sort((a,b)=>a[k]-b[k])
        for (let i=1;i<nodes.length;i++) {
          if (!same(nodes[i-1],nodes[i])) spans.push({a:nodes[i-1],b:nodes[i],width})
        }
      }
      if (cut) spans.push({a:turn,b:exit,width:endWidth})
      // Size the feed from the source to each higher-current tap.
      for (const tap of taps) {
        const k=axis
        if (tap.width<=width || !between(tap.point[k],source[k],turn[k])) continue
        for (const s of spans) {
          if (s.a[other]===source[other] && s.b[other]===source[other] &&
              [s.a,s.b].every(p=>between(p[k],source[k],tap.point[k]))) s.width=Math.max(s.width,tap.width)
        }
      }
      const lines=spans.map(s=>({...s,net,layer}))
      if (!lines.every(s=>powerSpan(board,holes,{...s,min})?.length===1)) continue
      // Reject overlaps, unmarked branch crossings and acute junctions.
      if (lines.some((s,i)=>lines.slice(i+1).some(t=>{
        const joint=[s.a,s.b].find(p=>same(p,t.a)||same(p,t.b))
        if (!joint) return edgeGap({...s,width:0},{...t,width:0})<=0
        const a=same(s.a,joint)?s.b:s.a,b=same(t.a,joint)?t.b:t.a
        return (a[0]-joint[0])*(b[0]-joint[0])+(a[1]-joint[1])*(b[1]-joint[1])>0
      }))) continue
      candidates.push({lines,length:lines.reduce((sum,s)=>sum+distance(s.a,s.b),0)})
    }
  }
  return candidates.sort((a,b)=>a.length-b.length)[0]??null
}

// Only an explicitly selected, unconnected stitching via may be shifted.
// Supply approved alternative positions in preference order.
export function searchPowerBus(board,holes,job,via,positions=[]) {
  const original=planPowerBus(board,holes,job)
  if (original) return {...original,move:null}
  if (!via || via.locked || !board.vias.includes(via) || via.net===job.net ||
      board.lines.some(l=>edgeGap(l,via)<=0)) return null
  const fixed={...board,vias:board.vias.filter(v=>v!==via)}
  const obstacles=mechanicalObstacles(holes)
  for (const point of positions) {
    const moved={...via,a:point,b:point}
    if (point.length!==2 || !point.every(Number.isFinite) || conflict(moved,fixed,job.min??6) ||
        fixed.pads.some(p=>clearance(moved,p.box)<=0) ||
        fixed.vias.some(v=>edgeGap(moved,v)<=0) ||
        obstacles.some(h=>edgeGap(moved,h)<0)) continue
    const plan=planPowerBus({...fixed,vias:[...fixed.vias,moved]},holes,job)
    if (plan) return {...plan,move:{from:via.a,to:point}}
  }
  return null
}
