import {readFileSync,lstatSync} from 'node:fs'
import {join} from 'node:path'

function connections(netlist) {
  return Object.values(netlist.components).map(({props,pinInfoMap})=>JSON.stringify([
    props.Designator,props['Supplier Part'],props['Manufacturer Part'],props.Value,props.FootprintName,
    Object.values(pinInfoMap).map(pin=>[pin.number,pin.net]).sort()
  ])).sort().join('\n')
}

function partsList(text) {
  const items=new Map()
  for(const line of text.split('\n')){
    if(!line.trim().startsWith('|')) continue
    const cells=line.split('|').slice(1).map(cell=>cell.trim())
    const index=cells.findIndex(cell=>/\bC\d{4,}\b/i.test(cell))
    if(index<0 || !/^\d+$/.test(cells[index+1])) continue
    const code=cells[index].match(/\bC\d{4,}\b/i)[0].toUpperCase()
    const size=cells[index].match(/\b(0201|0402|0603|0805|1206|1210)\b/)?.[1]
    items.set(code,{role:cells[0],qty:Number(cells[index+1]),size})
  }
  return items
}

export function reviewStage({flow,uuid,folder,live,pcb}) {
  const step=flow.current
  const stages=[...flow.accepted,step]
  const [requirements,schematic,simulation]=stages
  const issues=[],notes=[],checks=[]
  const docs=join(folder,'文档')
  const document=(name,expected)=>{
    const path=join(docs,name)
    try{
      if(!lstatSync(path).isFile()) throw Error()
      const text=readFileSync(path,'utf8').trim()
      if(!text) throw Error()
      if(expected && !text.includes(expected.trim())) notes.push(name+' 与阶段记录有差异，请核对版本')
      else checks.push(name+' 可读取')
    }catch{notes.push(name+' 缺失或无法打开')}
  }
  document('需求分析-v'+requirements.revision+'.md',requirements.brief)
  const planned=partsList(requirements.brief || requirements.result)
  if(!planned.size) notes.push('需求资料缺少可逐项核对的器件清单')
  else checks.push('需求清单共 '+planned.size+' 个料号')
  for(const item of stages){
    if(item.status==='skipped'){
      checks.push(item.title+' 已按项目选择跳过')
      continue
    }
    if(!item.result?.trim()) notes.push(item.title+' 缺少成果说明')
    if(item.status==='draft') notes.push(item.title+' 尚未正式确认')
  }
  if(schematic){
    const approved=schematic.evidence
    if(!approved || approved.project!==uuid || live.project!==uuid || live.page!==approved.page)
      throw Error('请重新打开已确认的工程和图页')
    const current=JSON.parse(readFileSync(live.report,'utf8'))
    if(current.project!==uuid || current.page!==live.page) throw Error('原理图快照身份不符')
    const netlist=JSON.parse(current.result.netlist)
    const signature=connections(netlist)
    checks.push('现场原理图回读 '+live.components+' 个器件、'+live.nets+' 个网络、'+live.connections+' 个连接引脚。已检查原生 DRC 和图面。')
    try{
      const saved=JSON.parse(readFileSync(approved.report,'utf8'))
      if(signature!==connections(JSON.parse(saved.result.netlist))) notes.push('当前接线或器件与送审版本有变化，请重新确认')
    }catch{notes.push('原理图送审快照无法重开')}
    const actual=new Map()
    for(const {props} of Object.values(netlist.components)){
      const code=props['Supplier Part']
      if(!code) continue
      if(!actual.has(code)) actual.set(code,[])
      actual.get(code).push(props.Designator)
      const size=planned.get(code)?.size
      if(!props.FootprintName && !props.Footprint) notes.push(props.Designator+' 缺少封装')
      else if(size && !props.FootprintName?.includes(size)) notes.push(props.Designator+' 请核对 '+size+' 封装')
    }
    for(const [code,{role,qty}] of planned){
      const refs=actual.get(code)
      if(!refs){
        if(/外接|^显示$|屏幕|线束|附件/.test(role)) checks.push(role+' '+code+' 按外接件单列，采购时核对接口')
        else notes.push(role+' '+code+' 在板上未找到，请核对替代或外接情况')
      }else if(refs.length!==qty) notes.push(code+' 需求清单 '+qty+' 件，图上 '+refs.length+' 件（'+refs.join('、')+'），建议同步采购数量')
    }
    for(const code of actual.keys()) if(planned.size && !planned.has(code)) notes.push(code+' 需补入采购清单')
    if(simulation && simulation.status!=='skipped'){
      const data=simulation.evidence
      document('原理图仿真-v'+simulation.revision+'.md',data?.detail)
      if(data?.project!==uuid || data.page!==live.page) throw Error('仿真工程或图页不匹配')
      const archived=JSON.parse(readFileSync(join(data.directory,'report.json'),'utf8'))
      const source=JSON.parse(readFileSync(join(data.directory,'netlist.json'),'utf8'))
      if(archived.hash!==data.hash || source.projectId!==uuid || signature!==connections(source))
        issues.push('现有仿真对应的电路与当前版本不一致，请重跑仿真')
      if(!data.traces.length || JSON.stringify(data.traces)!==JSON.stringify(archived.traces))
        issues.push('仿真波形与归档记录不一致，请重新复算')
      else checks.push('已重读 '+data.traces.length+' 条波形并对照阶段记录')
      for(const trace of data.traces){
        if(!Number.isFinite(trace.measured) || !trace.points?.length || trace.error>.005)
          issues.push(trace.net+' 波形或复算结果异常')
        if(trace.kind==='bus' && !trace.label && data.plan.buses.includes(trace.net) && trace.measured>1e-6)
          notes.push(trace.net+' 在 '+Math.round(trace.c*1e12)+' pF 下上升时间超过 1 µs，请核对实际负载和通信速率')
        if(trace.kind==='supply' && ['上电','负载阶跃'].includes(trace.label)){
          checks.push(trace.label+' · '+trace.metric)
          if(trace.measured<=0) issues.push('日常供电未建立，请检查稳压电路')
          else if(trace.measured<data.plan.volts*.95) notes.push('日常电压偏低，请核对负载允许的最低电压')
        }
      }
    }
  }
  if(step.title==='整机交付'){
    if(!step.evidence?.deliveryToken)issues.push('缺少整机产品资料')
    else checks.push('整机图、爆炸视图、拆装动画、宣传片、说明书、海报与资料包已校验')
  }
  const routing=step.index===3 ? step.evidence?.routing : null
  if(routing){
    notes.push(...routing.notes)
    checks.push(...routing.details)
  }
  if(pcb){
    checks.push('PCB 回读 '+pcb.stats.pcbComponents+' 个器件、'+pcb.stats.pcbNets+' 个网络')
    if(!pcb.stats.pcbComponents) issues.push('当前板上没有器件，请核对 PCB 工程')
    for(const finding of pcb.findings){
      if(finding.severity==='info') continue
      const target=finding.severity==='error'?issues:notes
      target.push(finding.title+' · '+finding.message)
    }
  }
  const verdict=issues.length?'需要修改':notes.length?'建议优化':'可以继续'
  const summary=issues.length?issues[0]:routing?.notes?.[0] ?? (notes.length?
    (notes.every(n=>n.includes('同步采购数量'))?'可以继续设计，采购前请同步元器件数量。':'请核对报告中的差异，再决定是否继续。'):
    '本次检查未发现影响继续开发的问题。')
  const detail=['## 工程审查 · '+step.title+' v'+step.revision,'','**'+verdict+'** '+summary]
  for(const [title,lines] of [['需要修改',issues],['建议优化',notes],['核对记录',checks]]){
    if(lines.length) detail.push('','### '+title,'',...[...new Set(lines)].map(line=>'- '+line))
  }
  return {verdict,summary,detail:detail.join('\n'),checkedAt:Date.now()}
}
