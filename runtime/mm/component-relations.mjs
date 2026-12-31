import {placementGraph} from './placement-graph.mjs'

const cap=/^(capacitor|cap|bypass|decoupling|crystal-cap)$/i
const chip=/^(ic|mcu|controller|sensor|display|regulator|driver|power|processor)$/i
const usb=/^(usb|usb-c|connector|header)$/i
const clock=/^(crystal|xtal|oscillator)$/i
const enable=/(?:^|[_-])(?:EN|CHIP_PU|RESET|NRST|RST)(?:$|[_-])/i
const cc=/(?:^|[_-])CC[12]$/i
const endpoint=({ref,pin})=>({ref,pin})
const key=p=>JSON.stringify([p.ref,String(p.pin)])
const order=(a,b)=>key(a).localeCompare(key(b),'en')

function farads(part) {
  if (part.capacitanceF>0 && Number.isFinite(part.capacitanceF)) return part.capacitanceF
  const m=String(part.value).match(/^\s*(\d+(?:\.\d+)?)\s*([pnuµμm])f\b/i)
  if (m) return Number(m[1])*({p:1e-12,n:1e-9,m:1e-3}[m[2].toLowerCase()]??1e-6)
}

// datasheetPairs/referencePairs use criticalPairs endpoints plus a nonempty
// evidence citation. A capacitance is a role hint, never a host selector.
export function buildComponentRelations(board,rules={}) {
  const parts=new Map((board.parts??[]).map(p=>[p.ref,p]))
  const pins=new Map(), nets=new Map(), unresolved=[], extra=[], metadata=new Map()
  for (const pad of board.pads??[]) {
    if (!parts.has(pad.ref)||!pad.net) continue
    const id=key(pad)
    pins.set(id,pins.has(id)?null:pad)
    if (!nets.has(pad.net)) nets.set(pad.net,[])
    nets.get(pad.net).push(pad)
  }
  const valid=p=>p?.pin!=null && String(p.pin).trim() && pins.get(key(p))===p
  const lookup=p=>p && pins.get(key(p))
  const linkId=(a,b)=>JSON.stringify([key(a),key(b)].sort())
  const critical=rules.criticalPairs??[]
  const explicit=new Map()
  for (const [source,pairs] of [['datasheet',rules.datasheetPairs],['critical',critical],['reference',rules.referencePairs]]) {
    for (const pair of pairs??[]) {
      const a=lookup(pair.a), b=lookup(pair.b)
      const evidence=typeof pair.evidence==='string'?pair.evidence.trim():''
      const value=farads(parts.get(a?.ref)??{})??farads(parts.get(b?.ref)??{})
      if (!valid(a)||!valid(b)||a.net!==b.net||a.ref===b.ref||
          (pair.net!=null&&pair.net!==a.net)||(source!=='critical'&&!evidence)||
          (pair.capacitanceF!=null&&!(Math.abs(pair.capacitanceF-value)<=value*1e-8))) {
        unresolved.push({ref:pair.a?.ref,net:pair.net??a?.net,reason:'invalid-'+source,candidates:[],evidence})
        continue
      }
      const id=linkId(a,b)
      if (!explicit.has(id)) {
        explicit.set(id,pair)
        metadata.set(id,{source,evidence:evidence||'rules.criticalPairs'})
      }
    }
  }
  const initial=placementGraph(board,{...rules,criticalPairs:[]})
  const {roles}=initial
  const host=p=>chip.test(roles[p.ref])||usb.test(roles[p.ref])
  const declared=new Map(), conflicts=new Set()
  for (const pair of explicit.values()) {
    for (const [p,h] of [[pair.a,pair.b],[pair.b,pair.a]]) {
      if (host(p)||!host(h)) continue
      const id=key(p)
      if (!declared.has(id)) declared.set(id,[])
      declared.get(id).push(h)
    }
  }
  for (const [id,targets] of declared) if (targets.length>1) {
    conflicts.add(id)
    const p=pins.get(id)
    unresolved.push({ref:p.ref,net:p.net,reason:'conflicting-evidence',candidates:targets.map(endpoint).sort(order)})
  }
  const inferred=new Set(initial.services.flatMap(s=>[key(s.a),key(s.b)]))
  const grounded=new Set()
  const ground=new Set([...(rules.groundNets??[]),...(rules.supplies??[]).map(s=>s.returnNet)])
  const power=new Set([...(rules.powerNets??[]),...(rules.supplies??[]).map(s=>s.net)])
  for (const [net,group] of nets) {
    if (/^(?:[ADPS]?GND\d*|[AD]?VSS\w*|0V|EARTH|GROUND)(?:$|[_-])/i.test(net)) ground.add(net)
    if (ground.has(net)) for (const p of group) grounded.add(p.ref)
  }
  for (const net of [...nets.keys()].sort()) {
    if (ground.has(net)) continue
    const group=nets.get(net).sort(order)
    const isClock=group.some(p=>clock.test(roles[p.ref]))||/XTAL|XIN|XOUT|OSC[_-]?(IN|OUT|[12])|CRYSTAL/i.test(net)
    const isPower=power.has(net)||/^[+-]?(?:\d+(?:\.\d+)?V\d*|V(?:CC|DD|BAT|BUS|IN|OUT|SYS|REF)\w*|[AD]VDD\w*|PWR|POWER)(?:$|[_-])/i.test(net)
    const isCC=cc.test(net), isEnable=enable.test(net)
    if (!isClock&&!isPower&&!isCC&&!isEnable) continue
    const hosts=group.filter(p=>(isCC?usb:chip).test(roles[p.ref]))
    for (const p of group) {
      const role=roles[p.ref]
      if (declared.has(key(p))||inferred.has(key(p))) continue
      if (!(isCC?/^resistor$/i.test(role):isEnable?cap.test(role)||/^resistor$/i.test(role):
            isPower?cap.test(role)&&grounded.has(p.ref):clock.test(role)||cap.test(role))) continue
      const module=parts.get(p.ref).module
      const local=module==null?[]:hosts.filter(h=>String(parts.get(h.ref).module)===String(module))
      const choices=local.length?local:hosts.filter(h=>module==null||parts.get(h.ref).module==null)
      if (choices.length!==1||!valid(choices[0])||!valid(p)) {
        const reason=!choices.length?'missing-host':new Set(choices.map(h=>h.ref)).size>1?'ambiguous-host':'ambiguous-pin'
        unresolved.push({ref:p.ref,net,reason,candidates:choices.map(endpoint)})
      } else if (isCC||isEnable) {
        extra.push({a:endpoint(choices[0]),b:endpoint(p),net})
      }
    }
  }
  const pairs=[...explicit.values()].filter(p=>!conflicts.has(key(p.a))&&!conflicts.has(key(p.b)))
  // Remove contested pads from the placement hint graph only. Otherwise
  // placementGraph could restore an automatic module owner and strong edge.
  const hints=conflicts.size?{...board,pads:board.pads.filter(p=>!conflicts.has(key(p)))}:board
  const graph=placementGraph(hints,{...rules,criticalPairs:[...pairs,...extra]})
  const services=graph.services.map(s=>{
    const [h,p]=host(s.b)&&!host(s.a)?[s.b,s.a]:[s.a,s.b]
    const role=roles[p.ref], id=linkId(h,p)
    const capacitanceF=cap.test(role)?farads(parts.get(p.ref)):undefined
    const kind=cc.test(s.net)?'cc':enable.test(s.net)?'enable':
      clock.test(role)?'crystal':role==='crystal-cap'?'crystal-load':
      !cap.test(role)?explicit.get(id)?.kind??'critical':
      capacitanceF>=1e-5*(1-1e-10)?'bulk':capacitanceF>0&&capacitanceF<=1e-7*(1+1e-10)?'decoupling':'filter'
    return {...s,host:h,part:p,kind,...(capacitanceF!=null?{capacitanceF}:{}),
      ...metadata.get(id)??{source:'netlist',evidence:s.net}}
  })
  return {...graph,services,unresolved}
}
