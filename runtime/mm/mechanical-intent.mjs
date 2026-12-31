import {placementGraph} from './placement-graph.mjs'
import {placementIntent} from './placement-intent.mjs'

const positive=n=>Number.isFinite(n)&&n>0
const point=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)
const rectangle=z=>point(z)&&positive(z.width)&&positive(z.height)
const compare=(a,b)=>a.ref<b.ref?-1:a.ref>b.ref?1:0
const sides=['left','right','top','bottom']

// Board-space mm. Only supplied locks and explicit hole centres bind positions.
// An operation envelope moves with its owner, so it is never a board keepout.
export function planMechanicalIntent(board={},rules={},relations=placementGraph(board,rules)){
  const {intent}=placementIntent(board,rules,relations)
  const anchors=[],unresolved=[]
  const need=(ref,code,reason)=>unresolved.push({ref,code,reason})
  const keepouts=[...(rules.keepouts??[])]
  const routeKeepouts=[...(rules.routeKeepouts??[])]
  const copperKeepouts=[...(rules.copperKeepouts??[])]
  const access=[...(rules.access??[])]
  const parts=[...(board.parts??[])].sort(compare)
  const byRef=new Map(parts.map(p=>[p.ref,p]))
  const locks=new Map((rules.locks??[]).map(l=>[l.ref,l]))
  const holes=new Map()
  const role=p=>(p.role||relations.roles?.[p.ref]||'').toLowerCase()
  for(const p of parts)if(/^(mounting|mounting-hole|standoff)$/.test(role(p))){
    const {ref,drill,plated}=p
    holes.set(ref,{ref,drill,plated,...locks.get(ref)})
  }
  // Rules may describe the same physical holes as the input board.
  for(const h of [...(board.holes??[]),...(rules.mountingHoles??[])]){
    const prev=holes.get(h.ref)
    if(prev&&['x','y','drill','plated'].some(k=>prev[k]!=null&&h[k]!=null&&prev[k]!==h[k]))
      need(h.ref,'mount-conflict','安装孔与原板或锁定约束不一致')
    holes.set(h.ref,{...h,...Object.fromEntries(Object.entries(prev??{}).filter(([,v])=>v!=null))})
  }
  const mountingHoles=[...holes.values()].sort(compare)
  for(const h of mountingHoles){
    const {ref,x,y,drill,plated}=h
    const zone=keepouts.find(z=>z.ref===ref&&z.kind==='standoff')
    anchors.push({ref,kind:'mounting',drill,plated,...(point(h)?{x,y}:{})})
    if(!point(h))need(ref,'mount-position','待确定安装孔中心')
    if(!positive(drill)||typeof plated!=='boolean')need(ref,'mount-drill','缺少孔径或金属化要求')
    if(zone){
      if(!rectangle(zone)||zone.x!==x||zone.y!==y||Math.min(zone.width,zone.height)<drill)
        need(ref,'mount-clearance-conflict','螺柱净空未覆盖安装孔或中心不一致')
    }else{
      // Explicit overall envelope includes screw head, pillar and tool clearance.
      const d=h.clearanceDiameterMm??rules.mountClearanceDiameterMm
      if(!positive(d)||d<drill)need(ref,'mount-clearance','需提供含螺柱、螺丝头和工具的净空直径')
      else if(point(h))keepouts.push({ref,x,y,width:d,height:d,angle:0,kind:'standoff'})
    }
  }
  for(const l of locks.values())if(!byRef.has(l.ref)&&!holes.has(l.ref))
    need(l.ref,'missing-lock','锁定对象不在工程中')
  for(const a of access)if(!byRef.has(a.ref))need(a.ref,'missing-interface','插拔或操作通道缺少对应器件')
  for(const p of parts){
    const {ref}=p,lock=locks.get(ref)
    const anchor={ref,...(lock?{lock}:{})}
    const ports=access.filter(a=>a.ref===ref)
    const control=/^(button|switch|key|encoder|reset|boot)$/.test(role(p))
    const connector=/^(connector|interface|header|usb|socket)$/.test(role(p))
    const antenna=intent.antennas.includes(ref)
    if(antenna){
      const matches=z=>(z.owner??z.ref)===ref
      const zones=[...intent.antennaKeepouts,...routeKeepouts].filter(z=>matches(z)&&rectangle(z))
      anchors.push({...anchor,kind:'antenna',zones})
      if(!zones.length)need(ref,'antenna-zone','需按手册关联天线净空及板边方向')
      if(!copperKeepouts.some(z=>matches(z)&&z.outer?.length>=3&&z.layers?.length))
        need(ref,'antenna-copper','需明确天线禁铜轮廓和适用层')
    }
    if(control||connector||ports.length){
      for(const a of ports){
        if(!sides.includes(a.side)||!positive(a.width)||!Number.isFinite(a.depth)||
           a.depth<(rules.minEdge??0)||!Number.isFinite(a.angle))
          need(ref,'access-geometry','待核实板边方向、通道宽深及封装朝向')
        else if(lock?.angle!=null&&(lock.angle-a.angle)%360!==0)
          need(ref,'access-lock','锁定朝向与插拔或操作方向冲突')
      }
      if(control){
        const area=p.operationArea
        anchors.push({...anchor,kind:'control',access:ports,...(area?{operationArea:area}:{})})
        if(!ports.length&&!(positive(area?.width)&&positive(area?.height)))
          need(ref,'operation-area','缺少操作区域尺寸或侧向操作通道')
      }else{
        anchors.push({...anchor,kind:'connector',access:ports,...(p.matingDirection==='vertical'?{matingDirection:'vertical',matingHeightMm:p.matingHeightMm}:{})})
        if(!ports.length&&p.matingDirection!=='vertical')
          need(ref,'insertion','待确认插拔方向、板边和通道尺寸')
        if(p.matingDirection==='vertical'&&!positive(p.matingHeightMm))
          need(ref,'insertion-height','需确认垂直插拔净高')
      }
    }else if(lock&&!holes.has(ref)&&!antenna)anchors.push({...anchor,kind:'locked'})
  }
  return {anchors,keepouts,access,mountingHoles,routeKeepouts,copperKeepouts,unresolved}
}
