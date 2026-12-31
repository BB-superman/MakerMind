import test from 'node:test'
import assert from 'node:assert/strict'
import {planCriticalLoops} from './loop-intent.mjs'

function fixture(){
  return {parts:[{ref:'U1'},{ref:'C1'}],pads:[
    {ref:'U1',pin:1,net:'VDD'},{ref:'U1',pin:2,net:'GND'},
    {ref:'C1',pin:1,net:'VDD'},{ref:'C1',pin:2,net:'GND'}]}
}
test('service binds actual pins and never assumes plane connectivity',()=>{
  const b=fixture(),rules={planes:{GND:[1,2]}}
  const plan=planCriticalLoops(b,rules)
  assert.deepEqual(plan.unresolved,[])
  assert.equal(plan.loops.length,2)
  const d=plan.loops.find(x=>x.kind==='decoupling')
  assert.deepEqual(d.host,{ref:'U1',pin:1})
  assert.deepEqual(d.capacitor,{ref:'C1',pin:1})
  assert.equal(d.returnPins.length,2)
  assert.ok(plan.loops.every(x=>x.verified===false))
  assert.deepEqual(planCriticalLoops({...b,pads:b.pads.toReversed()},rules),plan)
})
test('ambiguous service left open until a critical pair binds the correct pin',()=>{
  const b=fixture()
  b.pads.push({ref:'U1',pin:3,net:'VDD'})
  assert.equal(planCriticalLoops(b).unresolved[0].code,'service_unknown')
  const pair={a:{ref:'C1',pin:1},b:{ref:'U1',pin:3},maxDistance:1.4}
  const p=planCriticalLoops(b,{criticalPairs:[pair]})
  assert.equal(p.loops.find(x=>x.kind==='decoupling').host.pin,3)
  assert.equal(p.loops.find(x=>x.kind==='decoupling').maxDistance,1.4)
  assert.deepEqual(p.unresolved,[])
})
test('split analog and digital grounds cannot be silently bridged',()=>{
  const b=fixture()
  b.pads[3].net='AGND'
  const p=planCriticalLoops(b)
  assert.ok(p.unresolved.some(x=>x.code==='return_net_unknown'))
  const declared=planCriticalLoops(b,{supplies:[{net:'VDD',returnNet:'AGND'}]})
  assert.ok(declared.unresolved.some(x=>x.code==='return_pin_missing'))
})
test('explicit filter on reset is not classified as a supply',()=>{
  const b=fixture()
  for(const pad of b.pads)if(pad.net==='VDD')pad.net='EN'
  const p=planCriticalLoops(b,{criticalPairs:[{kind:'filter',a:b.pads[0],b:b.pads[2]}]})
  assert.deepEqual(p.loops.map(x=>x.kind),['filter'])
  assert.equal(p.loops[0].returnNet,'GND')
})
test('stale relation and missing supply evidence are surfaced',()=>{
  const b=fixture()
  const stale={roles:{C1:'capacitor'},services:[{net:'VDD',a:b.pads[2],b:{ref:'U1',pin:9}}]}
  const p=planCriticalLoops(b,{supplies:[{net:'BAT',returnNet:'GND'}]},stale)
  assert.ok(p.unresolved.some(x=>x.code==='power_pin_missing'))
  assert.ok(p.unresolved.some(x=>x.code==='service_pin_unknown'))
  assert.ok(!p.loops.some(x=>x.kind==='decoupling'))
})
test('a stale explicit pin never falls back to a different inferred host pin',()=>{
  const b=fixture()
  const p=planCriticalLoops(b,{criticalPairs:[{a:{ref:'C1',pin:1},b:{ref:'U1',pin:99}}]})
  assert.ok(p.unresolved.some(x=>x.code==='service_pin_unknown'))
  assert.deepEqual(p.loops.map(x=>x.kind),['supply'])
})
