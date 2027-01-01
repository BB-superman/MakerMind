/**
 * Offline rectangular body measurements, mm. Board spans [0,width] × [0,height],
 * no custom outline. Parts use center coordinates, local width/height, angle
 * in degrees (default 0, positive X toward positive Y), layer (number or
 * nonempty string, strict equality), throughHole?, module? (name or number).
 * Rules are external inputs, not inferred from the candidate:
 * minClearance, minEdge, optional maxWidth/maxHeight, expectedRefs: string[],
 * locks: [{ref,x,y,angle,layer}], keepouts: [{x,y,width,height,angle?,layer?}]
 * (centered, both sides if unspecified), maxDensity: fraction of board area
 * per face, congestionRadius and maxNeighbors for center-based local crowding.
 * maxModuleSpan? caps center diameter of each multi-part module in XY.
 * Without a cap, module spans are descriptive. Without maxDensity, space
 * uses the worst face's quadrant balance (100 for equal occupied shares,
 * 0 for all area in one quadrant). This heuristic has no hard threshold.
 * Quadrants TL,TR,BL,BR use clipped body areas, not centers; occupied area
 * is additive, not union. Overlaps and off-board bodies invalidate space.
 * criticalPairs: [{a:{ref,pin},b:{ref,pin},maxDistance,net?}] (absolute pads),
 * thermalPairs: [{a:ref,b:ref,minDistance}] (body gap proxy, no temperature),
 * thermalVias: [{ref,net,radius,minCount}] counts distinct board.vias
 * [{x,y,net}] of the specified net within radius of part center (inclusive).
 * No inference about plating, stack span, copper continuity or heat flow.
 * silkscreen: {angles:[degrees],clearance,refs?:string[]} requires one
 * board.silkscreen rectangle {ref,x,y,width,height,angle,layer} per target
 * (all parts by default), on its part face. All supplied labels are checked
 * against all same-face parts incl. self. Each part must supply courtyard:
 * {width,height} centered and rotated with the part, enclosing its body.
 * Text boxes describe visible extents. No font or glyph analysis.
 * alignmentGroups: [{refs,axis:'x'|'y',tolerance,angle?,pitch?}] along axis,
 * access: [{ref,side:'left'|'right'|'top'|'bottom',angle,depth,width}]
 * where top is y=0, angle is required installed orientation and depth is
 * maximum setback from edge. Clear corridor extends from body to board edge.
 * Scores use worst deficit per dimension. No evidence => null. This is
 * neither electrical verification nor an approval for fabrication.
 */
const eps = 1e-8
const num = Number.isFinite
const positive = n => num(n) && n > 0
const valid = n => num(n) && n >= 0
const id = v => typeof v === 'string' && v.trim().length > 0
const point = p => num(p?.x) && num(p?.y)
const rect = p => point(p) && positive(p.width) && positive(p.height) &&
  (p.angle === undefined || num(p.angle))
const angleDiff = (a,b) => Math.abs(((a-b)%360 + 540)%360 - 180)
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
const sameFace = (a,b) => a.throughHole || b.throughHole || a.layer === b.layer

// Clip a convex polygon to one axis-aligned half-plane.
function clip(poly,axis,limit,sign) {
  const out=[]
  for (let i=0;i<poly.length;i++) {
    const a=poly[i], b=poly[(i+1)%poly.length]
    const inside=sign*(a[axis]-limit)>=0
    if (inside) out.push(a)
    if (inside !== (sign*(b[axis]-limit)>=0)) {
      const t=(limit-a[axis])/(b[axis]-a[axis])
      out.push({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)})
    }
  }
  return out
}
function area(poly) {
  return Math.abs(poly.reduce((sum,p,i)=>{
    const q=poly[(i+1)%poly.length]
    return sum+p.x*q.y-p.y*q.x
  },0))/2
}
function quadrants(face,w,h) {
  const occupied=[0,0,0,0]
  for (const p of face) {
    const poly=clip(clip(clip(clip(p.corners,'x',0,1),'x',w,-1),'y',0,1),'y',h,-1)
    for (let i=0;i<4;i++) {
      const half=clip(poly,'x',w/2,i%2?1:-1)
      occupied[i]+=area(clip(half,'y',h/2,i<2?-1:1))
    }
  }
  const total=occupied.reduce((a,b)=>a+b,0)
  const free=occupied.map(n=>w*h/4-n)
  const imbalance=total>0?occupied.reduce((s,n)=>s+Math.abs(n/total-0.25),0)/1.5:1
  return {occupied,free,balance:Math.max(0,Math.round(100*(1-imbalance)))}
}

function margins(b,{width,height}){
  return {left:b.left,top:b.top,right:width-b.right,bottom:height-b.bottom}
}

// Grant only one documented body exception. Copper always stays inside all four edges.
export function edgeOverhang(p,rules,pads,frame) {
  const entries=rules.bodyOverhangs?.filter(v=>v.ref===p.ref)
  const locks=rules.locks?.filter(l=>l.ref===p.ref)
  if(entries?.length!==1||locks?.length!==1||!positive(frame?.width)||!positive(frame?.height))return null
  const [r]=entries,[l]=locks
  if (!['left','top','right','bottom'].includes(r.side)||!id(r.source)||
      !positive(r.maxMm)||!positive(r.minPadEdgeMm)||!num(r.angle)||r.angle!==p.angle||
      l.angle!==p.angle||l.layer==null||l.layer!==p.layer||!point(p)||!point(l)||
      Math.abs(l.x-p.x)>=eps||Math.abs(l.y-p.y)>=eps)return null
  const copper=pads?.filter(q=>q.ref===p.ref)
  if (!copper?.length || copper.some(q=>!rect(q)||q.shape==='circle'&&q.width!==q.height))return null
  const edges=copper.map(q=>margins(box(q.shape==='circle'?{...q,angle:0}:q),frame))
  const padEdge=Math.min(...edges.map(e=>e[r.side]))
  if(edges.some(e=>Math.min(...Object.values(e))+eps<(rules.minEdge??0)))return null
  return padEdge+eps>=r.minPadEdgeMm?{...r,padEdge}:null
}

// Legacy callers supplied no board dimensions. Only the top edge is known.
export function topOverhang(p,rules,pads) {
  const allowance=edgeOverhang(p,rules,pads,{width:Number.MAX_VALUE,height:Number.MAX_VALUE})
  return allowance?.side==='top'?allowance:null
}

function box(p) {
  const r = ((p.angle ?? 0)%360)*Math.PI/180
  const c = Math.cos(r), s = Math.sin(r)
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j]) => ({
    x:p.x+(i*p.width*c-j*p.height*s)/2,
    y:p.y+(i*p.width*s+j*p.height*c)/2
  }))
  const xs = corners.map(v=>v.x), ys = corners.map(v=>v.y)
  return {...p,corners,axes:[[c,s],[-s,c]],left:Math.min(...xs),right:Math.max(...xs),
    top:Math.min(...ys),bottom:Math.max(...ys)}
}

// Signed penetration by separating axes, Euclidean gap by vertex to box.
function gap(a,b) {
  const projection = (p,x,y) => p.corners.map(v=>v.x*x+v.y*y)
  let d = -Infinity
  for (const [x,y] of [...a.axes,...b.axes]) {
    const u = projection(a,x,y), v = projection(b,x,y)
    d = Math.max(d, Math.min(...u)-Math.max(...v), Math.min(...v)-Math.max(...u))
  }
  if (d <= eps) return d
  function nearest(p,q) {
    return Math.min(...p.corners.map(v=>Math.hypot(...q.axes.map(([x,y],i)=>
      Math.max(0,Math.abs((v.x-q.x)*x+(v.y-q.y)*y)-(i?q.height:q.width)/2)))))
  }
  return Math.min(nearest(a,b),nearest(b,a))
}

// Adapted from zsy-smu/check_placement_collision.py:133-141 (MIT, see
// ../provenance/r2-geometry.md). Use opposing extrema, not intersection
// width, so a wholly contained body can escape. Only a proposal: rotated
// boxes use conservative AABBs and other obstacles still need a recheck.
function separation(fixed,moving,clearance) {
  const choices=[
    ['+x',fixed.right-moving.left],['-x',moving.right-fixed.left],
    ['+y',fixed.bottom-moving.top],['-y',moving.bottom-fixed.top]
  ]
  const [direction,d]=choices.reduce((a,b)=>a[1]<=b[1]?a:b)
  const distanceMm=Math.ceil((d+clearance)*1000-1e-9)/1000
  const delta=direction[0]==='+'?distanceMm:-distanceMm
  return {move:moving.ref,against:fixed.ref??null,direction,distanceMm,
    dx:direction[1]==='x'?delta:0,dy:direction[1]==='y'?delta:0}
}

export function measurePlacement(board={},rules={}) {
  const issues = [], measurements = {edges:[],closest:null,density:[],crowding:[],
    thermal:[],critical:[],alignment:[],access:[],modules:[],whitespace:[],
    silkscreen:[],thermalVias:[]}
  const metrics = {placement:null,space:null,visual:null,thermal:null,maintenance:null}
  const missing = new Set()
  function issue(key,code,severity,p,actual,required,reason,repair,penalty=100) {
    if (severity === 'unknown') missing.add(key)
    else metrics[key] = Math.min(metrics[key]??100,Math.max(0,Math.round(100-penalty)))
    issues.push({code,source:'measure-placement/'+key,severity,ref:p?.ref??null,
      net:p?.net??null,layer:p?.layer??null,at:point(p)?[p.x,p.y]:null,
      actual:actual??null,required:required??null,reason,repair})
  }
  function unknown(key,field,p) {
    issue(key,'missing_'+field,'unknown',p,null,field,'输入缺失、重复或不支持','补齐并核对 '+field)
  }
  function check(key,code,p,value,limit,min,reason,repair,hard=false) {
    metrics[key] ??= 100
    const deficit = min ? limit-value : value-limit
    if (deficit > eps) issue(key,code,hard?'hard':'quality',p,value,limit,reason,repair,
      hard?100:Math.max(1,100*deficit/Math.max(limit,eps)))
  }
  function list(field,key) {
    if (rules[field] === undefined) return []
    if (Array.isArray(rules[field])) return rules[field]
    unknown(key,field)
    return []
  }
  const {width:w,height:h} = board
  const frame = positive(w) && positive(h) && board.outline == null
  if (!frame) unknown('placement','rectangular_outline')
  const parts = new Map()
  if (!Array.isArray(board.parts) || !board.parts.length) unknown('placement','parts')
  else for (const p of board.parts) {
    if (!rect(p) || !id(p.ref) || !(id(p.layer)||num(p.layer)) || parts.has(p.ref)) {
      unknown('placement','unique_body',p)
    } else parts.set(p.ref,box(p))
  }
  for (const ref of list('expectedRefs','placement')) {
    if (!parts.has(ref)) unknown('placement','expected_ref',{ref})
  }
  const incomplete = missing.has('placement')
  const bodies = [...parts.values()]
  const modules=new Map()
  for (const p of bodies) {
    if (!id(p.module) && !num(p.module)) {
      if (rules.maxModuleSpan!==undefined) unknown('placement','module',p)
      continue
    }
    if (!modules.has(p.module)) modules.set(p.module,[])
    modules.get(p.module).push(p)
  }
  if (rules.maxModuleSpan!==undefined && !valid(rules.maxModuleSpan)) unknown('placement','maxModuleSpan')
  for (const [module,group] of modules) {
    if (group.length<2) continue
    let span=-1, a, b
    for (let i=1;i<group.length;i++) for (let j=0;j<i;j++) {
      const d=distance(group[i],group[j])
      if (d>span) {span=d; a=group[j]; b=group[i]}
    }
    measurements.modules.push({module,count:group.length,a:a.ref,b:b.ref,span})
    if (valid(rules.maxModuleSpan)) check('placement','module_span',a,span,rules.maxModuleSpan,
      false,'模块内与 '+b.ref+' 相距过远','收紧同模块布局')
  }
  for (const field of ['minEdge','minClearance']) if (!valid(rules[field])) unknown('placement',field)
  const locked=new Set()
  for (const lock of list('locks','placement')) {
    locked.add(lock?.ref)
    const p = parts.get(lock?.ref)
    if (!p || !point(lock) || !num(lock.angle) || lock.layer == null) unknown('placement','lock',lock)
    else if (distance(p,lock)>eps || angleDiff(p.angle??0,lock.angle)>eps || p.layer!==lock.layer)
      issue('placement','lock','hard',p,[p.x,p.y,p.angle??0,p.layer],
        [lock.x,lock.y,lock.angle,lock.layer],'锁定姿态已改变','还原锁定位姿')
  }
  for (const z of list('keepouts','placement')) {
    if (!rect(z)) { unknown('placement','keepout',z); continue }
    const zone = box(z)
    for (const p of bodies) if (z.layer==null || sameFace(p,z)) {
      const d=gap(p,zone)
      check('placement','keepout',p,d,0,true,'占用禁放区','移出禁放区',true)
      if(d < -eps && !locked.has(p.ref)) issues.at(-1).separation=separation(zone,p,0)
    }
  }
  for (const p of bodies) if (frame) {
    const allowance=edgeOverhang(p,rules,board.pads,board)
    if (allowance) {
      const {[allowance.side]:offset,...others}=margins(p,board)
      const edge=Math.min(...Object.values(others))
      measurements.edges.push({ref:p.ref,edge,[allowance.side]:offset,allowance})
      check('placement','edge',p,offset,-allowance.maxMm,true,'外壳伸出超限','核对安装位置',true)
      check('placement','edge',p,edge,rules.minEdge??0,true,'板边净空不足','核对安装位置',true)
      continue
    }
    const edge = Math.min(p.left,w-p.right,p.top,h-p.bottom)
    measurements.edges.push({ref:p.ref,edge})
    check('placement','edge',p,edge,valid(rules.minEdge)?rules.minEdge:0,true,'板边净空不足','向板内移动',true)
  }
  const crowd = rules.maxNeighbors!==undefined || rules.congestionRadius!==undefined
  const local = crowd && positive(rules.congestionRadius) && Number.isInteger(rules.maxNeighbors) && valid(rules.maxNeighbors)
  if (crowd && !local) unknown('space','congestion')
  const counts = bodies.map(()=>0)
  for (let i=0;i<bodies.length;i++) for (let j=0;j<i;j++) {
    const a=bodies[i], b=bodies[j]
    if (!sameFace(a,b)) continue
    if (local && distance(a,b)<=rules.congestionRadius+eps) {counts[i]++;counts[j]++}
    const lower = Math.max(a.left-b.right,b.left-a.right,a.top-b.bottom,b.top-a.bottom)
    const limit = Math.max(valid(rules.minClearance)?rules.minClearance:0,
      valid(rules.minAssembly)?rules.minAssembly:0)
    if (lower>Math.max(limit,measurements.closest?.gap??Infinity)) continue
    const d=gap(a,b)
    if (!measurements.closest || d<measurements.closest.gap) measurements.closest={a:a.ref,b:b.ref,gap:d}
    check('placement','clearance',a,d,limit,true,'与 '+b.ref+' 本体间距不足','分离器件',true)
    if(limit-d>eps){
      const issue=issues.at(-1)
      if(!locked.has(a.ref)) issue.separation=separation(b,a,limit)
      else if(!locked.has(b.ref)) issue.separation=separation(a,b,limit)
      else issue.repair='两件均锁定，需复核约束'
    }
  }
  if (local) bodies.forEach((p,i)=>{
    measurements.crowding.push({ref:p.ref,neighbors:counts[i]})
    check('space','congestion',p,counts[i],rules.maxNeighbors,false,'局部器件过密','分散邻近器件')
  })
  if (frame) {
    for (const [field,v] of [['maxWidth',w],['maxHeight',h]]) if (rules[field]!==undefined) {
      if (!positive(rules[field])) unknown('space',field)
      else check('space',field,null,v,rules[field],false,'超出板框限制','调整板框',true)
    }
    const constrained=rules.maxDensity!==undefined
    if (constrained && (!positive(rules.maxDensity)||rules.maxDensity>1)) unknown('space','maxDensity')
    for (const layer of new Set(bodies.map(p=>p.layer))) {
      const face=bodies.filter(p=>sameFace(p,{layer}))
      const ratio=face.reduce((n,p)=>n+p.width*p.height,0)/(w*h)
      measurements.density.push({layer,ratio})
      const distribution=quadrants(face,w,h)
      measurements.whitespace.push({layer,...distribution})
      if (!constrained) metrics.space=Math.min(metrics.space??100,distribution.balance)
      else if (positive(rules.maxDensity)) check('space','density',{layer},ratio,rules.maxDensity,false,'本体面积占比过高','重新分区')
    }
    if (measurements.closest?.gap < -eps || measurements.edges.some(e=>e.edge < -eps)) metrics.space=0
  }
  for (const pair of list('criticalPairs','placement')) {
    function pad(t) {
      if (!parts.has(t?.ref) || t.pin==null || !Array.isArray(board.pads)) return
      const found=board.pads.filter(p=>p?.ref===t.ref && String(p.pin)===String(t.pin))
      if (found.length===1 && point(found[0])) return found[0]
    }
    const a=pad(pair?.a),b=pad(pair?.b)
    if (!a || !b || a===b || !valid(pair.maxDistance) ||
      (pair.net!=null && (a.net!==pair.net || b.net!==pair.net))) {
      unknown('placement','critical_pair',pair?.a); continue
    }
    const d=distance(a,b)
    measurements.critical.push({a:pair.a,b:pair.b,distance:d})
    check('placement','critical_distance',a,d,pair.maxDistance,false,
      '关键外围离 '+b.ref+'.'+b.pin+' 过远','靠近指定焊盘')
  }
  for (const pair of list('thermalPairs','thermal')) {
    const a=parts.get(pair?.a),b=parts.get(pair?.b)
    if (!a || !b || a===b || !positive(pair.minDistance)) {
      unknown('thermal','thermal_pair',a); continue
    }
    const d=Math.max(0,gap(a,b))
    measurements.thermal.push({a:a.ref,b:b.ref,gap:d})
    check('thermal','thermal_gap',a,d,pair.minDistance,true,'与 '+b.ref+' 热隔离距离不足','分离热源与敏感器件')
  }
  const viaRules=list('thermalVias','thermal')
  if (rules.thermalVias!==undefined && !viaRules.length) unknown('thermal','thermalVias')
  for (const r of viaRules) {
    const p=parts.get(r?.ref)
    if (!p || !id(r.net) || !positive(r.radius) || !Number.isInteger(r.minCount) || r.minCount<1) {
      unknown('thermal','thermal_via_rule',r); continue
    }
    if (!Array.isArray(board.vias)) { unknown('thermal','vias',p); continue }
    const sites=[]
    let ambiguous=false
    for (const v of board.vias) {
      if (!point(v)) { ambiguous=true; continue }
      if (distance(p,v)>r.radius+eps) continue
      if (!id(v.net)) { ambiguous=true; continue }
      const prior=sites.find(s=>distance(s,v)<=eps)
      if (prior && prior.net!==v.net) ambiguous=true
      if (!prior) sites.push(v)
    }
    if (ambiguous) { unknown('thermal','via_geometry_or_net',{...p,net:r.net}); continue }
    const centers=sites.filter(v=>v.net===r.net).map(v=>[v.x,v.y])
    measurements.thermalVias.push({ref:p.ref,net:r.net,radius:r.radius,count:centers.length,centers})
    check('thermal','thermal_via_count',{...p,net:r.net},centers.length,r.minCount,true,
      '热源附近指定网络过孔数量不足','复核散热焊盘和过孔布置')
  }
  if (rules.silkscreen!==undefined) {
    const s=rules.silkscreen
    const refs=s?.refs===undefined?[...parts.keys()]:s.refs
    if (!Array.isArray(s?.angles) || !s.angles.length || !s.angles.every(num) ||
      !valid(s.clearance) || !Array.isArray(refs) || !refs.length || new Set(refs).size!==refs.length) {
      unknown('visual','silkscreen_rule')
    } else if (!Array.isArray(board.silkscreen)) {
      unknown('visual','silkscreen')
    } else {
      const yards=[]
      for (const p of bodies) {
        const c=p.courtyard
        if (!positive(c?.width) || !positive(c.height) || c.width<p.width || c.height<p.height) {
          unknown('visual','courtyard',p); continue
        }
        yards.push(box({...p,width:c.width,height:c.height}))
      }
      const seen=new Set()
      for (const t of board.silkscreen) {
        const owner=parts.get(t?.ref)
        if (!owner || !rect(t) || !num(t.angle) || t.layer!==owner.layer || seen.has(t.ref)) {
          unknown('visual','silkscreen_label',t); continue
        }
        seen.add(t.ref)
        const label=box(t)
        const error=Math.min(...s.angles.map(a=>angleDiff(t.angle,a)))
        check('visual','silkscreen_angle',t,error,0,false,'丝印朝向不符合要求','旋转到允许的角度')
        const result={ref:t.ref,layer:t.layer,angle:t.angle,error,nearest:null,gap:null}
        measurements.silkscreen.push(result)
        if (frame) check('visual','silkscreen_edge',t,Math.min(label.left,w-label.right,label.top,h-label.bottom),
          0,true,'丝印超出板框','移回板内',true)
        for (const yard of yards) if (sameFace(t,yard)) {
          const d=gap(label,yard)
          if (result.gap===null || d<result.gap) { result.nearest=yard.ref; result.gap=d }
          check('visual','silkscreen_courtyard',t,d,s.clearance,true,
            '丝印侵入 '+yard.ref+' 庭院净空','移开丝印',true)
        }
      }
      for (const ref of refs) if (!seen.has(ref)) unknown('visual','required_label',{ref})
    }
  }
  for (const g of list('alignmentGroups','visual')) {
    const ps=Array.isArray(g?.refs)?g.refs.map(ref=>parts.get(ref)):[]
    if (ps.length<2 || new Set(ps).size!==ps.length || ps.some(p=>!p) ||
      !['x','y'].includes(g.axis) || !valid(g.tolerance) ||
      (g.pitch!==undefined && !positive(g.pitch)) || (g.angle!==undefined && !num(g.angle))) {
      unknown('visual','alignment_group'); continue
    }
    const span=k=>Math.max(...ps.map(p=>p[k]))-Math.min(...ps.map(p=>p[k]))
    const axis=g.autoAxis?(span('x')>=span('y')?'x':'y'):g.axis, cross=axis==='x'?'y':'x'
    ps.sort((a,b)=>a[axis]-b[axis])
    const base=Math.min(...ps.map(p=>p[cross]))
    for (const [i,p] of ps.entries()) {
      const offset=p[cross]-base
      const pitch=i?p[axis]-ps[i-1][axis]:null
      measurements.alignment.push({ref:p.ref,offset,pitch})
      if(g.adjacent && g.angle===undefined) check('visual','angle',p,angleDiff(p.angle??0,ps[0].angle??0),0,false,'组内方向不一致','电气允许时统一方向')
      if (p.layer!==ps[0].layer) issue('visual','group_layer','quality',p,p.layer,ps[0].layer,'组内跨面','统一安装面')
      check('visual','alignment',p,offset,g.tolerance,false,'器件未对齐','对齐行列')
      if (i && g.pitch!==undefined) check('visual','pitch',p,Math.abs(pitch-g.pitch),g.tolerance,false,'间距偏离','按指定节距排列')
      if (g.angle!==undefined) check('visual','angle',p,angleDiff(p.angle??0,g.angle),0,false,'朝向不一致','统一朝向')
    }
  }
  for (const r of list('access','maintenance')) {
    const p=parts.get(r?.ref)
    if (!frame || !p || !['left','right','top','bottom'].includes(r.side) ||
      !num(r.angle) || !positive(r.width) || !valid(r.depth)) {
      unknown('maintenance','access',r); continue
    }
    const dx=['left','right'].includes(r.side)
    const outward=['right','bottom'].includes(r.side)
    const depth=outward?(dx?w:h)-p[r.side]:p[r.side]
    const mid=p[r.side]+(outward?1:-1)*depth/2
    const blockers=[]
    measurements.access.push({ref:p.ref,depth,blockers})
    check('maintenance','orientation',p,angleDiff(p.angle??0,r.angle),0,false,'接口朝向错误','旋转接口',true)
    check('maintenance','setback',p,depth,r.depth,false,'接口内缩过深','靠近指定板边',true)
    if (depth<=eps) continue
    const zone=box(dx?{x:mid,y:p.y,width:depth,height:r.width}:{x:p.x,y:mid,width:r.width,height:depth})
    for (const q of bodies) if (q!==p && sameFace(p,q) && gap(q,zone)<-eps) {
      blockers.push(q.ref)
      issue('maintenance','blocked_access','hard',p,q.ref,'clear','插拔通道被占用','移开 '+q.ref)
    }
  }
  for (const key of Object.keys(metrics)) if (incomplete || missing.has(key)) metrics[key]=null
  return {metrics,issues,measurements}
}

