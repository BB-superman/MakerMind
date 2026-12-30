import test from 'node:test'
import assert from 'node:assert/strict'
import {placementGraph} from './placement-graph.mjs'

function fixture(values,netlist) {
  const parts=Object.entries(values).map(([ref,v])=>({ref,...(typeof v==='string'?{value:v}:v)}))
  const pads=Object.entries(netlist).flatMap(([ref,nets])=>nets.map((net,i)=>({ref,pin:i+1,net})))
  return {parts,pads}
}

test('crystal, load capacitors and supply bypass target the actual host pins',()=>{
  const b=fixture({U1:'STM32',Y1:'8MHz',C1:'12pF',C2:'12pF',C3:'100nF',J1:'header'},
    {U1:['VDD','GND','OSC_IN','OSC_OUT'],Y1:['OSC_IN','OSC_OUT'],
      C1:['OSC_IN','GND'],C2:['OSC_OUT','GND'],C3:['VDD','GND'],J1:['VDD','GND']})
  const g=placementGraph(b)
  assert.deepEqual(g.roles,{U1:'mcu',Y1:'crystal',C1:'crystal-cap',C2:'crystal-cap',C3:'decoupling',J1:'connector'})
  assert.equal(g.services.length,5)
  for (const {a,b:target,net,weight} of g.services) {
    assert.equal(a.ref,'U1')
    assert.equal(g.modules[target.ref],'U1')
    assert.ok(weight>1)
    for (const t of [a,target]) assert.ok(b.pads.some(p=>p.ref===t.ref && p.pin===t.pin && p.net===net))
  }
  assert.equal(g.modules.J1,'J1')
  assert.ok(g.edges.every(e=>e.net!=='GND' && e.a!==e.b))
  assert.deepEqual(placementGraph({parts:b.parts.reverse(),pads:b.pads.reverse()}),g)
})
test('shared rails do not merge independent chips, ambiguity survives coordinates',()=>{
  const b=fixture({U1:'ESP32',U2:'SHT30',C1:'100nF',C2:'100nF'},
    Object.fromEntries(['U1','U2','C1','C2'].map(r=>[r,['+3V3','AGND']])))
  const g=placementGraph(b)
  assert.deepEqual(g.edges,[])
  assert.deepEqual(g.services,[])
  assert.equal(g.roles.U2,'sensor')
  assert.notEqual(g.modules.U1,g.modules.U2)
  assert.equal(g.modules.C1,'C1')
  b.parts.forEach((p,i)=>{p.x=i; p.y=i})
  assert.deepEqual(placementGraph(b),g)
})
test('explicit role, module zero and declared critical pair override inference',()=>{
  const b=fixture({U1:{role:'driver',module:0},U2:{module:'logic'},C1:{module:0,role:'bypass'},C2:'1uF'},
    Object.fromEntries(['U1','U2','C1','C2'].map(r=>[r,['rail','return']])))
  const rules={supplies:[{net:'rail',returnNet:'return'}],
    criticalPairs:[{a:{ref:'C2',pin:'1'},b:{ref:'U2',pin:1},net:'rail'}]}
  const g=placementGraph(b,rules)
  assert.equal(g.roles.C1,'bypass')
  assert.deepEqual(g.modules,{U1:'0',U2:'logic',C1:'0',C2:'logic'})
  assert.equal(g.services.length,2)
  assert.equal(g.services[0].weight,16)
  assert.equal(g.edges.length,2)
})
test('multiple supply pins require a declared pin; duplicate and invalid pins do not invent services',()=>{
  const b=fixture({U1:'chip',C1:'1uF'},{U1:['VCC','VCC','GND'],C1:['VCC','GND']})
  assert.deepEqual(placementGraph(b).services,[])
  const pair={a:{ref:'U1',pin:2},b:{ref:'C1',pin:1},net:'VCC'}
  const run=()=>placementGraph(b,{criticalPairs:[pair]}).services
  assert.equal(run().length,1)
  pair.net='GND'
  assert.deepEqual(run(),[])
  pair.net='VCC'
  b.pads.push({...b.pads[1]})
  assert.deepEqual(run(),[])
})
test('signal neighbors inherit direct host module, cross-module ties remain separate',()=>{
  const b=fixture({U1:'AP2112',U2:'OLED',R1:'10k',R2:'22R',D1:'LED'},
    {U1:['EN','CTRL'],U2:['CTRL'],R1:['EN','GND'],R2:['CTRL','VCC'],D1:['NC','GND']})
  const g=placementGraph(b)
  assert.equal(g.roles.U1,'regulator')
  assert.equal(g.roles.U2,'display')
  assert.equal(g.roles.D1,'led')
  assert.equal(g.modules.R1,'U1')
  assert.equal(g.modules.R2,'R2')
  assert.notEqual(g.modules.U1,g.modules.U2)
})
test('large buses have linear edge count, declared planes and custom rails never form cliques',()=>{
  const parts=Array.from({length:300},(_,i)=>({ref:'R'+i}))
  const pads=parts.flatMap(({ref})=>['BUS','custom','shield','rail','NC'].map((net,i)=>({ref,net,pin:i})))
  const g=placementGraph({parts,pads},{planes:{shield:{}},powerNets:['rail'],groundNets:['custom']})
  assert.equal(g.edges.length,299)
  assert.ok(g.edges.every(e=>e.net==='BUS' && e.weight<1))
  assert.equal(new Set(Object.values(g.modules)).size,300)
})
test('empty board and duplicate identities are explicit',()=>{
  assert.deepEqual(placementGraph({}),{roles:{},modules:{},edges:[],services:[]})
  assert.throws(()=>placementGraph({parts:[{ref:'R1'},{ref:'R1'}]}),/duplicate/)
})
