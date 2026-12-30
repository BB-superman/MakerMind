import {evaluateBoard} from './board-evaluation.mjs'
import {comparePcb} from './pcb-loop.mjs'
import {issueDelta} from './pcb-repair.mjs'

// Input is either a V4 mil snapshot or an H4 envelope in hardwarePcb.
// Never infer filled shapes or clearances from the net-name list.
function observation(doc) {
  const components=doc.components??[]
  const refs=new Set(), terminals=[], issues=[]
  for(const c of components) {
    if(refs.has(c.ref))issues.push({code:'duplicateRef',ref:c.ref,severity:'hard'})
    refs.add(c.ref)
    const pins=c.pins??(c.pads??[]).map(p=>[p.number,p.net])
    for(const [pin,net] of pins)terminals.push([c.ref,String(pin),String(net??'')])
  }
  const b=doc.bounds
  const outlineMm=b&&[b.minX,b.maxX,b.minY,b.maxY].every(Number.isFinite)?
    {width:(b.maxX-b.minX)*.0254,height:(b.maxY-b.minY)*.0254}:null
  return {refs:refs.size,terminals:terminals.sort(),outlineMm,issues}
}

export function reviewPcb(doc){
  const id=doc.pcbId??doc.uuid
  const {terminals,issues,...observed}=observation(doc)
  const base={id,observed:{...observed,terminalCount:terminals.length},productionEligible:false}
  const unknown=reason=>({...base,status:'unknown',score:null,
    issues:[...issues,{code:'pcbEvidence',reason,severity:'unknown'}]})
  const {board,reference,stage,evidence,units}=doc.hardwarePcb??{}
  if(units!=='mm'||!reference?.fingerprint||!board?.revision||!stage||
     !['parts','pads','tracks','vias','pours'].every(k=>Array.isArray(board[k]))||
     !board.parts.length||!board.pads.length)
    return unknown('缺少同版毫米几何、固定工艺或铜形证据，仅记录可见对象')
  if(doc.error)return unknown(doc.error)
  if(terminals.length){
    const pads=board.pads.map(p=>[p.ref,String(p.pin),String(p.net??'')]).sort()
    if(JSON.stringify(terminals)!==JSON.stringify(pads))return unknown('回读端点与毫米几何不一致')
  }
  try{
    const {measurements,...rating}=evaluateBoard({id,board,reference,stage,evidence})
    const status=rating.issues.some(i=>i.severity==='hard')?'failed':
      !rating.passed||rating.missing.length?'unknown':'passed'
    return {...base,status,rating,score:rating.score,issues:rating.issues}
  }catch(error){return unknown(error.message)}
}

function changes(a,b){
  const right=new Map()
  for(const item of b)right.set(item,(right.get(item)??0)+1)
  return a.filter(item=>{
    if(!right.get(item))return true
    right.set(item,right.get(item)-1)
    return false
  })
}

// Evaluate the two independently observed boards. A supplied score, cached
// winner or different ruleset cannot authorize a new candidate.
export function compareSnapshots(before,after){
  const left=new Map(before.pcbs.map(p=>[p.uuid,p]))
  const right=new Map(after.pcbs.map(p=>[p.uuid,p]))
  return [...new Set([...left.keys(),...right.keys()])].map(id=>{
    const a=left.get(id),b=right.get(id)
    const report={id,status:'unknown',preferred:null,productionEligible:false}
    if(!a||!b)return {...report,reason:'候选和基线缺少同一 PCB 文档'}
    const x=reviewPcb(a),y=reviewPcb(b)
    const old=observation(a).terminals.map(t=>JSON.stringify(t))
    const next=observation(b).terminals.map(t=>JSON.stringify(t))
    const added=changes(next,old).map(t=>JSON.parse(t))
    const removed=changes(old,next).map(t=>JSON.parse(t))
    const delta=issueDelta(x.issues,y.issues)
    Object.assign(report,{delta,terminals:{added,removed},before:x.status,after:y.status})
    if(added.length||removed.length)return {...report,status:'changed',reason:'引脚网络清单有变化'}
    if(!x.rating||!y.rating)return {...report,reason:'缺少同版独立评价依据'}
    const candidate=(doc,r)=>({board:doc.hardwarePcb.board,rating:r.rating,issues:r.issues,expanded:0})
    try{
      const order=comparePcb(candidate(a,x),candidate(b,y))
      const veto=delta.added.some(i=>i.severity==='hard'||i.severity==='unknown')
      const preferred=!veto&&y.status==='passed'&&order>0?'candidate':
        x.status==='passed'&&(order<0||veto)?'baseline':null
      return {...report,status:'compared',preferred,baselineScore:x.score,candidateScore:y.score}
    }catch(error){return {...report,reason:error.message}}
  })
}
