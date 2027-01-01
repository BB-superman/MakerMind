import {refineSignal} from './refine-signal.mjs'
import {routingAudit} from './routing-priority.mjs'

function audit(board, groups, holes) {
  const Pad=board.pads.map(p=>{
    const [l,b,r,t]=p.box
    return {...p,pad:[p.oval?'OVAL':'RECT',r-l,t-b],rotation:0}
  })
  const Line=board.lines.map(({net,layer,a,b,width})=>({
    net,layer,startX:a[0],startY:a[1],endX:b[0],endY:b[1],lineWidth:width
  }))
  const Via=board.vias.map(v=>({net:v.net,x:v.a[0],y:v.a[1],diameter:v.width}))
  return routingAudit({Pad,Line,Via},groups,holes)
}

const same=(a,b)=>a[0]===b[0] && a[1]===b[1]
const turns=report=>report.review.findings.filter(f=>['shortZigzag','shortTurn'].includes(f.type))

function span(lines,tip) {
  const side=lines.filter(t=>t.layer===tip.layer && t.net===tip.net)
  const middle=side.find(t=>same(t.a,tip.atMil) && same(t.b,tip.endMil))
  if(!middle)return
  const selected=side.filter(t=>[t.a,t.b].some(p=>same(p,middle.a)||same(p,middle.b)))
  if(selected.length===3 && selected.every(t=>!t.locked && t.width===middle.width))return selected
}

// Reject new right angles and acute joins at either end of the replacement.
function badJoin({added,board}){
  for(const line of added){
    for(const [p,q] of [[line.a,line.b],[line.b,line.a]]){
      for(const other of board.lines){
        if(other===line || line.net!==other.net || line.layer!==other.layer)continue
        const end=same(other.a,p)?other.b:same(other.b,p)?other.a:null
        if(end && (end[0]-p[0])*(q[0]-p[0])+(end[1]-p[1])*(q[1]-p[1])>=0)return true
      }
    }
  }
  return false
}

function metrics(report){
  const {lengthMm,viaCounts,segments,findings}=report.review
  return {lengthMm,viaCounts,segments,turns:turns(report).length,
    detours:findings.filter(f=>f.type==='detour').length,crossings:report.crossings.length,
    mechanical:report.violations.length}
}

// Operate only on a routed copy, in mil. Preserve fixed vias and every external contact.
export function optimizeRoutes(input,{groups,holes,window,min,keepouts,protectedNets=[],editableNets}){
  if(!Array.isArray(keepouts)||!Array.isArray(holes)||!(min>0)||window?.length!==4||
    !window.every(Number.isFinite)||window[0]>=window[2]||window[1]>=window[3])throw Error('请提供板内窗口、净距、禁布区和机械孔')
  if(input.lines.some(t=>![1,2].includes(t.layer)))throw Error('含内层走线，需先核对层叠规则')
  const locked=[...new Set([...groups.critical,...groups.ground,...protectedNets])]
  let board=input
  let report=audit(board,groups,holes)
  const before=metrics(report)
  const changes=[]
  let attempts=0
  for(;;){
    let improved=false
    for(const tip of turns(report)){
      if(locked.includes(tip.net)||(editableNets&&!editableNets.has(tip.net)))continue
      const selected=span(board.lines,tip)
      if(!selected)continue
      attempts++
      const result=refineSignal(board,{net:tip.net,select:t=>selected.includes(t),window,min,
        holes,keepouts,protectedNets:locked})
      if(!result.changed || badJoin(result))continue
      const next=audit(result.board,groups,holes)
      const old=metrics(report),candidate=metrics(next)
      if(candidate.turns>=old.turns || candidate.detours>old.detours ||
        candidate.crossings>old.crossings || candidate.mechanical>old.mechanical ||
        candidate.lengthMm>old.lengthMm)continue
      changes.push({net:tip.net,old:result.old,added:result.added,savedMm:result.savedMm})
      board=result.board
      report=next
      improved=true
      break // Rebuild spans from the accepted geometry before the next pass.
    }
    if(!improved)break
  }
  return {board,before,after:metrics(report),attempts,changes,remaining:turns(report),productionEligible:false}
}


// Minimize long diagonals on ordinary nets, retaining the original connection guards.
export function straightenRoutes(input,rules){
  const {corner=40,threshold=130,maxRatio=1.35,editableNets,protectedNets=[],groups}=rules
  if(!(corner>0 && threshold>corner && maxRatio>=1) || input.lines.some(t=>![1,2].includes(t.layer)))
    throw Error('请核对切角、长度预算和布线层')
  const protectedSet=new Set([...protectedNets,...groups.critical,...groups.ground])
  const diagonal=t=>Math.min(Math.abs(t.a[0]-t.b[0]),Math.abs(t.a[1]-t.b[1]))
  const long=t=>diagonal(t)>threshold
  let board=input
  const changes=[]
  for(const line of input.lines.filter(long).sort((a,b)=>diagonal(b)-diagonal(a))){
    const {net,layer,width}=line
    if(!board.lines.includes(line)||line.locked||protectedSet.has(net)||!editableNets.includes(net))continue
    function neighbor(p){
      const matches=board.lines.filter(t=>t!==line&&t.net===net&&t.layer===layer&&(same(t.a,p)||same(t.b,p)))
      if(matches.length===1&&!matches[0].locked&&matches[0].width===width)return matches[0]
    }
    const left=neighbor(line.a),right=neighbor(line.b)
    let best
    for(const selected of [[line],[left,line],[line,right],[left,line,right]]){
      if(selected.includes(undefined)||new Set(selected).size!==selected.length)continue
      const ends=selected.flatMap(t=>[t.a,t.b])
      if(ends.filter(p=>ends.filter(q=>same(p,q)).length===1).length!==2)continue
      const axisStyle={corner,maxRatio,accept(added,fixed){
        return !added.some(long)&&!badJoin({added,board:{lines:fixed.lines.concat(added)}})
      }}
      const result=refineSignal(board,{...rules,net,select:t=>selected.includes(t),axisStyle})
      if(result.changed&&(!best||result.savedMm>best.savedMm))best=result
    }
    if(best){
      board=best.board
      changes.push({net,layer,savedMm:best.savedMm,old:best.old,added:best.added})
    }
  }
  return {board,changes,remaining:board.lines.filter(long)}
}

// Compare connected runs after axis routing. Never cross a branch or locked segment.
export function simplifyRuns(input,rules){
  const {groups,editableNets,protectedNets=[],threshold=130,corner=40}=rules
  const excluded=new Set([...groups.critical,...groups.ground,...protectedNets])
  const diagonal=t=>Math.min(Math.abs(t.a[0]-t.b[0]),Math.abs(t.a[1]-t.b[1]))
  const changes=[]
  let board=input
  const key=(t,p)=>JSON.stringify([t.net,t.layer,...p])
  for(let pass=0;pass<3;pass++){
    const initialCount=board.lines.length
    const joints=new Map()
    for(const t of board.lines){
      for(const p of [t.a,t.b]){
        const k=key(t,p)
        if(!joints.has(k))joints.set(k,[])
        joints.get(k).push(t)
      }
    }
    const used=new Set()
    for(const first of board.lines){
      const {net,layer,width}=first
      if(used.has(first)||first.locked||![1,2].includes(layer)||excluded.has(net)||!editableNets.includes(net))continue
      const run=[first]
      used.add(first)
      for(const start of [first.a,first.b]){
        let p=start
        while(true){
          const joint=joints.get(key(first,p))
          if(joint.length!==2)break
          const next=joint.find(t=>!used.has(t))
          if(!next||next.locked||next.width!==width)break
          if(start===first.a)run.unshift(next)
          else run.push(next)
          used.add(next)
          p=same(next.a,p)?next.b:next.a
        }
      }
      for(let size=Math.min(run.length,9);size>=2;size--){
        for(let i=0;i+size<=run.length;i++){
          const selected=run.slice(i,i+size)
          if(!selected.every(t=>board.lines.includes(t)))continue
          const ends=selected.flatMap(t=>[t.a,t.b])
          if(ends.filter(p=>ends.filter(q=>same(p,q)).length===1).length!==2)continue
          const axisStyle={corner,maxRatio:1,simplify:true,accept(added,fixed){
            if(added.length>=size)return false
            // The editor merges adjoining collinear tracks when writing the board.
            for(const t of added){
              let span=diagonal(t)
              if(!span)continue
              for(const [p,q] of [[t.a,t.b],[t.b,t.a]]){
                const dx=Math.sign(p[0]-q[0]),dy=Math.sign(p[1]-q[1])
                let tip=p
                while(true){
                  const next=fixed.lines.find(l=>l.net===net && l.layer===layer && l.width===width &&
                    [l.a,l.b].some(point=>same(point,tip)) && diagonal(l)>0 &&
                    [l.a,l.b].some(point=>point[0]-tip[0]===dx*diagonal(l)&&point[1]-tip[1]===dy*diagonal(l)))
                  if(!next)break
                  span+=diagonal(next)
                  tip=same(next.a,tip)?next.b:next.a
                }
              }
              if(span>threshold)return false
            }
            if(added.some(t=>Math.hypot(t.a[0]-t.b[0],t.a[1]-t.b[1])<width*1.5))return false
            return !badJoin({added,board:{lines:fixed.lines.concat(added)}})
          }}
          const result=refineSignal(board,{...rules,net,select:t=>selected.includes(t),axisStyle})
          if(!result.changed)continue
          board=result.board
          changes.push({net,layer,savedMm:result.savedMm,old:selected,added:result.added})
        }
      }
    }
    if(board.lines.length===initialCount)break
  }
  return {board,changes}
}

// Inspect pad escapes before excluding ground or protected nets from editing.
// The returned candidates require clearance and connectivity checks before use.
export function reviewPadEscapes(board,{min=6,viaDiameter=24}={}){
  const findings=[]
  for(const pad of board.pads){
    const [left,bottom,right,top]=pad.box
    const w=right-left,h=top-bottom
    if(!pad.net||!pad.ref||![1,2].includes(pad.layer)||Math.max(w,h)<2*Math.min(w,h))continue
    const vertical=h>w
    const center=[pad.x,pad.y]
    const axis=vertical?1:0
    const transverse=1-axis
    const inside=p=>p[0]>=left&&p[0]<=right&&p[1]>=bottom&&p[1]<=top
    for(const line of board.lines){
      if(line.net!==pad.net||line.layer!==pad.layer||inside(line.a)===inside(line.b))continue
      const [start,end]=inside(line.a)?[line.a,line.b]:[line.b,line.a]
      // Allow a straight bus between adjacent pads of the same net.
      if(start[axis]===end[axis]&&board.pads.some(q=>q!==pad&&q.net===pad.net&&q.layer===pad.layer&&
        Math.hypot(q.x-end[0],q.y-end[1])<1))continue
      if(Math.abs(start[transverse]-center[transverse])<=1&&start[transverse]===end[transverse])continue
      const offset=Math.ceil(Math.max(w,h)/2+min+viaDiameter/2)
      const candidates=[-1,1].map(sign=>{
        const point=[...center]
        point[axis]+=sign*offset
        return point
      })
      findings.push({ref:pad.ref,pin:pad.num,net:pad.net,start,end,candidates})
    }
  }
  return findings
}
