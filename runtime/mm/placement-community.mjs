// MIT adaptations of nengjiazhi-stack plan.py and check.py.
// See placement-NOTICES.md for version, copyright and license.
import {placementBounds} from './placement-transform.mjs'

// Descending-height shelf pack. Never round an actual component inward.
// Skip reserved zones rather than count them again as components.
export function shelfPack(group,width,gap,zones=[]){
  let x=0,y=0,row=0
  const sites=new Map()
  for(const p of [...group].sort((a,b)=>b.h-a.h||b.w-a.w||a.ref.localeCompare(b.ref,'en'))){
    if(p.w>width+1e-8)return null
    for(;;){
      if(x+p.w>width+1e-8){
        y+=row+gap
        x=0;row=0
      }
      const obstacles=zones.filter(z=>x<z.right&&x+p.w>z.left&&y<z.bottom&&y+p.h>z.top)
      if(!obstacles.length)break
      const right=Math.max(...obstacles.map(z=>z.right))
      if(right+p.w<=width+1e-8)x=right
      else{
        y=Math.max(y+row+gap,Math.min(...obstacles.map(z=>z.bottom)))
        x=0;row=0
      }
    }
    sites.set(p.ref,{x:x+p.w/2,y:y+p.h/2})
    row=Math.max(row,p.h)
    x+=p.w+gap
  }
  return {sites,height:y+row}
}

// Independent weighted propagation. Existing explicit modules, service
// owners and direct host decisions are immutable. Resolve in synchronous
// waves to avoid changing votes with netlist iteration order.
export function propagateModules(assigned,edges){
  const adjacent=new Map()
  for(const {a,b,weight} of edges){
    for(const [ref,other] of [[a,b],[b,a]]){
      if(!adjacent.has(ref))adjacent.set(ref,[])
      adjacent.get(ref).push({other,weight})
    }
  }
  let wave=[...assigned.keys()]
  while(wave.length){
    const frontier=new Set()
    for(const source of wave)for(const {other} of adjacent.get(source)??[])
      if(!assigned.has(other))frontier.add(other)
    const decisions=[]
    for(const ref of frontier){
      const votes=new Map()
      for(const {other,weight} of adjacent.get(ref)){
        const m=assigned.get(other)
        if(m!=null)votes.set(m,(votes.get(m)??0)+weight)
      }
      const ranked=[...votes].sort((a,b)=>b[1]-a[1])
      if(ranked.length&&ranked[0][1]>(ranked[1]?.[1]??0)+1e-8)decisions.push([ref,ranked[0][0]])
    }
    for(const [ref,m] of decisions)assigned.set(ref,m)
    wave=decisions.map(([ref])=>ref)
  }
}

const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)]

// A wide, evenly spaced bank has zero CV. Score excess clearance separately.
// Deliberate pitch wins. Electrically sensitive passives aren't visual targets.
export function arrayReview(board,rules){
  const byRef=new Map(board.parts.map(p=>[p.ref,p]))
  const exempt=new Set((rules.criticalPairs??[]).filter(p=>p.kind==='filter').map(p=>p.a.ref))
  const rows=[],issues=[]
  let cost=0
  for(const group of rules.alignmentGroups??[]){
    const members=group.refs.filter(r=>!exempt.has(r)).map(r=>byRef.get(r)).filter(Boolean)
    if(members.length<2)continue
    const range=k=>Math.max(...members.map(p=>p[k]))-Math.min(...members.map(p=>p[k]))
    const axis=group.autoAxis?(range('x')>=range('y')?'x':'y'):group.axis
    const cross=axis==='x'?'y':'x'
    const tolerance=group.tolerance??.1
    const size=p=>{
      const box=placementBounds(p)
      return axis==='x'?box.right-box.left:box.bottom-box.top
    }
    const groups=[]
    for(const p of members.sort((a,b)=>a[cross]-b[cross])){
      const last=groups.at(-1)
      if(!last||p[cross]-last[0][cross]>Math.max(tolerance,1.524))groups.push([p])
      else last.push(p)
    }
    for(const line of groups){
      if(line.length<2)continue
      line.sort((a,b)=>a[axis]-b[axis])
      const center=median(line.map(p=>p[cross]))
      const aligned=line.filter(p=>Math.abs(p[cross]-center)<=tolerance)
      const gaps=line.slice(1).map((p,i)=>p[axis]-line[i][axis])
      const pitch=mean(gaps)
      const cv=pitch?Math.sqrt(mean(gaps.map(d=>(d-pitch)**2)))/pitch:0
      const refs=line.map(p=>p.ref)
      const report=(code,p,actual,limit)=>{
        cost+=actual-limit
        issues.push({code,refs,ref:p.ref,at:[p.x,p.y],actual,limit})
      }
      if(aligned.length>=.6*line.length)for(const p of line){
        const d=Math.abs(p[cross]-center)
        if(d>tolerance)report('rowOffset',p,d,tolerance)
      }
      if(line.length>=4&&cv>.25)report('pitchVariation',line[0],cv,.25)
      if(!group.pitch)for(const [i,d] of gaps.entries()){
        const span=(size(line[i])+size(line[i+1]))/2
        const target=span+Math.max(rules.minClearance??0,rules.minAssembly??0)
        if(d>target+1e-7)report('excessPitch',line[i+1],d,target)
      }
      const mid=(line[0][axis]+line.at(-1)[axis])/2
      const asymmetry=mean(line.map((p,i)=>Math.abs(p[axis]+line.at(-1-i)[axis]-2*mid)))
      if(asymmetry>tolerance)report('rowAsymmetry',line[0],asymmetry,tolerance)
      rows.push({axis,refs,center,pitch,cv,asymmetry})
    }
  }
  return {rows,issues,cost}
}
