import {clearance,conflict} from './trial-placement.mjs'
import {edgeGap} from './copper-review.mjs'
import {mechanicalObstacles} from './routing-priority.mjs'

const inside=(p,box)=>p[0]>=box[0]&&p[1]>=box[1]&&p[0]<=box[2]&&p[1]<=box[3]
const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])

// Select only local plane stubs. A bus between pads stays on the board.
function collect(board,row,limit){
  const {layer,net}=row[0]
  const lines=board.lines.filter(t=>t.layer===layer&&t.net===net)
  const bus=t=>row.some(p=>inside(t.a,p.box))&&row.some(p=>inside(t.b,p.box))
  const local=lines.filter(t=>!bus(t))
  const pads=row.filter(p=>local.some(t=>inside(t.a,p.box)||inside(t.b,p.box)))
  if(pads.length<2)return
  const selected=new Set(local.filter(t=>pads.some(p=>inside(t.a,p.box)||inside(t.b,p.box))))
  for(const line of selected){
    if(line.locked)return
    for(const end of [line.a,line.b]){
      if(!pads.some(p=>distance(end,[p.x,p.y])<=limit))return
      for(const t of local){
        if(distance(t.a,end)<0.01||distance(t.b,end)<0.01)selected.add(t)
      }
    }
  }
  const old=[...selected]
  const vias=board.vias.filter(v=>v.net===net&&old.some(t=>edgeGap(t,v)<=0))
  if(pads.some(p=>p.locked)||vias.length!==pads.length||vias.some(v=>v.locked||v.width!==vias[0].width))return
  const fixed={...board,lines:board.lines.filter(t=>!selected.has(t)),vias:board.vias.filter(v=>!vias.includes(v))}
  if(vias.some(v=>fixed.lines.some(t=>edgeGap(t,v)<=0)))return
  if(old.some(t=>board.pads.some(p=>!pads.includes(p)&&(p.layer===layer||p.layer===12)&&clearance(t,p.box)<=0)))return
  if(old.some(t=>fixed.lines.some(q=>q.layer===layer&&edgeGap(t,q)<=0&&
    !pads.some(p=>[t.a,t.b].some(a=>inside(a,p.box)&&[q.a,q.b].some(b=>distance(a,b)<0.01))))))return
  return {pads,old,vias,fixed}
}

export function alignPlaneVias(input,{refs,planeNets,window,min,holes,keepouts,maxReach=125}){
  if(!refs?.length||!planeNets?.length||window?.length!==4||!window.every(Number.isFinite)||
    !(min>0&&Number.isFinite(maxReach)&&maxReach>0)||!Array.isArray(keepouts)||
    input.lines.some(t=>![1,2].includes(t.layer)))throw Error('请提供双面板的平面网络、位号和几何约束')
  const mechanical=mechanicalObstacles(holes)
  const rows=new Map()
  for(const pad of input.pads){
    if(!refs.includes(pad.ref)||!planeNets.includes(pad.net)||![1,2].includes(pad.layer))continue
    const [l,b,r,t]=pad.box
    const axis=t-b>r-l?1:0
    if(Math.max(t-b,r-l)<2*Math.min(t-b,r-l))continue
    const key=JSON.stringify([pad.ref,pad.layer,pad.net,axis,axis?pad.y:pad.x])
    if(!rows.has(key))rows.set(key,{axis,row:[]})
    rows.get(key).row.push(pad)
  }
  let board=input
  const changes=[],skipped=[]
  for(const {row,axis} of rows.values()){
    if(row.length<2)continue
    const locked=board.parts.some(p=>p.ref===row[0].ref&&p.locked)
    const group=locked?null:collect(board,row,maxReach)
    const label={ref:row[0].ref,net:row[0].net,pins:row.map(p=>p.num)}
    if(!group){skipped.push({...label,reason:'需核对支路或孔数'});continue}
    const {pads,old,vias,fixed}=group
    const width=Math.max(...old.map(t=>t.width))
    const radius=vias[0].width/2
    const first=Math.ceil(Math.max(...pads.map(p=>(p.box[axis+2]-p.box[axis])/2))+radius+min)
    const blocked=t=>[t.a,t.b].some(p=>p.some((v,i)=>v<window[i]+t.width/2||v>window[i+2]-t.width/2))||
      conflict(t,fixed,min)||mechanical.some(h=>edgeGap(t,h)<0)||keepouts.some(box=>clearance(t,box)<min)||
      fixed.vias.some(v=>edgeGap(t,v)<min)
    let best
    for(let offset=first;offset<=maxReach&&!best;offset++){
      for(const sign of [-1,1]){
        const added=[],moved=[]
        for(const pad of pads){
          const a=[pad.x,pad.y],b=[...a]
          b[axis]+=sign*offset
          const line={a,b,net:pad.net,layer:pad.layer,width}
          const via={...vias[moved.length],a:b,b}
          if(blocked(line)||blocked(via)||board.pads.some(p=>clearance(via,p.box)<min)||
            board.pads.some(p=>p!==pad&&(p.layer===pad.layer||p.layer===12)&&clearance(line,p.box)<min)||
            fixed.lines.some(t=>edgeGap(via,t)<min||t.layer===pad.layer&&edgeGap(line,t)<min&&
              ![t.a,t.b].some(q=>inside(q,pad.box)))||
            added.some(t=>edgeGap(line,t)<min||edgeGap(via,t)<min)||
            moved.some(v=>edgeGap(via,v)<min||edgeGap(line,v)<min))break
          added.push(line)
          moved.push(via)
        }
        if(added.length===pads.length){best={added,moved};break}
      }
    }
    if(!best){skipped.push({...label,reason:'无整排安全直出空间'});continue}
    if(old.length===best.added.length&&best.added.every(l=>old.some(t=>t.width===l.width&&
      [t.a,t.b].some(p=>distance(l.a,p)<0.01)&&[t.a,t.b].some(p=>distance(l.b,p)<0.01))))continue
    changes.push({...label,old,vias,...best})
    board={...fixed,lines:fixed.lines.concat(best.added),vias:fixed.vias.concat(best.moved)}
  }
  return {board,changes,skipped}
}
