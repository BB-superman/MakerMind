import test from 'node:test'
import assert from 'node:assert/strict'
import {buildComponentRelations as build} from './component-relations.mjs'

function fixture(netlist) {
  return {
    parts:Object.entries(netlist).map(([ref,[value]])=>({ref,value})),
    pads:Object.entries(netlist).flatMap(([ref,[,...nets]])=>nets.map((net,i)=>({ref,pin:i+1,net})))
  }
}
const shared=()=>fixture({U1:['ESP32','3V3'],U2:['SHT30','3V3'],C1:['100 nF','3V3','GND']})
const pair=(ref,evidence)=>({a:{ref:'C1',pin:1},b:{ref,pin:1},net:'3V3',evidence})

test('same rail distinguishes bypass and bulk without consulting geometry',()=>{
  const b=fixture({U1:['AP2112','VOUT'],C1:['100nF','VOUT','GND'],C2:['10 μF','VOUT','GND'],C3:['1uF','VOUT','GND']})
  const g=build(b)
  assert.deepEqual(g.services.map(s=>s.kind),['decoupling','bulk','filter'])
  assert.ok(g.services.every(s=>s.host.ref==='U1'&&s.source==='netlist'&&s.capacitanceF>0))
  b.parts.reverse().forEach((p,i)=>Object.assign(p,{x:1000*i,y:i}))
  assert.deepEqual(build(b),g)
})
test('shared rail needs unique module, datasheet or reference evidence',()=>{
  const b=shared()
  assert.deepEqual(build(b).services,[])
  assert.equal(build(b).unresolved[0].reason,'ambiguous-host')
  for (const source of ['datasheet','reference']) {
    const g=build(b,{[source+'Pairs']:[{...pair('U2','section 4'),capacitanceF:1e-7}]})
    assert.deepEqual(g.unresolved,[])
    assert.equal(g.services[0].source,source)
    assert.equal(g.services[0].host.ref,'U2')
    assert.equal(g.services[0].part.ref,'C1')
    assert.equal(g.modules.C1,'U2')
  }
  b.parts[0].module=b.parts[2].module=0
  assert.equal(build(b).services[0].host.ref,'U1')
})
test('invalid or conflicting sources cannot choose a host on a shared rail',()=>{
  const b=shared()
  for (const p of [pair('U2',''),{...pair('U2','table 5'),net:'VDD'},{...pair('U2','table 5'),capacitanceF:1e-5}]) {
    const g=build(b,{datasheetPairs:[p]})
    assert.equal(g.services.length,0)
    assert.equal(g.unresolved[0].reason,'invalid-datasheet')
  }
  const g=build(b,{datasheetPairs:[pair('U1','manual')],referencePairs:[pair('U2','reference')]})
  assert.equal(g.services.length,0)
  assert.equal(g.unresolved[0].reason,'conflicting-evidence')
  b.parts[2].module=b.parts[0].module='logic'
  const assigned=build(b,{datasheetPairs:[pair('U1','manual')],referencePairs:[pair('U2','reference')]})
  assert.deepEqual(assigned.edges,[])
  assert.deepEqual(assigned.services,[])
  assert.equal(b.pads.length,4)
})
test('multiple host pins need a pin declaration, preserving original order',()=>{
  const b=fixture({U1:['ESP32','3V3','3V3'],C1:['100nF','3V3','GND']})
  assert.equal(build(b).unresolved[0].reason,'ambiguous-pin')
  const s=build(b,{criticalPairs:[{...pair('U1'),b:{ref:'U1',pin:2}}]}).services[0]
  assert.equal(s.host.pin,2)
  assert.equal(s.source,'critical')
  assert.equal(s.a.ref,'C1')
})
test('EN resistor and capacitor bind the reset pin, CC resistors bind distinct USB pins',()=>{
  const b=fixture({U1:['ESP32','EN','3V3'],C1:['1uF','EN','GND'],R1:['10k','EN','3V3'],
    J1:['USB Type-C','CC1','CC2'],R2:['5.1k','CC1','GND'],R3:['5.1k','CC2','GND']})
  const g=build(b)
  assert.deepEqual(g.unresolved,[])
  assert.deepEqual(Object.fromEntries(g.services.map(s=>[s.part.ref,[s.kind,s.host.ref,s.host.pin]])),
    {C1:['enable','U1',1],R1:['enable','U1',1],R2:['cc','J1',1],R3:['cc','J1',2]})
})
test('both crystal leads and load capacitors remain distinct',()=>{
  const b=fixture({U1:['STM32','OSC_IN','OSC_OUT'],Y1:['8MHz','OSC_IN','OSC_OUT'],
    C1:['12pF','OSC_IN','GND'],C2:['12pF','OSC_OUT','GND']})
  const g=build(b)
  assert.deepEqual(g.unresolved,[])
  assert.deepEqual(g.services.map(s=>s.kind).sort(),['crystal','crystal','crystal-load','crystal-load'])
})
