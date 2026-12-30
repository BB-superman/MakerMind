import {normalizeProjectGraph} from './review.mjs'

export function verifyOnlineAssembly(graph,{uuid,parts,selected}){
  if(!uuid||graph?.project?.uuid!==uuid)throw Error('工程标识不符，停止核对')
  if(!Array.isArray(parts)||!parts.length)throw Error('缺少已确认器件')
  return compareAssembly(normalizeProjectGraph(graph),parts,selected)
}

export function compareAssembly({components,pcbBoards},parts,selected){
  if(pcbBoards.length!==1)throw Error('无法唯一确定板卡')
  const board=pcbBoards[0]
  const issues=[],evidence=[]
  const expected=new Set(parts.map(p=>p.id))
  if(expected.size!==parts.length||expected.has(undefined)||expected.has(''))throw Error('配方位号无效或重复')
  const sch=components.filter(c=>c.addIntoPcb!==false)
  for(const group of [sch,board.components]){
    for(const component of group)if(!expected.has(component.ref))issues.push('意外器件 '+component.ref)
  }
  for(const part of parts){
    const ref=part.id,device=selected?.[ref]
    const a=sch.filter(c=>c.ref===ref),b=board.components.filter(c=>c.ref===ref)
    if(a.length!==1||b.length!==1){issues.push(ref+' 原理图或 PCB 位号缺失或重复');continue}
    const [symbol]=a,[layout]=b
    if(!symbol.uniqueId||symbol.uniqueId!==layout.uniqueId||symbol.boardId!==board.boardId)
      issues.push(ref+' 实例标识或板卡不一致')
    if(!device?.code||!device.packageName||[symbol,layout].some(c=>(!device.testPoint&&c.supplierId!==device.code)||c.footprint!==device.packageName))
      issues.push(ref+' 商城料号或封装不符')
    if(device?.testPoint && (part.symbol!=='TEST_POINT'||part.footprint!=='TP0.5'||symbol.addIntoBom!==false))
      issues.push(ref+' 测试点类型或采购属性不符')
    if(device?.pcb){
      const [x,y,angle]=device.pcb
      if(!Number.isFinite(layout.x)||!Number.isFinite(layout.y)||!Number.isFinite(layout.rotation)||
        Math.abs(layout.x-x)>0.001||Math.abs(layout.y-y)>0.001||(layout.rotation-angle)%360!==0)
        issues.push(ref+' PCB 坐标或朝向不符')
    }
    if(['RES','CAP'].includes(part.symbol)){
      const value=String(symbol.otherProperty?.Value||'')
      const canonical=v=>part.symbol==='RES'?String(v).replace(/Ω$/,''):v
      if(!value||canonical(value)!==canonical(part.value))issues.push(ref+' 参数不符')
    }
    const pins=Object.entries(part.pins||{})
    if(!pins.length||symbol.pins.length!==pins.length||layout.pads.length!==pins.length)
      issues.push(ref+' 引脚或焊盘数量不符')
    for(const [number,net] of pins){
      const p=symbol.pins.filter(x=>String(x.number)===number)
      const q=layout.pads.filter(x=>String(x.number)===number)
      if(!number||!net||p.length!==1||q.length!==1||p[0].noConnected||p[0].net!==net||q[0].net!==net)
        issues.push(ref+'.'+number+' 未唯一匹配网络 '+net)
      else evidence.push({ref,number,net})
    }
  }
  return {matched:issues.length===0,issues,evidence}
}
