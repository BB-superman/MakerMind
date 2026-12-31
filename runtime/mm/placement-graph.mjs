import {propagateModules} from './placement-community.mjs'
// Placement hints from the logical netlist only. Geometry, candidate positions,
// and PCB tracks never select owners. Weights are relative spring strengths.
// Explicit roles/modules win. rules.powerNets/groundNets supplement supplies;
// planes without a known supply type are excluded from general graph edges.
// services identify same-net endpoints (host first unless criticalPairs says
// otherwise). Ambiguous pins or owners are omitted, not guessed from proximity.
const named = v => typeof v === 'string' && v.trim().length > 0
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0
const host = role => /^(?:ic|mcu|controller|sensor|display|regulator|driver|power|processor)$/i.test(role)
const cap = role => /^(?:cap|capacitor|decoupling|bypass|crystal-cap)$/i.test(role)
const crystal = role => /^(?:xtal|crystal|oscillator)$/i.test(role)
const clock = net => /XTAL|XIN|XOUT|OSC[_-]?(?:IN|OUT|[12])|CRYSTAL/i.test(net)
const nc = net => /^(?:N\/?C|NO[_ -]?CONNECT|UNCONNECTED)(?:$|[_(-])/i.test(net)
const prefixRoles = {
  IC:'ic',U:'ic',J:'connector',P:'connector',CN:'connector',USB:'connector',
  X:'crystal',Y:'crystal',XTAL:'crystal',C:'capacitor',R:'resistor',L:'inductor',
  D:'diode',LED:'led',SW:'switch',S:'switch',K:'switch',H:'mounting',MH:'mounting'
}
function classify(p,nets) {
  if (named(p.role)) return p.role
  const prefix=p.ref.match(/^[a-z]+/i)?.[0].toUpperCase()
  const label=[p.value,p.name,p.mpn,p.type].join(' ').toUpperCase()
  if (/MOUNTING|安装孔/.test(label)) return 'mounting'
  if (/CONNECTOR|USB[- _]?TYPE[- _]?C|HEADER|插座/.test(label)) return 'connector'
  if (/CRYSTAL|XTAL|晶振|\d\s*[KM]HZ/.test(label)) return 'crystal'
  if (prefixRoles[prefix] && !['U','IC'].includes(prefix)) {
    if (prefix==='D' && /LED/.test(label)) return 'led'
    return prefixRoles[prefix]
  }
  if (/STM32|ESP32|RP20|RP23|ATMEGA|ATTINY|NRF5|\bMCU\b/.test(label)) return 'mcu'
  if (/SHT\d|BME\d|BMP\d|AS5600|SENSOR|传感器/.test(label)) return 'sensor'
  if (/OLED|DISPLAY|SSD1306|LCD/.test(label)) return 'display'
  if (/REGULATOR|\bLDO|AMS1117|AP2112|BUCK|稳压/.test(label)) return 'regulator'
  if (/^\s*\d+(?:\.\d+)?\s*[PNΜU]F\b/.test(label)) return 'capacitor'
  if (nets.some(clock) && nets.length>=4) return 'mcu'
  return prefixRoles[prefix]??'passive'
}

export function placementGraph(board,rules={}) {
  const parts=new Map()
  for (const p of board.parts??[]) {
    if (!named(p.ref) || parts.has(p.ref)) throw new Error('Invalid or duplicate part ref: '+p.ref)
    parts.set(p.ref,p)
  }
  const refs=[...parts.keys()].sort(compare)
  const pins=new Map(refs.map(ref=>[ref,new Map()]))
  const byNet=new Map()
  for (const p of board.pads??[]) {
    if (!parts.has(p.ref) || !named(p.net) || nc(p.net)) continue
    if (!byNet.has(p.net)) byNet.set(p.net,new Map())
    const group=byNet.get(p.net)
    if (!group.has(p.ref)) group.set(p.ref,[])
    group.get(p.ref).push(p)
    const key=String(p.pin)
    const index=pins.get(p.ref)
    if (p.pin!=null && key.trim()) index.set(key,index.has(key)?null:p)
  }
  const nets=new Map(refs.map(ref=>[ref,[]]))
  const names=[...byNet.keys()].sort(compare)
  for (const net of names) for (const ref of byNet.get(net).keys()) nets.get(ref).push(net)
  const roles=Object.fromEntries(refs.map(ref=>[ref,classify(parts.get(ref),nets.get(ref))]))
  const assigned=new Map()
  for (const ref of refs) {
    const m=parts.get(ref).module
    if (named(m) || Number.isFinite(m)) assigned.set(ref,String(m))
  }
  const power=new Set(rules.powerNets??[]), ground=new Set(rules.groundNets??[])
  for (const s of rules.supplies??[]) { power.add(s.net); ground.add(s.returnNet) }
  for (const net of names) {
    if (/^(?:[ADPS]?GND\d*|[AD]?VSS\w*|0V|EARTH|GROUND)(?:$|[_-])/i.test(net)) ground.add(net)
    else if (/^[+-]?(?:\d+(?:\.\d+)?V\d*|V(?:CC|DD|BAT|BUS|IN|OUT|SYS|REF)\w*|[AD]VDD\w*|PWR|POWER)(?:$|[_-])/i.test(net)) power.add(net)
  }
  const global=net=>power.has(net)||ground.has(net)||Object.hasOwn(rules.planes??{},net)
  const edges=new Map(), services=[], linked=new Set(), owners=new Map()
  function link(a,b,net,weight) {
    if (a===b) return
    if (compare(a,b)>0) [a,b]=[b,a]
    const key=JSON.stringify([a,b,net])
    if ((edges.get(key)?.weight??0)<weight) edges.set(key,{a,b,net,weight})
  }
  function serve(a,b,weight) {
    if (!a || !b || a.ref===b.ref || a.net!==b.net) return
    const endpoints=[a,b].map(p=>({ref:p.ref,pin:p.pin}))
    const key=JSON.stringify([...endpoints].sort((x,y)=>compare(x.ref,y.ref)))
    if (linked.has(key)) return
    linked.add(key)
    services.push({a:endpoints[0],b:endpoints[1],net:a.net,weight})
    link(a.ref,b.ref,a.net,weight)
    if (!host(roles[a.ref]) && host(roles[b.ref])) [a,b]=[b,a]
    if (host(roles[a.ref]) && !host(roles[b.ref]) && !owners.has(b.ref)) owners.set(b.ref,a.ref)
  }
  const lookup=t=>pins.get(t?.ref)?.get(String(t?.pin))
  for (const pair of rules.criticalPairs??[]) {
    const a=lookup(pair.a),b=lookup(pair.b)
    if (a && b && (pair.net==null || pair.net===a.net)) serve(a,b,16)
  }
  const single=(group,ref)=>{
    const ps=group.get(ref)
    return ps?.length===1 && lookup(ps[0])===ps[0]?ps[0]:undefined
  }
  for (const net of names) {
    const group=byNet.get(net), members=[...group.keys()].sort(compare)
    const hosts=members.filter(r=>host(roles[r]))
    const isClock=clock(net)||members.some(r=>crystal(roles[r]))
    if (!global(net)) {
      // Large buses are a sparse star, not a quadratic clique.
      const weight=(isClock?6:1)/Math.max(1,members.length-1)
      const root=hosts[0]??members[0]
      if (members.length>8) for (const ref of members) link(root,ref,net,weight)
      else for (let i=0;i<members.length;i++) for (let j=0;j<i;j++) link(members[i],members[j],net,weight)
    }
    if (ground.has(net) || (!power.has(net) && (global(net)||!isClock))) continue
    for (const ref of members) {
      const role=roles[ref], p=parts.get(ref)
      if (power.has(net)) {
        if (!cap(role) || !nets.get(ref).some(n=>ground.has(n))) continue
        if (!named(p.role)) roles[ref]='decoupling'
      } else if (cap(role)) {
        if (!named(p.role)) roles[ref]='crystal-cap'
      } else if (!crystal(role)) continue
      const compatible=hosts.filter(h=>!assigned.has(ref)||!assigned.has(h)||assigned.get(ref)===assigned.get(h))
      const local=compatible.filter(h=>assigned.has(ref)&&assigned.get(h)===assigned.get(ref))
      const candidates=local.length?local:compatible
      const target=owners.get(ref)??(candidates.length===1?candidates[0]:null)
      if (!target || !group.has(target)) continue
      serve(single(group,target),single(group,ref),power.has(net)?8:12)
    }
  }
  for (const ref of refs) if (host(roles[ref])&&!assigned.has(ref)) assigned.set(ref,ref)
  for (const [ref,owner] of owners) if (!assigned.has(ref)) assigned.set(ref,assigned.get(owner))
  // Primary ownership uses only direct host neighbors.
  const votes=new Map()
  for (const {a,b,weight} of edges.values()) {
    for (const [r,h] of [[a,b],[b,a]]) if (!assigned.has(r)&&host(roles[h])) {
      if (!votes.has(r)) votes.set(r,new Map())
      const scores=votes.get(r), m=assigned.get(h)
      scores.set(m,(scores.get(m)??0)+weight)
    }
  }
  for (const [r,scores] of votes) {
    const sorted=[...scores].sort((a,b)=>b[1]-a[1])
    if (sorted.length===1 || sorted[0][1]>sorted[1][1]) assigned.set(r,sorted[0][0])
  }
  // Only two-terminal local signal nets can propagate a module further.
  propagateModules(assigned,[...edges.values()].filter(e=>!global(e.net)&&byNet.get(e.net).size===2))
  const modules=Object.fromEntries(refs.map(r=>[r,assigned.get(r)??r]))
  return {roles,modules,edges:[...edges.values()],services}
}
