import {placementGraph} from './placement-graph.mjs'

// Placement hints, mm. Input rules retain precedence. Only an explicit
// minThermalDistance can turn inferred heat pairs into distance checks.
// intent arrays contain refs except antennaKeepouts (existing board-space
// rectangles tagged by kind/role/name). Never fabricate an antenna envelope
// from package dimensions or turn a movable component into a fixed keepout.
const text=v=>typeof v==='string'?v.trim():''
const positive=v=>Number.isFinite(v)&&v>0
const antenna=/(?:^|[^A-Z0-9])(?:ANT\d*|ANTENNA)(?:$|[^A-Z0-9])|天线/i
const reset=/(?:^|[^A-Z0-9])(?:N?RST|N?RESET)(?:_?N)?(?:$|[^A-Z0-9])|复位/i
const boot=/(?:^|[^A-Z0-9])(?:BOOT(?:SEL|\d+)?|DOWNLOAD)(?:$|[^A-Z0-9])|启动|下载/i
const debug=/(?:^|[^A-Z0-9])(?:SWD(?:IO|CLK)?|SWCLK|JTAG|UART\d*|DEBUG)(?:$|[^A-Z0-9])|调试/i
const key=(a,b)=>JSON.stringify([a,b].sort())

export function placementIntent(board,rules={},graph=placementGraph(board,rules)) {
  const parts=[...(board.parts??[])].sort((a,b)=>a.ref<b.ref?-1:a.ref>b.ref?1:0)
  const nets=new Map(parts.map(p=>[p.ref,[]]))
  for (const pad of board.pads??[]) nets.get(pad.ref)?.push(text(pad.net))
  const alignmentGroups=[...(rules.alignmentGroups??[])]
  const claimed=new Set(alignmentGroups.flatMap(g=>g.refs??[]))
  const groups=new Map()
  const intent={...rules.intent}
  for (const field of ['heatSources','sensors','antennas','reset','boot','interfaces','debug']) {
    intent[field]=[]
  }
  intent.antennaKeepouts=(rules.keepouts??[]).filter(z=>
    z.antenna===true || antenna.test([z.kind,z.role,z.name,z.type].join(' ')))
  for (const p of parts) {
    const ref=p.ref
    const role=text(p.role||graph.roles?.[ref]).toLowerCase()
    const module=p.module??graph.modules?.[ref]
    const footprint=text(p.footprint)||text(p.package)
    const passive=/^(resistor|capacitor|decoupling|bypass|crystal-cap|cap|r|c)$/.test(role)
    if (passive && !claimed.has(ref) && footprint && (text(module)||Number.isFinite(module)) &&
      (text(p.layer)||Number.isFinite(p.layer))) {
      const group=JSON.stringify([String(module),footprint,p.layer])
      if (!groups.has(group)) groups.set(group,[])
      groups.get(group).push(ref)
    }
    const label=[role,p.name,p.value,p.mpn].join(' ')
    const signals=[label,...nets.get(ref)].join(' ')
    if (p.heatSource??/^(regulator|power|driver|mosfet|heater|mcu|processor)$/.test(role))
      intent.heatSources.push(ref)
    if (p.heatSensitive??/^(sensor|temperature-sensor|thermistor)$/.test(role))
      intent.sensors.push(ref)
    if (p.antenna===true || antenna.test(label) || /^ANT\d+$/i.test(ref)) intent.antennas.push(ref)
    // Signal names on a controller or RC network are not user controls.
    if (/^(connector|header|interface|switch|button|testpoint|reset|boot|debug|usb)$/.test(role)) {
      intent.interfaces.push(ref)
      if (reset.test(signals)) intent.reset.push(ref)
      if (boot.test(signals)) intent.boot.push(ref)
      if (debug.test(signals)) intent.debug.push(ref)
    }
  }
  for (const refs of groups.values()) if (refs.length>=2)
    alignmentGroups.push({refs,axis:'x',tolerance:0.1})

  const thermalPairs=[...(rules.thermalPairs??[])]
  const softHeatPairs=[]
  const seen=new Set(thermalPairs.map(p=>key(p.a,p.b)))
  for (const a of intent.heatSources) for (const b of intent.sensors) {
    if (a===b || seen.has(key(a,b))) continue
    seen.add(key(a,b))
    if (positive(rules.minThermalDistance)) thermalPairs.push({a,b,minDistance:rules.minThermalDistance})
    else softHeatPairs.push({a,b})
  }
  for (const pair of rules.softHeatPairs??[]) if (!seen.has(key(pair.a,pair.b))) {
    seen.add(key(pair.a,pair.b))
    softHeatPairs.push(pair)
  }
  return {...rules,alignmentGroups,thermalPairs,softHeatPairs,intent}
}
