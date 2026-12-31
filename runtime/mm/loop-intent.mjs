import {placementGraph} from './placement-graph.mjs'

const pin=({ref,pin})=>({ref,pin})
const same=(a,b)=>a.ref===b?.ref && String(a.pin)===String(b.pin)
const order=(a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en')
const ground=/^(?:[ADPS]?GND\d*|[AD]?VSS\w*|0V|GROUND)(?:$|[_-])/i
const supply=/^[+-]?(?:\d+(?:\.\d+)?V\d*|V(?:CC|DD|BAT|BUS|IN|OUT|SYS)\w*|[AD]VDD\w*|PWR|POWER)(?:$|[_-])/i

// Logical obligations only. A net name or a plane declaration never proves a return.
export function planCriticalLoops(board,rules={},relations=placementGraph(board,rules)){
  const loops=[], unresolved=[]
  const pads=(board.pads??[]).filter(p=>p.net&&p.ref)
  const byRef=new Map(), pins=new Map()
  const key=p=>JSON.stringify([p.ref,String(p.pin)])
  const supplies=rules.supplies??[]
  const rails=new Set([...(rules.powerNets??[]),...supplies.map(s=>s.net)].filter(Boolean))
  const grounds=new Set([...(rules.groundNets??[]),...supplies.map(s=>s.returnNet)].filter(Boolean))
  for(const p of pads){
    if(!byRef.has(p.ref))byRef.set(p.ref,[])
    byRef.get(p.ref).push(p)
    if(p.pin!=null&&String(p.pin).trim())pins.set(key(p),pins.has(key(p))?null:p)
    if(ground.test(p.net))grounds.add(p.net)
    if(supply.test(p.net))rails.add(p.net)
  }
  const valid=p=>pins.get(key(p))===p
  const terminals=list=>list.filter(valid).map(pin).sort(order)
  const issue=(code,net,ref,reason)=>unresolved.push({code,net,ref,reason})
  const localGrounds=ref=>new Set((byRef.get(ref)??[]).filter(p=>grounds.has(p.net)).map(p=>p.net))
  const returns=(net,refs)=>{
    const requested=new Set(supplies.filter(s=>s.net===net&&s.returnNet).map(s=>s.returnNet))
    const options=requested.size?requested:new Set([...grounds].filter(g=>refs.every(r=>localGrounds(r).has(g))))
    if(options.size!==1||options.has(net)){
      issue('return_net_unknown',net,refs[0]??null,'需明确唯一且不同于供电网的回流域')
      return {returnNet:null,returnPins:[]}
    }
    const [returnNet]=options
    const returnPins=terminals(pads.filter(p=>p.net===returnNet&&(!refs.length||refs.includes(p.ref))))
    if(new Set(returnPins.map(p=>p.ref)).size<2||refs.some(ref=>!returnPins.some(p=>p.ref===ref)))
      issue('return_pin_missing',net,refs[0]??null,'缺少同一回流域内可唯一识别的返回引脚')
    return {returnNet,returnPins}
  }
  for(const net of rails){
    const powerPins=terminals(pads.filter(p=>p.net===net))
    if(new Set(powerPins.map(p=>p.ref)).size<2)issue('power_pin_missing',net,null,'供电网络缺少两个可识别的端点')
    const refs=[...new Set(powerPins.map(p=>p.ref).filter(r=>localGrounds(r).size||/^(ic|mcu|sensor|regulator|controller|driver|processor)$/i.test(relations.roles?.[r])))]
    loops.push({kind:'supply',net,powerPins,...returns(net,refs),verified:false})
  }
  const cap=ref=>/^(?:cap|capacitor|bypass|decoupling|filter)$/i.test(relations.roles?.[ref])
  const declared=new Set()
  for(const {a,b,kind,net} of rules.criticalPairs??[]){
    if(!a||!b||cap(a.ref)===cap(b.ref))continue
    const ref=cap(a.ref)?a.ref:b.ref
    const actual=pins.get(key(a))?.net
    if(!['filter','decoupling'].includes(kind)&&!rails.has(net??actual)&&!rails.has(pins.get(key(b))?.net))continue
    declared.add(ref)
    if(!actual||actual!==pins.get(key(b))?.net||(net!=null&&actual!==net))
      issue('service_pin_unknown',net??actual??null,ref,'指定服务脚缺失、重复或异网，需重新核对')
  }
  const served=new Set()
  for(const {a,b,net} of relations.services??[]){
    if(cap(a.ref)===cap(b.ref))continue
    const [capacitor,host]=cap(a.ref)?[a,b]:[b,a]
    const rule=rules.criticalPairs?.find(p=>(!p.net||p.net===net)&&
      ((same(a,p.a)&&same(b,p.b))||(same(b,p.a)&&same(a,p.b))))
    if(declared.has(capacitor.ref)&&!rule)continue
    if(!rails.has(net)&&!['filter','decoupling'].includes(rule?.kind))continue
    if([a,b].some(t=>pins.get(key(t))?.net!==net)){
      issue('service_pin_unknown',net,capacitor.ref,'服务脚与实际焊盘不匹配')
      continue
    }
    served.add(capacitor.ref)
    loops.push({kind:rule?.kind==='filter'?'filter':'decoupling',net,host:pin(host),
      capacitor:pin(capacitor),powerPins:[pin(host),pin(capacitor)],
      ...returns(net,[host.ref,capacitor.ref]),maxDistance:rule?.maxDistance??null,verified:false})
  }
  for(const [ref,list] of byRef){
    if(!cap(ref)||served.has(ref))continue
    const rail=list.find(p=>rails.has(p.net))
    if(rail||/^(decoupling|bypass)$/i.test(relations.roles[ref]))
      issue('service_unknown',rail?.net??null,ref,'需由原理图或手册确认服务器件和引脚')
  }
  return {loops:loops.sort(order),unresolved:unresolved.sort(order)}
}
