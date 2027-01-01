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
