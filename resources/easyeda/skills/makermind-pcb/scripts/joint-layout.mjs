import {edgeGap} from './copper-review.mjs'
import {transform,clearance,conflict} from './trial-placement.mjs'
import {searchPowerBus} from './power-bus.mjs'
import {mechanicalObstacles} from './routing-priority.mjs'
import {optimizeRoutes} from './optimize-routes.mjs'

const gap=([l,b,r,t],[x,y,u,v])=>Math.hypot(Math.max(0,l-u,x-r),Math.max(0,b-v,y-t))
const inside=([l,b,r,t],[x,y,u,v])=>l>=x&&b>=y&&r<=u&&t<=v
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)

// Assign mobile parts to the nearest fixed functional anchor on a shared signal.
export function functionalGroups(board,{anchors,movable,groups}){
  const ignored=new Set([...groups.ground,...groups.power])
  const pins=ref=>board.pads.filter(p=>p.ref===ref && p.net && !ignored.has(p.net))
  const result=new Map()
  for(const ref of movable){
    const links=[]
    for(const pin of pins(ref))for(const anchor of anchors){
      for(const pad of pins(anchor))if(pad.net===pin.net)links.push({anchor,d:distance(pin,pad)})
    }
    const key=links.sort((a,b)=>a.d-b.d)[0]?.anchor??ref
    if(!result.has(key))result.set(key,[])
    result.get(key).push(ref)
  }
  return Object.fromEntries(result)
}

function move(board,moves,rules){
  const {window,keepouts,min,bodyGap,holes}=rules
  const mechanical=mechanicalObstacles(holes)
  const moving=item=>moves.has(item.ref)
  const apply=item=>moving(item)?transform(item,...moves.get(item.ref)):item
  const parts=board.parts.map(apply),pads=board.pads.map(apply)
  for(const items of [parts,pads]){
    for(const item of items.filter(moving)){
      const limit=items===parts?bodyGap:min
      if(!inside(item.box,window)||keepouts.some(r=>gap(item.box,r)<limit)||
        mechanical.some(h=>clearance(h,item.box)<0)||
        items.some(q=>q.ref!==item.ref && gap(item.box,q.box)<limit))return null
    }
  }
  return {...board,parts,pads}
}

// Seed only rows of uniquely identified, aligned, same-net power pads.
function seedBuses(board,rules){
  const {groups,widths,window,min,keepouts,holes}=rules
  const buses=[],used=new Set()
  for(const net of groups.power){
    const width=widths[net]
    if(!(width>0)||rules.protectedNets.includes(net))continue
    for(const axis of ['x','y']){
      const other=axis==='x'?'y':'x'
      const rows=new Map()
      for(const p of board.pads.filter(p=>p.net===net && p.ref && [1,2].includes(p.layer) && inside(p.box,window))){
        const key=p.layer+':'+Math.round(p[other])
        if(!rows.has(key))rows.set(key,[])
        rows.get(key).push(p)
      }
      for(const row of rows.values()){
        const pins=row.filter(p=>!used.has(p)).sort((a,b)=>a[axis]-b[axis])
        if(pins.length<3 || new Set(pins.map(p=>p.ref)).size!==pins.length)continue
        const point=p=>[Math.round(p.x),Math.round(p.y)]
        const source=point(pins[0]),end=point(pins.at(-1))
        if(pins.some(p=>!inside([...point(p),...point(p)],p.box)))continue
        const pads=pins.slice(1,-1).map(({ref,num})=>({ref,num,width}))
        const plan=searchPowerBus(board,holes,{net,layer:pins[0].layer,source,end,width,min,window,pads})
        if(!plan||plan.lines.some(t=>keepouts.some(r=>clearance(t,r)<min)))continue
        board.lines.push(...plan.lines)
        pins.forEach(p=>used.add(p))
        buses.push({net,pins,lines:plan.lines})
      }
    }
  }
  return buses
}

// Check the routed pad envelope graph. Plane nets require a separate pour check.
function disconnected(board,ground){
  const nets=new Set(board.pads.map(p=>p.net).filter(n=>n&&!ground.includes(n)))
  const missing=[]
  for(const net of nets){
    const pads=board.pads.filter(p=>p.net===net)
    if(pads.length<2)continue
    const copper=[...board.lines,...board.vias].filter(t=>t.net===net)
    const pending=new Set([...pads,...copper])
    const stack=[pads[0]]
    pending.delete(pads[0])
    while(stack.length){
      const item=stack.pop()
      for(const other of pending){
        if(item.layer!==12 && other.layer!==12 && item.layer!==other.layer)continue
        if(item.box&&other.box)continue
        const delta=item.box?clearance(other,item.box):other.box?clearance(item,other.box):edgeGap(item,other)
        if(delta<=1e-6){
          pending.delete(other)
          stack.push(other)
        }
      }
    }
    if(pending.size)missing.push(net)
  }
  return missing
}

function affected(previous,input,rules){
  const dirty=new Set()
  const {layout,board}=previous
  for(const [i,pad] of input.pads.entries()){
    const old=layout.pads[i]
    if(old.x===pad.x&&old.y===pad.y&&old.rotation===pad.rotation)continue
    if(pad.net)dirty.add(pad.net)
    for(const t of [...board.lines,...board.vias]){
      if((t.layer===12||pad.layer===12||t.layer===pad.layer)&&clearance(t,pad.box)<rules.min)dirty.add(t.net)
    }
  }
  return dirty
}

function rank(run){
  return [run.unplacedGround.length,run.crossings,run.detours,run.turns,
    run.viaCounts.power+run.viaCounts.signal,run.powerMm,run.lengthMm,run.segments]
}

function prefer(run,old){
  const a=rank(run),b=rank(old)
  const index=a.findIndex((v,i)=>Math.abs(v-b[i])>1e-5)
  if(index<0)return false
  // Avoid trading a minor cosmetic gain for excessive vias or a long bypass.
  return a[index]<b[index] && a[4]<=b[4] && run.lengthMm<=old.lengthMm*1.01 &&
    run.powerMm<=old.powerMm*1.01 && run.turns<=old.turns && run.detours<=old.detours
}

export async function jointLayout(source,rules,route){
  const {movable,offsets,anchors,min,bodyGap,groups}=rules
  if(source.lines.length||source.vias.length||!(min>0&&bodyGap>0))throw Error('需要未布线副本和有效净距')
  if(movable.some(ref=>anchors.includes(ref)||!source.parts.some(p=>p.ref===ref&&!p.locked)))throw Error('请检查移动范围及锁定器件')
  const modules=functionalGroups(source,rules)
  const runs=[]
  let best
  async function evaluate(input,name,seed=true,previous,targets){
    const board=structuredClone(input)
    const dirty=previous && route.incremental && (targets??affected(previous,input,rules))
    const fixed=t=>!dirty.has(t.net)
    if(dirty && [...previous.board.lines,...previous.board.vias].some(t=>t.locked&&!fixed(t))){
      runs.push({name,failed:'locked'})
      return
    }
    const incremental=!!dirty
    if(incremental){
      board.lines=structuredClone(previous.board.lines.filter(fixed))
      board.vias=structuredClone(previous.board.vias.filter(fixed))
    }
    const unchanged=b=>JSON.stringify([b.lines.filter(fixed),b.vias.filter(fixed)])
    const frozen=incremental && unchanged(board)
    const power=incremental?groups.power.filter(n=>dirty.has(n)):groups.power
    const buses=seed?seedBuses(board,{...rules,groups:{...groups,power}}):[]
    const retained=incremental?previous.run.buses.filter(refs=>{
      const net=previous.run.busNets[refs.join(',')]
      return !dirty.has(net)
    }):[]
    const busNets={}
    for(const refs of retained)busNets[refs.join(',')]=previous.run.busNets[refs.join(',')]
    for(const bus of buses)busNets[bus.pins.map(p=>p.ref).join(',')]=bus.net
    const run={name,buses:retained.concat(buses.map(b=>b.pins.map(p=>p.ref))),busNets,nets:incremental?[...dirty]:null}
    runs.push(run)
    const start=performance.now()
    const result=incremental?await route.incremental(board,buses,dirty,{reduceVias:!!targets}):await route(board,buses)
    run.routingMs=Math.round(performance.now()-start)
    if(result.fail.length){run.failed=result.fail.length;return}
    const routed=result.board
    if(routed.lines.some(t=>conflict(t,routed,min))||routed.vias.some(v=>conflict(v,routed,min))){
      run.failed='clearance';return
    }
    const refined=optimizeRoutes(routed,incremental?{...rules,editableNets:dirty}:rules)
    if(incremental && unchanged(refined.board)!==frozen){run.failed='fixed copper';return}
    const missing=disconnected(refined.board,groups.ground)
    if(missing.length){run.failed=missing;return}
    const m=refined.after
    if(m.mechanical){run.failed='mechanical';return}
    const rails=refined.board.lines.filter(t=>groups.power.includes(t.net))
    const powerMm=rails.reduce((s,t)=>s+Math.hypot(t.a[0]-t.b[0],t.a[1]-t.b[1])*.0254,0)
    const reuseGround=incremental && !groups.ground.some(net=>dirty.has(net))
    const unplacedGround=reuseGround?previous.run.unplacedGround:(result.lost??[])
    Object.assign(run,{...m,powerMm,unplacedGround})
    const candidate={run,board:refined.board,layout:input}
    run.accepted=!best||prefer(run,best.run)
    if(run.accepted)best=candidate
    return candidate
  }
  await evaluate(source,'baseline',false)
  const bus=await evaluate(source,'bus')
  let rejected=0
  for(const [anchor,refs] of Object.entries(modules)){
    const prior=best?.layout===source && bus?bus:best
    const base=prior?.layout??source
    const pivot=base.parts.find(p=>p.ref===refs[0])
    let direction
    for(const pose of offsets){
      if(pose.length!==3||!pose.every(Number.isFinite)||pose[2]%90)throw Error('无效试排位置')
      const next=move(base,new Map(refs.map(ref=>[ref,[pivot,...pose]])),rules)
      if(next)await evaluate(next,anchor+' '+pose.join(','),true,prior)
      else rejected++
      if(next && best?.layout===next)direction=pose
    }
    if(direction && !direction[2] && best.run.turns){
      const [dx,dy]=direction
      for(const factor of [0.5,1.5]){
        const offset=[pivot,dx*factor,dy*factor,0]
        const next=move(base,new Map(refs.map(ref=>[ref,offset])),rules)
        if(next)await evaluate(next,anchor+' '+offset.slice(1).join(','),true,prior)
        else rejected++
      }
    }
  }
  const sets=Object.values(modules)
  for(const [i,refs] of sets.entries())for(const other of sets.slice(i+1)){
    const base=best?.layout??source
    const a=base.parts.find(p=>p.ref===refs[0]),b=base.parts.find(p=>p.ref===other[0])
    const shift=(p,q)=>[p,q.x-p.x,q.y-p.y,0]
    const next=move(base,new Map([...refs.map(r=>[r,shift(a,b)]),...other.map(r=>[r,shift(b,a)])]),rules)
    if(next)await evaluate(next,a.ref+' ↔ '+b.ref,true,best)
    else rejected++
  }
  if(best && route.incremental){
    const protectedNets=new Set([...groups.ground,...groups.critical,...rules.protectedNets])
    const counts=new Map()
    for(const via of best.board.vias){
      if(!protectedNets.has(via.net))counts.set(via.net,(counts.get(via.net)??0)+1)
    }
    const sorted=[...counts].sort((a,b)=>b[1]-a[1])
    for(const [net,count] of sorted){
      if(count<2)break
      const nets=new Set([net])
      await evaluate(best.layout,'via '+net,true,best,nets)
    }
  }
  return {modules,runs,rejected,best,productionEligible:false}
}
