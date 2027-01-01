import { packages } from './skill-catalog.mjs'
// Synthetic mm geometry. Axis/45° straight round-capped traces and through
// vias only. Transactions are per net. No fill connectivity or DRC inferred.
// Treat unmodelled pad extents as anchors (as in H4). Explicit protectedNets,
// specialNets, testNets, antennaNets and per-object purpose/flags win.
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {skillsDirectory} from './skills.mjs'
import {geometry} from './path-search.mjs'
import {streamlineLeg} from './route-trunk.mjs'
const load=name=>import(pathToFileURL(join(skillsDirectory(),packages.geometry,'scripts',name+'.mjs')))
const [{edgeGap},{measureRouting,padContact}]=await Promise.all(['copper-review','measure-routing'].map(load))

const eps=1e-7
const start=t=>[t.x1,t.y1], end=t=>[t.x2,t.y2], at=p=>[p.x,p.y]
const delta=(a,b)=>[a[0]-b[0],a[1]-b[1]]
const dist=(a,b)=>Math.hypot(...delta(a,b))
const same=(a,b)=>dist(a,b)<=eps
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0]
const track=(t,a,b)=>({...t,x1:a[0],y1:a[1],x2:b[0],y2:b[1]})
const line=t=>({a:start(t),b:end(t),width:t.width,layer:t.layer})
const disk=(a,width=0,layer)=>({a,b:a,width,layer})
const hole=v=>disk(at(v),v.diameter)
const anchor=p=>({...disk(at(p),0,p.layer),pad:p})
const onLayer=(u,v)=>u.layer==null||v.layer==null||u.layer===v.layer
const touch=(u,v)=>u.pad?padContact(u.pad,v):v.pad?padContact(v.pad,u):onLayer(u,v)&&edgeGap(u,v)<=eps
const length=t=>dist(start(t),end(t))
const positive=x=>Number.isFinite(x)&&x>0

function protectedNets(b,r) {
  const skip=new Set([...Object.keys(r.planes??{}),...['protectedNets','specialNets','testNets','antennaNets']
    .flatMap(k=>r[k]??[])])
  for (const p of r.differentialPairs??[]) {skip.add(p.p); skip.add(p.n)}
  for (const p of [...(r.highSpeed??[]),...(r.supplies??[]),...(b.pours??[])]) {
    skip.add(p.net); skip.add(p.returnNet); skip.add(p.referenceNet)
  }
  const special=new Set([...(r.intent?.antennas??[]),...(b.parts??[]).filter(p=>
    p.antenna||p.testPoint||/antenna|testpoint/i.test(p.role)).map(p=>p.ref)])
  for (const p of [...b.tracks,...b.vias,...b.pads]) {
    if (p.locked||p.protected||p.test||p.testPoint||p.special||p.antenna||p.differential||p.lengthMatched||
      (p.purpose && !['signal','route','routing'].includes(p.purpose))||special.has(p.ref)||
      /^(?:TP|ANT)\d+$/i.test(p.ref)||/(?:^|[_-])(?:ANT(?:ENNA)?\d*|RF|TEST|TP\d*)(?:$|[_-])/i.test(p.net))
      skip.add(p.net)
  }
  return skip
}

// All pad contacts must touch same-layer copper in one connected component.
// Discover physical contacts including T junctions, midspan vias and crossings.
function component(ts,vs,pads) {
  const objects=[...ts.map(line),...vs.map(hole),...pads.filter(p=>p.width>0&&p.height>0).map(anchor)]
  const first=objects.find(o=>!o.pad&&touch(o,anchor(pads[0])))
  if (!first) return null
  const todo=[first], seen=new Set()
  while (todo.length) {
    const item=todo.pop()
    for (let i=0;i<objects.length;i++) if (!seen.has(i)&&!(item.pad&&objects[i].pad)&&touch(item,objects[i])) {
      seen.add(i)
      todo.push(objects[i])
    }
  }
  if (!pads.every(p=>objects.some((o,i)=>!o.pad&&seen.has(i)&&touch(anchor(p),o)))) return null
  return {tracks:ts.filter((_,i)=>seen.has(i)),vias:vs.filter((_,i)=>seen.has(ts.length+i))}
}

// Generate both elbow orders, using a real short chamfer instead of
// subdividing the diagonal. Preserve segment width and layer.
function alternatives(a,b,r) {
  const [dx,dy]=delta(b,a), x=Math.abs(dx),y=Math.abs(dy)
  if (Math.min(x,y)<eps) return [[a,b]]
  const k=Math.min(x,y,r.maxDiagonalMm/Math.SQRT2)
  const lx=Math.sign(dx)*k,ly=Math.sign(dy)*k
  return [[a,[b[0]-lx,a[1]],[b[0],a[1]+ly],b],[a,[a[0],b[1]-ly],[a[0]+lx,b[1]],b]]
    .map(path=>path.filter((p,i)=>!i||!same(p,path[i-1])))
}

function permitted(t,board,r,obstacles) {
  const margin=t.width/2+(r.minEdgeMm??r.minEdge??0)
  for (const [x,y] of [start(t),end(t)]) {
    if (Math.min(x,y,board.width-x,board.height-y)<margin-eps) return false
  }
  if (length(t)<(r.minSegmentMm??0)-eps) return false
  const l=line(t)
  return obstacles.every(o=>!onLayer(l,o)||edgeGap(l,o)>=r.minClearance-eps)
}

function simplify(board,r,net,pads,original,viaList) {
  const changes=[]
  let ts=original,vs=viaList
  const record=(kind,tracks=[],added=[],vias=[])=>{
    changes.push({net,kind,removed:{tracks,vias},added:{tracks:added,vias:[]}})
    ts=ts.filter(t=>!tracks.includes(t)).concat(added)
    vs=vs.filter(v=>!vias.includes(v))
  }
  const obstacles=[
    ...board.tracks.filter(t=>t.net!==net).map(line),
    ...board.vias.filter(v=>v.net!==net).map(hole),
    ...board.pads.filter(p=>p.net!==net).map(p=>disk(at(p),Math.hypot(p.width??0,p.height??0),p.hole?null:p.layer)),
    ...(r.keepouts??[]).map(z=>disk(at(z),Math.hypot(z.width,z.height),z.layer))
  ]
  const unique=new Set()
  for (const t of original) {
    if (length(t)<=eps) { record('zero',[t]); continue }
    const id=JSON.stringify([t.layer,t.width,...[start(t),end(t)].sort()])
    if (unique.has(id)) record('duplicate',[t])
    unique.add(id)
  }
  const main=component(ts,vs,pads)
  if (!main) return null
  if (main.tracks.length!==ts.length||main.vias.length!==vs.length)
    record('isolated',ts.filter(t=>!main.tracks.includes(t)),[],vs.filter(v=>!main.vias.includes(v)))
  for (const v of [...vs]) {
    const layers=new Set(ts.filter(t=>touch(line(t),hole(v))).map(t=>t.layer))
    if (layers.size>=2) continue
    const next=component(ts,vs.filter(q=>q!==v),pads)
    if (next && next.tracks.length===ts.length && next.vias.length===vs.length-1) record('unused-via',[],[],[v])
  }
  const anchors=[...pads.map(anchor),...vs.map(hole)]
  const fixed=(p,layer)=>anchors.some(a=>touch(disk(p,0,layer),a))
  // Remove open tails only when no anchor lies anywhere on that segment.
  for (;;) {
    const tail=ts.find(t=>!anchors.some(a=>touch(line(t),a)) &&
      [start(t),end(t)].some(p=>!ts.some(u=>t!==u&&touch(disk(p,0,t.layer),line(u)))))
    if (!tail) break
    const next=component(ts.filter(t=>t!==tail),vs,pads)
    if (!next || next.tracks.length!==ts.length-1 || next.vias.length!==vs.length) break
    record('tail',[tail])
  }
  // Never move a junction or shared interior contact.
  const free=(rows,a,b)=>rows.every(t=>{
    const l=line(t)
    const terminal=o=>touch(o,disk(a,0,t.layer))||touch(o,disk(b,0,t.layer))
    return anchors.every(o=>!touch(l,o)||terminal(o)) && ts.every(u=>{
      if (rows.includes(u)||!touch(l,line(u))) return true
      return [start(u),end(u)].some(p=>same(p,a)||same(p,b))
    })
  })
  const localDefects=tracks=>measureRouting({...board,tracks,vias:vs,pads},r).issues
    .filter(i=>['ACUTE','RIGHT_ANGLE','LONG_DIAGONAL','FRAGMENT','OFF_ANGLE','DUPLICATE_COPPER','BODY_CROSSING'].includes(i.code)).length
  let serial=0
  function replace(kind,rows,a,b) {
    if (same(a,b)||!free(rows,a,b)) return false
    const before=localDefects(ts)
    for (const path of alternatives(a,b,r)) {
      const added=path.slice(1).map((p,i)=>{
        const t=track(rows[0],path[i],p)
        if (i) for (const field of ['id','ref']) if (t[field]!=null) t[field]+=':clean'+(++serial)
        return t
      })
      if (!added.every(t=>permitted(t,board,r,obstacles))) continue
      const rest=ts.filter(t=>!rows.includes(t))
      if (localDefects(rest.concat(added))>=before) continue
      const connected=component(rest.concat(added),vs,pads)
      if (!connected || connected.tracks.length!==rest.length+added.length || connected.vias.length!==vs.length) continue
      record(kind,rows,added)
      return true
    }
    return false
  }
  function join() {
    for (let i=0;i<ts.length;i++) for (let j=0;j<i;j++) {
      const t=ts[i],u=ts[j]
      if (t.layer!==u.layer || t.width!==u.width) continue
      const x=[start(t),end(t)],y=[start(u),end(u)]
      const d=delta(x[1],x[0])
      if (y.every(p=>Math.abs(cross(d,delta(p,x[0])))<=eps*length(t))) {
        const pts=[...x,...y].sort((a,b)=>dot(d,delta(a,b)))
        const overlap=length(t)+length(u)-dist(pts[0],pts[3])
        if (overlap < -eps) continue
        if (overlap<=eps && (fixed(pts[1],t.layer)||ts.some(v=>v!==t&&v!==u&&touch(line(v),disk(pts[1],0,t.layer))))) continue
        record(overlap>eps?'overlap':'collinear',[t,u],[track(t,pts[0],pts[3])])
        return true
      }
      const p=x.find(a=>y.some(b=>same(a,b)))
      if (!p || fixed(p,t.layer)) continue
      const a=x.find(q=>!same(q,p)),b=y.find(q=>!same(q,p))
      if (dot(delta(a,p),delta(b,p))>=-eps || Math.min(length(t),length(u))<(r.minSegmentMm??0)) {
        if (replace('bend',[t,u],a,b)) return true
      }
    }
    return false
  }
  while (join()) { /* each pass removes copper redundancy or a measured defect */ }
  for (const t of [...ts]) {
    const [x,y]=delta(start(t),end(t))
    if (Math.min(Math.abs(x),Math.abs(y))>eps && length(t)>r.maxDiagonalMm+eps)
      replace('diagonal',[t],start(t),end(t))
  }
  if (!changes.length) return null
  const final=component(ts,vs,pads)
  if (!final || final.tracks.length!==ts.length || final.vias.length!==vs.length) return null
  return {tracks:ts,vias:vs,changes}
}

// A pad-to-pad detour may touch the via that already feeds its first pad.
// Walk back only through unbranched traces and keep the via in place.
function viaTee(board,rules,leg,pads,vs,peers){
  const t=leg[0], layer=t.layer
  const a=start(t), b=end(leg.at(-1)), d=delta(b,a)
  if(!leg.every(u=>u.layer===layer&&u.width===t.width)||rules.minEscapeMm||
    same(a,b)||Math.min(...d.map(Math.abs))>eps)return
  const terminals=[a,b].map(x=>pads.find(p=>p.layer===layer&&same(x,at(p))))
  if(!terminals.every(Boolean))return
  const rows=[...leg]
  let p=a
  for(;;){
    const options=peers.filter(u=>u.layer===layer&&!rows.includes(u)&&(same(start(u),p)||same(end(u),p)))
    if(options.length!==1||options[0].width!==t.width)return
    const u=options[0]
    rows.push(u)
    p=same(start(u),p)?end(u):start(u)
    if(vs.some(v=>same(at(v),p)))break
  }
  const via=vs.find(v=>same(at(v),p))
  if(!leg.some(u=>touch(line(u),hole(via))))return
  const f=dot(delta(p,a),d)/dot(d,d)
  if(f<=0||f>=1)return
  const foot=a.map((x,i)=>x+f*d[i])
  const rest=board.tracks.filter(u=>!rows.includes(u))
  const other=[...rest.filter(u=>u.net===t.net).map(line),...vs.filter(v=>v!==via).map(hole),
    ...pads.filter(q=>!terminals.includes(q)).map(anchor)]
  if(rows.some(u=>other.some(o=>touch(line(u),o))))return
  const added=[track(t,a,b),track(leg[1],p,foot)]
  const clear=geometry({...board,tracks:rest},rules,t.net,...terminals)
  if(added.some(u=>length(u)<Math.max(t.width,rules.minSegmentMm??0)||
    !clear({x:u.x1,y:u.y1,layer},{x:u.x2,y:u.y2,layer},t.width))||
    length(added[0])+length(added[1])>=rows.reduce((s,u)=>s+length(u),0))return
  return {rows,added}
}

export function cleanRoutes(input,rules={},generated=[]) {
  const {board,legs}=structuredClone({board:input,legs:generated}),changes=[]
  const review=()=>measureRouting(board,rules).issues.concat(powerIssues(board,rules),routeZoneIssues(board,rules))
  let issues=review()
  if (issues.some(i=>/^MISSING_(BOUNDS|LAYERS|PAD|TRACK|VIA|tracks|pads|vias|minClearance|minWidth|maxDiagonalMm)$/.test(i.code))
    || ![rules.minWidth,rules.minClearance,rules.maxDiagonalMm].every(positive)) return {board,changes,issues}
  const skip=protectedNets(board,rules)
  // Only newly generated legs, after every other network has had its turn.
  // The host of an explicit antenna keepout can also have ordinary IO pins.
  const ordinary=protectedNets({...board,parts:board.parts?.map(p=>p.antenna&&
    rules.keepouts?.some(z=>z.owner===p.ref)?{...p,antenna:false}:p)},rules)
  for(const {net,tracks} of legs){
    if(ordinary.has(net)||!tracks.every(t=>board.tracks.includes(t)))continue
    const pads=board.pads.filter(p=>p.net===net)
    if(pads.length<2)continue
    const rest=board.tracks.filter(t=>!tracks.includes(t))
    const peers=rest.filter(t=>t.net===net)
    const vs=board.vias.filter(v=>v.net===net)
    const clear=geometry({...board,tracks:rest},rules,net,pads[0],pads[1])
    const terminals=pads.filter(p=>!peers.some(t=>touch(anchor(p),line(t))))
    const tee=viaTee(board,rules,tracks,pads,vs,peers)
    const added=tee?.added??streamlineLeg(tracks,rules,clear,terminals,peers)
    if(added===tracks)continue
    const removed=tee?.rows??[...tracks]
    const first=added[0],a=start(first),d=delta(end(first),a)
    // A diagonal leaving the extended axis at 45 degrees would form an
    // acute fork. Project its far end onto the trunk to make a true tee.
    if(!same(a,start(tracks[0]))&&peers.some(t=>same(start(t),a)||same(end(t),a))){
      let invalid=false
      for(const t of peers){
        if(t.layer!==first.layer||(!same(start(t),a)&&!same(end(t),a)))continue
        const b=same(start(t),a)?end(t):start(t)
        const f=dot(delta(b,a),d)/dot(d,d)
        if(f<=eps)continue
        const foot=[a[0]+d[0]*f,a[1]+d[1]*f]
        if(f>=1||[...pads.map(anchor),...vs.map(hole)].some(o=>touch(o,disk(a,0,t.layer)))||
          dist(foot,b)<Math.max(t.width,rules.minSegmentMm??0)||
          !clear({x:foot[0],y:foot[1],layer:t.layer},{x:b[0],y:b[1],layer:t.layer},t.width)){
          invalid=true;break
        }
        removed.push(t)
        added.push(track(t,foot,b))
      }
      if(invalid)continue
    }
    const remaining=peers.filter(t=>!removed.includes(t))
    const joined=component([...remaining,...added],vs,pads)
    if(!joined||joined.tracks.length!==remaining.length+added.length||joined.vias.length!==vs.length)continue
    const original=board.tracks
    board.tracks=rest.filter(t=>!removed.includes(t)).concat(added)
    const next=review()
    const previous=issues.map(i=>JSON.stringify([i.net,i.code,i.severity]))
    if(next.some(i=>{
      const k=previous.indexOf(JSON.stringify([i.net,i.code,i.severity]))
      if(k<0)return true
      previous.splice(k,1)
      return false
    })){board.tracks=original;continue}
    issues=next
    changes.push({net,kind:'trunk',removed:{tracks:removed,vias:[]},added:{tracks:added,vias:[]}})
  }
  for (const net of new Set(board.tracks.map(t=>t.net))) {
    if (!net || skip.has(net)) continue
    const pads=board.pads.filter(p=>p.net===net)
    if (pads.length<2) continue
    const oldTracks=board.tracks, oldVias=board.vias
    const result=simplify(board,rules,net,pads,oldTracks.filter(t=>t.net===net),oldVias.filter(v=>v.net===net))
    if (!result) continue
    board.tracks=oldTracks.filter(t=>t.net!==net).concat(result.tracks)
    board.vias=oldVias.filter(v=>v.net!==net).concat(result.vias)
    const next=review()
    // Never exchange one defect for a different new hard or missing check.
    const counts=new Map()
    const signature=i=>JSON.stringify([i.severity,i.code,i.net])
    for (const i of issues) counts.set(signature(i),(counts.get(signature(i))??0)+1)
    const regression=next.some(i=>{
      const k=signature(i)
      counts.set(k,(counts.get(k)??0)-1)
      return counts.get(k)<0 && (i.severity!=='quality'||['BODY_CROSSING','ACUTE','RIGHT_ANGLE','FRAGMENT','OFF_ANGLE'].includes(i.code))
    })
    if (regression) {
      board.tracks=oldTracks
      board.vias=oldVias
    } else {
      changes.push(...result.changes)
      issues=next
    }
  }
  return {board,changes,issues}
}

import {powerIssues,routeZoneIssues} from './path-search.mjs'
