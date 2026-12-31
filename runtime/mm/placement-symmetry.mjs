import {placementBounds} from './placement-transform.mjs'
import {placementGraph} from './placement-graph.mjs'

const point=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)
const body=p=>point(p)&&p.width>0&&p.height>0
const mid=values=>{
  const a=values.slice().sort((a,b)=>a-b)
  return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2
}

// Coarse conservative occupancy of both faces. An empty area is a possible
// outline saving, never evidence that a service capacitor should move there.
function distribution(board,rules,holes,protectedRefs,record){
  const {width,height,parts}=board
  if(parts.length<4||!parts.every(body)||board.outline)return
  const n=16,dx=width/n,dy=height/n
  const cells=new Uint8Array(n*n)
  function paint(p,value){
    const b=placementBounds(p)
    for(let y=Math.max(0,Math.floor(b.top/dy));y<Math.min(n,b.bottom/dy);y++)
      for(let x=Math.max(0,Math.floor(b.left/dx));x<Math.min(n,b.right/dx);x++)
        cells[y*n+x]|=value
  }
  for(const z of rules.keepouts??[])if(body(z))paint(z,1)
  for(const h of holes){
    const d=h.clearanceDiameterMm??rules.mountClearanceDiameterMm??h.drill
    if(point(h)&&d>0)paint({...h,width:d,height:d},1)
  }
  for(const p of parts)paint(p,protectedRefs.has(p.ref)?1:2)
  const heights=new Int16Array(n)
  let best=0,box,area=0,sx=0,sy=0,free=0,fx=0,fy=0
  for(let y=0;y<n;y++){
    const stack=[]
    for(let x=0;x<=n;x++){
      const cell=cells[y*n+x]
      if(x<n){
        if(!(cell&1)){free++;fx+=x+.5;fy+=y+.5}
        if(cell&2){area++;sx+=x+.5;sy+=y+.5}
        heights[x]=cell?0:heights[x]+1
      }
      // Largest empty axis-aligned rectangle ending at this row.
      while(stack.length&&(x===n||heights[stack.at(-1)]>heights[x])){
        const h=heights[stack.pop()],left=(stack.at(-1)??-1)+1
        if(h*(x-left)>best){
          best=h*(x-left)
          box=[left*dx,(y+1-h)*dy,x*dx,(y+1)*dy]
        }
      }
      stack.push(x)
    }
  }
  if(!area||!free)return
  const center=[sx/area*dx,sy/area*dy]
  const drift=Math.hypot(sx/area-fx/free,sy/area-fy/free)/n
  record('visualBalance',[],center,drift,.22,{unit:'fraction'},'复核功能区整体分布，保护关键引脚距离')
  if(box)record('visualWhitespace',[],[(box[0]+box[2])/2,(box[1]+box[3])/2],
    best/(n*n),.35,{box,unit:'fraction'},'先复核通道和机械预留，再尝试缩小板框')
}

// mm. mirrorGroups use the coordinate being reflected, e.g.
// {axis:'x',center:10,pairs:[['U1','U2'],['R1','R2']],tolerance:.1}.
// Without an explicit local centre, use the median of the pair midpoints.
export function measureSymmetry(board,rules={}){
  const rows=[],issues=[]
  let cost=0
  function record(code,refs,at,actual,limit,details,repair){
    const row={code,refs,at,actual,limit,...details}
    rows.push(row)
    if(actual<=limit+1e-8)return
    issues.push({...row,severity:'quality',ref:refs[0]??null,required:limit,repair})
    cost+=Math.min(1,actual-limit)
  }
  const parts=new Map(board.parts.map(p=>[p.ref,p]))
  const graph=rules.engineering?.relations??placementGraph(board,rules)
  const role=p=>p.role??graph.roles?.[p.ref]
  const protectedRefs=new Set()
  for(const p of rules.criticalPairs??[])if(p.kind==='filter')protectedRefs.add(p.a.ref)
  for(const s of graph.services??[])if(/^(filter|bulk|decoupling)$/.test(s.kind))protectedRefs.add(s.part.ref)
  for(const p of board.parts)if(/^(bypass|decoupling)$/i.test(role(p)))protectedRefs.add(p.ref)
  const ground=new Set(rules.groundNets??[])
  const supplies=new Set([...(rules.powerNets??[]),...(rules.supplies??[]).map(s=>s.net)])
  const power=p=>supplies.has(p.net)||/^(?:[+-]?\d+(?:\.\d+)?V\d*|[AD]?V(?:DD|CC|IN|OUT|BAT|BUS)\w*|PWR|POWER)(?:$|[_-])/i.test(p.net)
  const grounded=p=>ground.has(p.net)||/^(?:[ADPS]?GND\d*|[AD]?VSS\w*|0V|EARTH|GROUND)(?:$|[_-])/i.test(p.net)
  const caps=new Map(),byRef=new Map()
  for(const p of board.pads??[]){
    if(!byRef.has(p.ref))byRef.set(p.ref,[])
    byRef.get(p.ref).push(p)
  }
  for(const p of board.parts){
    const pads=byRef.get(p.ref)??[]
    if(!/^(cap|capacitor|crystal-cap)$/i.test(role(p))||protectedRefs.has(p.ref)||pads.length!==2)continue
    const signal=pads.filter(q=>q.net&&!grounded(q))
    if(signal.length!==1||!pads.some(grounded))continue
    if(power(signal[0])){protectedRefs.add(p.ref);continue}
    const {net}=signal[0]
    if(!caps.has(net))caps.set(net,[])
    caps.get(net).push(signal[0])
  }
  const tolerance=rules.symmetryToleranceMm??.1
  for(const p of board.parts){
    if(!/^(crystal|xtal)$/i.test(role(p)))continue
    const pins=(byRef.get(p.ref)??[]).filter(q=>q.net&&!grounded(q))
    if(pins.length!==2||pins[0].net===pins[1].net||!pins.every(q=>point(q)&&caps.get(q.net)?.length===1))continue
    const [a,b]=pins.map(q=>caps.get(q.net)[0])
    if(!point(a)||!point(b)||a.ref===b.ref||a.layer!==b.layer||
      pins.some((pin,i)=>pin.layer!=null&&[a,b][i].layer!=null&&pin.layer!==[a,b][i].layer))continue
    // Reflect the actual load pads about the perpendicular bisector of
    // the two signal pads. This works at arbitrary crystal rotation.
    const dx=pins[1].x-pins[0].x,dy=pins[1].y-pins[0].y,d=dx*dx+dy*dy
    if(d<1e-12)continue
    const x=(pins[0].x+pins[1].x)/2,y=(pins[0].y+pins[1].y)/2
    const k=2*((a.x-x)*dx+(a.y-y)*dy)/d
    record('crystalSymmetry',[p.ref,a.ref,b.ref],[x,y],Math.hypot(a.x-k*dx-b.x,a.y-k*dy-b.y),
      tolerance,{nets:pins.map(q=>q.net)},'保持负载引脚距离和回流，比较晶振局部镜像摆放')
    protectedRefs.add(a.ref);protectedRefs.add(b.ref)
  }
  for(const group of rules.mirrorGroups??[]){
    const {axis}=group,cross=axis==='x'?'y':'x'
    if(!['x','y'].includes(axis))continue
    const pairs=(group.pairs??[]).map(pair=>pair.map(ref=>parts.get(ref))).filter(pair=>
      pair.length===2&&pair[0]!==pair[1]&&pair.every(p=>point(p)&&!protectedRefs.has(p.ref)))
    if(!pairs.length)continue
    const center=group.center??mid(pairs.map(([a,b])=>(a[axis]+b[axis])/2))
    for(const [a,b] of pairs)record('channelSymmetry',[a.ref,b.ref],[a.x,a.y],
      Math.hypot(a[axis]+b[axis]-2*center,a[cross]-b[cross]),group.tolerance??tolerance,
      {axis,center},'保留关键回路和锁定件后，按指定功能对镜像试摆')
  }
  const holes=board.holes?.length?board.holes:rules.mountingHoles??[]
  const {width,height}=board
  if(width>0&&height>0&&!board.outline){
    if(holes.length===4&&holes.every(point)){
      const margins=holes.map(h=>[Math.min(h.x,width-h.x),Math.min(h.y,height-h.y)])
      const sides=new Set(holes.map(h=>[h.x<width/2,h.y<height/2].join()))
      const span=i=>Math.max(...margins.map(m=>m[i]))-Math.min(...margins.map(m=>m[i]))
      if(sides.size===4)record('mountMargins',holes.map(h=>h.ref),[width/2,height/2],
        Math.max(span(0),span(1)),tolerance,{margins},'核对螺柱孔中心至对应板边距离，保留机械锁定')
    }
    distribution(board,rules,holes,protectedRefs,record)
  }
  return {cost,rows,issues}
}
