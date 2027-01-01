import { packages } from './skill-catalog.mjs'
import {shelfPack} from './placement-community.mjs'
import {skillsDirectory} from './skills.mjs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
const {measurePlacement,edgeOverhang}=await import(pathToFileURL(join(skillsDirectory(),packages.geometry, 'scripts/measure-placement.mjs')))

const eps=1e-8
const positive=v=>Number.isFinite(v) && v>0
const valid=v=>Number.isFinite(v) && v>=0
const point=p=>Number.isFinite(p.x) && Number.isFinite(p.y)
const sized=p=>positive(p?.width) && positive(p?.height)
const area=p=>p.width*p.height

function bounds(p) {
  const a=(p.angle??0)*Math.PI/180
  const c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a))
  const w=p.width*c+p.height*s,h=p.height*c+p.width*s
  return {w,h,left:p.x-w/2,right:p.x+w/2,top:p.y-h/2,bottom:p.y+h/2}
}

// Sweep the keepout union inside the usable rectangle. Do not double count
// overlapping zones. A rotated zone reserves its enclosing box for sizing.
function reserved(zones,width,height,edge) {
  const clipped=zones.map(z=>({
    left:Math.max(edge,z.left),right:Math.min(width-edge,z.right),
    top:Math.max(edge,z.top),bottom:Math.min(height-edge,z.bottom)
  })).filter(z=>z.left<z.right && z.top<z.bottom).sort((a,b)=>a.top-b.top)
  const cuts=[...new Set(clipped.flatMap(z=>[z.left,z.right]))].sort((a,b)=>a-b)
  let sum=0
  for (let i=1;i<cuts.length;i++) {
    let end=edge
    for (const z of clipped) if (z.left<cuts[i] && z.right>cuts[i-1]) {
      sum+=Math.max(0,z.bottom-Math.max(z.top,end))*(cuts[i]-cuts[i-1])
      end=Math.max(end,z.bottom)
    }
  }
  return sum
}

// A free rectangular envelope can slide left until the edge of a zone or
// the board, then up to a zone or the board. Scan only those X coordinates.
function fits(body,zones,width,height,edge) {
  const last=width-edge-body.w
  for (const x of [edge,...zones.map(z=>z.right)]) {
    if (x<edge || x>last+eps) continue
    let y=edge
    for (const z of zones) {
      if (z.left>=x+body.w-eps || z.right<=x+eps || z.bottom<=y+eps) continue
      if (z.top>=y+body.h-eps) break
      y=z.bottom
    }
    if (y+body.h<=height-edge+eps) return true
  }
  return false
}

// H4 dimensions in mm. The original board and explicit maxima are simultaneous
// caps, never suggestions to enlarge an existing board. Positions only bind
// through rules.locks. Unlocked sizes use access angle or the input orientation.
// Frames are search seeds, not a packing proof or a replacement for H4 checks.
export function placementFrames(board={},rules={}) {
  const {parts}=board
  const {locks=[],access=[],keepouts=[],fixedSize,minEdge:edge=0,maxDensity=1}=rules
  const gap=Math.max(rules.minAssembly??0,rules.minClearance??0)
  if (!Array.isArray(parts) || !parts.length || board.outline!=null ||
    ![locks,access,keepouts].every(Array.isArray) || !valid(edge) || !valid(gap) ||
    !positive(maxDensity) || maxDensity>1 || (fixedSize!==undefined && !sized(fixedSize))) return []
  let maxW=Math.min(board.width??Infinity,rules.maxWidth??Infinity)
  let maxH=Math.min(board.height??Infinity,rules.maxHeight??Infinity)
  let minW=0,minH=0
  const byRef=new Map(parts.map(p=>[p?.ref,p]))
  const locked=new Map(locks.map(p=>[p?.ref,p]))
  if (byRef.size!==parts.length || locked.size!==locks.length ||
      locks.some(l=>!l || !byRef.has(l.ref) || !point(l))) return []
  const ports=new Map()
  for (const r of access) {
    if (!r || !byRef.has(r.ref) || !['left','top','right','bottom'].includes(r.side) ||
      !positive(r.width) || !valid(r.depth) || !Number.isFinite(r.angle)) return []
    if (!ports.has(r.ref)) ports.set(r.ref,[])
    ports.get(r.ref).push(r)
  }
  const zones=[]
  for (const z of keepouts) {
    if (!sized(z) || !point(z) || !Number.isFinite(z.angle??0)) return []
    const box=bounds(z)
    minW=Math.max(minW,box.right)
    minH=Math.max(minH,box.bottom)
    zones.push({...box,layer:z.layer})
  }

  const anchors=[],bodies=[]
  for (const p of parts) {
    if (!sized(p) || !p.ref) return []
    const lock=locked.get(p.ref),connectors=ports.get(p.ref)??[]
    const angle=lock?.angle??connectors[0]?.angle??p.angle??0
    if (!Number.isFinite(angle) || connectors.some(r=>Math.abs((r.angle-angle)%360)>eps)) return []
    const body={...p,x:lock?.x??p.x,y:lock?.y??p.y,angle,layer:lock?.layer??p.layer??1}
    const box=bounds(body)
    // Copper coordinates belong to the supplied pose. Never borrow them
    // to validate a different layer, angle or position imposed by a lock.
    const allowed=lock&&edgeOverhang(p,rules,board.pads,{
      width:Math.min(Number.MAX_VALUE,maxW),height:Math.min(Number.MAX_VALUE,maxH)})
    const margin=side=>allowed?.side===side?-allowed.maxMm:edge
    minW=Math.max(minW,box.w+margin('left')+margin('right'))
    minH=Math.max(minH,box.h+margin('top')+margin('bottom'))
    if (lock) {
      if (box.left<margin('left')-eps || box.top<margin('top')-eps) return []
      minW=Math.max(minW,box.right+margin('right'))
      minH=Math.max(minH,box.bottom+margin('bottom'))
      if(allowed)for(const pad of board.pads.filter(q=>q.ref===p.ref)){
        const copper=bounds(pad.shape==='circle'?{...pad,angle:0}:pad)
        minW=Math.max(minW,copper.right+Math.max(edge,allowed.side==='right'?allowed.minPadEdgeMm:0))
        minH=Math.max(minH,copper.bottom+Math.max(edge,allowed.side==='bottom'?allowed.minPadEdgeMm:0))
      }
      anchors.push(body)
    }
    for (const r of connectors) {
      if(r.depth+eps<margin(r.side))return []
      const horizontal=['left','right'].includes(r.side)
      if (horizontal) minH=Math.max(minH,r.width)
      else minW=Math.max(minW,r.width)
      if (!lock) continue
      const center=horizontal?body.y:body.x
      if (center<r.width/2-eps) return []
      if (horizontal) minH=Math.max(minH,center+r.width/2)
      else minW=Math.max(minW,center+r.width/2)
      if (r.side==='right') maxW=Math.min(maxW,box.right+r.depth)
      else if (r.side==='bottom') maxH=Math.min(maxH,box.bottom+r.depth)
      else if (box[r.side]>r.depth+eps) return []
    }
    bodies.push({...body,...box,overhang:!!allowed})
  }
  if (minW>maxW+eps || minH>maxH+eps) return []
  const faces=[...new Set(bodies.map(b=>b.layer))].map(layer=>{
    const group=bodies.filter(b=>b.layer===layer || b.throughHole)
    const excluded=zones.filter(z=>z.layer==null || z.layer===layer).sort((a,b)=>a.top-b.top)
    // Only the two tallest axis-aligned bodies at each width matter for pair tests.
    const byWidth=new Map()
    for (const b of group) if (b.angle%90===0&&!b.overhang) {
      const tallest=byWidth.get(b.w)??[]
      tallest.push(b)
      tallest.sort((a,b)=>b.h-a.h)
      byWidth.set(b.w,tallest.slice(0,2))
    }
    const pairs=[...byWidth.values()].flat()
    return {group,pairs,excluded,occupied:group.reduce((s,b)=>s+(b.overhang?0:area(b)),0),
      exceptions:group.filter(b=>b.overhang),
      padded:group.reduce((s,b)=>s+(b.w+gap)*(b.h+gap),0)}
  })
  const fixedRules={locks,bodyOverhangs:rules.bodyOverhangs,minEdge:edge,minClearance:gap,keepouts,access:access.filter(r=>locked.has(r.ref))}
  const frames=new Map()
  function add(width,height) {
    if (!positive(width) || !positive(height) || width>maxW || height>maxH ||
      width<minW-eps || height<minH-eps) return
    const key=width+'x'+height
    if (frames.has(key)) return
    const w=width-2*edge,h=height-2*edge
    for (const f of faces) {
      const clipped=margin=>f.exceptions.reduce((sum,b)=>sum+
        Math.max(0,Math.min(width-margin,b.right)-Math.max(margin,b.left))*
        Math.max(0,Math.min(height-margin,b.bottom)-Math.max(margin,b.top)),0)
      if (f.occupied+clipped(0)>width*height*maxDensity+eps ||
        f.occupied+clipped(edge)>w*h-reserved(f.excluded,width,height,edge)+eps) return
      if (f.excluded.length && f.group.some(b=>!locked.has(b.ref) && !fits(b,f.excluded,width,height,edge))) return
      // Two rectangular envelopes must be separable along at least one axis.
      for (let i=1;i<f.pairs.length;i++) {
        const a=f.pairs[i]
        for (let j=0;j<i;j++) {
          const b=f.pairs[j]
          if (a.w+b.w+gap>w+eps && a.h+b.h+gap>h+eps) return
        }
      }
    }
    if (anchors.length && measurePlacement({width,height,pads:board.pads,parts:anchors},fixedRules)
      .issues.some(i=>i.severity==='hard')) return
    frames.set(key,{width,height})
  }
  if (fixedSize) add(fixedSize.width,fixedSize.height)
  else {
    const target=Math.max(...faces.map(f=>Math.max(f.occupied/maxDensity,
      f.padded+reserved(f.excluded,minW,minH,0))),minW*minH)
    const ceil=v=>Math.ceil((v-eps)*100)/100
    const seed=(w,h)=>add(Math.min(maxW,ceil(Math.max(minW,w))),Math.min(maxH,ceil(Math.max(minH,h))))
    seed(minW,minH)
    for(const g of rules.alignmentGroups??[]){
      if(!positive(g.pitch)||!g.refs?.length)continue
      const row=g.refs.map(ref=>byRef.get(ref))
      if(row.some(p=>!p))continue
      const boxes=row.map(p=>bounds({...p,angle:g.angle??p.angle??0}))
      const span=(row.length-1)*g.pitch
      seed(Math.max(...boxes.map(b=>b.w))+2*edge+(g.axis==='x'?span:0),
        Math.max(...boxes.map(b=>b.h))+2*edge+(g.axis==='y'?span:0))
    }
    for (const factor of [1,1.45,2.2]) {
      for (const ratio of new Set([0.5,0.75,1,4/3,2,minW/minH])) {
        const size=target*factor
        const w=Math.min(maxW,Math.max(minW,Math.sqrt(size*ratio)+2*edge))
        if(factor===1){
          const shelves=faces.map(f=>{
            const obstacles=[...f.excluded,...f.group.filter(b=>locked.has(b.ref)).map(b=>({
              left:b.left-gap,right:b.right+gap,top:b.top-gap,bottom:b.bottom+gap
            }))].map(z=>({left:z.left-edge,right:z.right-edge,top:z.top-edge,bottom:z.bottom-edge}))
            return shelfPack(f.group.filter(b=>!locked.has(b.ref)),w-2*edge,gap,obstacles)
          })
          if(shelves.every(Boolean))seed(w,Math.max(...shelves.map(s=>s.height))+2*edge)
        }
        const h=Math.min(maxH,Math.max(minH,size/(w-2*edge)+2*edge))
        seed(Math.max(w,size/(h-2*edge)+2*edge),h)
      }
    }
    add(maxW,maxH)
  }
  return [...frames.values()].sort((a,b)=>area(a)-area(b) || a.width-b.width)
}

