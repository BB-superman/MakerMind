// Native straight traces in mil. Coordinates in evidence retain the editor origin.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

const mm = 0.0254
const round = value => Number(value.toFixed(4))
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1])
const cross = ([x,y],[u,v]) => x*v-y*u
const delta = (a,b) => [a[0]-b[0],a[1]-b[1]]
const key = point => point.map(round).join(',')
const defaults = {
  ground: /^(?:GND|AGND|DGND|PGND|VSS)$/i,
  power: /^(?:VBUS|VCC|VDD|VIN|VOUT|VBAT|[+\-]?\d+V\d*)(?:_|$)/i,
  critical: /(?:^|_)(?:D[PM]|D[+-]|CLK|SCK|SCLK|USB[+-])$/i
}

function intersection(a,b) {
  const u = delta(a.b,a.a), v = delta(b.b,b.a)
  const denominator = cross(u,v)
  if (Math.abs(denominator)<1e-9) return
  const offset = delta(b.a,a.a)
  const t = cross(offset,v)/denominator, s = cross(offset,u)/denominator
  if (t<0 || s<0 || t>1 || s>1) return
  return [round(a.a[0]+t*u[0]),round(a.a[1]+t*u[1])]
}

// Only traverse unbranched chains. Split at junctions, including interior T taps.
function onPad(point,pad,layer) {
  if (pad.layer!==12 && pad.layer!==layer && !pad.hole) return false
  const [shape,w,h]=pad.pad??['RECT',pad.w,pad.h]
  const [dx,dy]=delta(point,[pad.x,pad.y])
  if (![w,h].every(Number.isFinite)) return Math.hypot(dx,dy)<0.001
  const angle=(pad.rotation??0)*Math.PI/180
  const x=Math.abs(dx*Math.cos(angle)+dy*Math.sin(angle))
  const y=Math.abs(dy*Math.cos(angle)-dx*Math.sin(angle))
  if (shape==='ELLIPSE') return (2*x/w)**2+(2*y/h)**2<=1.00001
  if (shape==='OVAL') {
    const r=Math.min(w,h)/2
    return Math.hypot(Math.max(0,x-w/2+r),Math.max(0,y-h/2+r))<=r+1e-5
  }
  return x<=w/2+1e-5 && y<=h/2+1e-5
}

function inspectNet(net,edges,vias,findings,pads,details,critical) {
  const nodes = new Map()
  function link(point,edge) {
    const id = key(point)
    if (!nodes.has(id)) nodes.set(id,{point,edges:[]})
    nodes.get(id).edges.push(edge)
  }
  for (const edge of edges) {
    link(edge.a,edge)
    link(edge.b,edge)
  }
  const viaKeys = new Set(vias.map(v=>key([v.x,v.y])))
  const ends = [...nodes.values()].filter(n=>n.edges.length===1)
  let simple = ends.length===2 && edges.length===nodes.size-1
  for (const node of nodes.values()) {
    const layers = new Set(node.edges.map(e=>e.layer))
    if (node.edges.length>2 || (layers.size>1 && !viaKeys.has(key(node.point)))) simple=false
    if (edges.some(e=>!node.edges.includes(e) && layers.has(e.layer) &&
      Math.abs(distance(e.a,node.point)+distance(node.point,e.b)-distance(e.a,e.b))<1e-6)) {
      simple=false
      node.tap=true
    }
  }
  const adjacent = (point,e) => {
    const node=nodes.get(key(point))
    if (node.tap || node.edges.length!==2 || viaKeys.has(key(point))) return
    const other=node.edges.find(item=>item!==e)
    if (other?.layer===e.layer) return key(other.a)===key(point)?other.b:other.a
  }
  for (const e of edges) {
    if (e.length>=1) continue
    const tags=[]
    const endpoints=[e.a,e.b]
    const contacts=endpoints.map(p=>pads.filter(pad=>onPad(p,pad,e.layer)))
    if (contacts[0].some(p=>contacts[1].includes(p))) tags.push('insidePad')
    else if (contacts.some(list=>list.length)) tags.push('padEntry')
    if (vias.some(v=>{
      const point=[v.x,v.y]
      return Math.abs(distance(e.a,point)+distance(point,e.b)-distance(e.a,e.b))<1e-5
    })) tags.push('viaEntry')
    for (const point of endpoints) {
      const n=nodes.get(key(point))
      if (n.tap || n.edges.length>2) tags.push('branch')
      if (n.edges.some(other=>other.width!==e.width)) tags.push('widthChange')
    }
    if (critical) tags.push('critical')
    const detail={net,layer:e.layer,atMil:e.a,endMil:e.b,lengthMm:round(e.length),
      tags:[...new Set(tags)],pads:[...new Set(contacts.flat().map(p=>p.primitiveId??[p.ref,p.num].join('.')))]}
    details.push(detail)
    const before=adjacent(e.a,e), after=adjacent(e.b,e)
    if (!before || !after) continue
    const direction=delta(e.b,e.a)
    const first=cross(delta(e.a,before),direction)
    const last=cross(direction,delta(after,e.b))
    if (Math.abs(first)>1e-6 && Math.abs(last)>1e-6) {
      detail.shape=first*last<0?'shortZigzag':'shortTurn'
      if (!tags.length && e.length<0.8) findings.push({type:detail.shape,...detail})
    } else if (Math.abs(first)<1e-6 && Math.abs(last)<1e-6) detail.shape='collinear'
  }
  if (!simple) return null
  const seen=new Set()
  let node=ends[0]
  while (node) {
    const edge=node.edges.find(e=>!seen.has(e))
    if (!edge) break
    seen.add(edge)
    node=nodes.get(key(edge.a)===key(node.point)?key(edge.b):key(edge.a))
  }
  if (seen.size!==edges.length) return null
  const direct=distance(ends[0].point,ends[1].point)*mm
  if (!direct) return null
  const ratio=edges.reduce((sum,e)=>sum+e.length,0)/direct
  if (ratio>=1.5 && direct*(ratio-1)>=1)
    findings.push({type:'detour',net,endsMil:ends.map(n=>n.point),ratio:round(ratio),directMm:round(direct)})
  return round(ratio)
}

export function reviewPaths(board,rules={}) {
  const tracks=board.tracks ?? board.Line?.filter(t=>t.net && [1,2].includes(t.layer))
    .map(t=>({net:t.net,layer:t.layer,width:t.lineWidth,x1:t.startX,y1:t.startY,x2:t.endX,y2:t.endY}))
  const vias=board.vias ?? board.Via
  if (!Array.isArray(tracks) || !Array.isArray(vias)) throw Error('需要走线与过孔快照')
  for (const role of Object.keys(defaults)) {
    if (rules[role] !== undefined && (!Array.isArray(rules[role]) ||
      !rules[role].every(name=>typeof name==='string'))) throw Error('网络分类需要名称数组 '+role)
  }
  const matches=(role,name)=>rules[role]?.includes(name) ?? defaults[role].test(name)
  const nets=new Map(), findings=[], unique=new Set(), edges=[]
  function group(net) {
    if (!nets.has(net)) nets.set(net,{net,edges:[],vias:[]})
    return nets.get(net)
  }
  for (const via of vias) group(via.net).vias.push(via)
  for (const {net,layer,width,x1,y1,x2,y2} of tracks) {
    if (![x1,y1,x2,y2].every(Number.isFinite)) throw Error('无效走线坐标')
    const a=[x1,y1], b=[x2,y2], length=distance(a,b)*mm
    const id=JSON.stringify([net,layer,...[key(a),key(b)].sort()])
    if (unique.has(id) || !length) {
      findings.push({type:length?'duplicate':'zero',net,layer,atMil:a})
      continue
    }
    unique.add(id)
    const edge={net,layer,a,b,length,width}
    edges.push(edge)
    group(net).edges.push(edge)
  }
  const viaCounts={ground:0,power:0,signal:0}
  const rows=[], shortDetails=[]
  const pads=board.pads??board.Pad??[]
  for (const {net,edges:lines,vias:holes} of nets.values()) {
    const role=matches('ground',net)?'ground':matches('power',net)?'power':'signal'
    viaCounts[role]+=holes.length
    const detour=inspectNet(net,lines,holes,findings,pads.filter(p=>p.net===net),shortDetails,matches('critical',net))
    if (role!=='ground' && holes.length>=2)
      findings.push({type:'viaReview',net,role,locationsMil:holes.map(v=>[v.x,v.y])})
    rows.push({net,role,vias:holes.length,detour,lengthMm:round(lines.reduce((s,e)=>s+e.length,0))})
  }
  const crossings=new Set()
  const bottom=edges.filter(e=>e.layer===2 && !matches('ground',e.net))
  for (const top of edges.filter(e=>e.layer===1 && matches('critical',e.net))) {
    for (const other of bottom) {
      if (top.net===other.net) continue
      const atMil=intersection(top,other)
      if (!atMil) continue
      const id=JSON.stringify([top.net,other.net,atMil])
      if (crossings.has(id)) continue
      crossings.add(id)
      findings.push({type:'referenceReview',net:top.net,under:other.net,atMil})
    }
  }
  return {scope:'straight traces only; review candidates, verify pads, pours and DRC',
    segments:edges.length,lengthMm:round(edges.reduce((s,e)=>s+e.length,0)),
    shortSegments:[0.25,0.5,0.8,1].map(belowMm=>({belowMm,count:edges.filter(e=>e.length<belowMm).length})),
    viaCounts,rows,findings,shortDetails,padContext:pads.length?'available':'unknown'}
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
  const input=read(process.argv[2])
  const report=reviewPaths(input,process.argv[3]?read(process.argv[3]):{})
  if (!report.segments) throw Error('缺少可评价的走线')
  console.log(JSON.stringify(report,null,2))
}
