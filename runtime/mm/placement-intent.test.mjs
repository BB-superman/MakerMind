import test from 'node:test'
import assert from 'node:assert/strict'
import {placementIntent} from './placement-intent.mjs'
import {placementGraph} from './placement-graph.mjs'

const part=(ref,extra={})=>({ref,module:0,footprint:'0402',layer:1,...extra})

test('same-module same-face RC groups exclude unmatched parts and preserve explicit pitch',()=>{
  const board={parts:[part('R1'),part('R2'),part('R3'),part('C1'),part('C2',{layer:2}),
    part('C3',{module:1}),part('C4',{footprint:'0603'}),part('R4',{footprint:''}),
    part('R5',{footprint:''}),part('D1')]}
  const explicit={refs:['R1','R2'],axis:'y',pitch:2,tolerance:0}
  const rules={alignmentGroups:[explicit],minEdge:1}
  const original=structuredClone({board,rules})
  const result=placementIntent(board,rules)
  assert.deepEqual(result.alignmentGroups,[explicit,{refs:['C1','R3'],axis:'x',tolerance:0.1}])
  assert.equal(result.minEdge,1)
  assert.deepEqual({board,rules},original)
  assert.deepEqual(placementIntent(board,result),result)
})
test('inferred graph module and role work with numeric face zero',()=>{
  const board={parts:[{ref:'B',package:'0805',layer:0},{ref:'A',package:'0805',layer:0}]}
  const graph={roles:{A:'decoupling',B:'resistor'},modules:{A:'control',B:'control'}}
  assert.deepEqual(placementIntent(board,{},graph).alignmentGroups,
    [{refs:['A','B'],axis:'x',tolerance:0.1}])
  assert.deepEqual(placementIntent(board,{}).alignmentGroups,[])
})
test('no invented thermal distances and no double scoring a reverse pair',()=>{
  const board={parts:[{ref:'U1',value:'AP2112'},{ref:'U2',value:'SHT30'},
    {ref:'U3',value:'ESP32',heatSource:false},{ref:'Q1',heatSource:true}]}
  const graph=placementGraph(board)
  const explicit={a:'U2',b:'Q1',minDistance:7}
  for (const minThermalDistance of [undefined,0,-1,NaN]) {
    const r=placementIntent(board,{thermalPairs:[explicit],minThermalDistance},graph)
    assert.deepEqual(r.thermalPairs,[explicit])
    assert.deepEqual(r.softHeatPairs,[{a:'U1',b:'U2'}])
    assert.deepEqual(r.intent.heatSources,['Q1','U1'])
    assert.deepEqual(r.intent.sensors,['U2'])
    assert.deepEqual(placementIntent(board,r,graph),r)
  }
  const r=placementIntent(board,{thermalPairs:[explicit],minThermalDistance:5},graph)
  assert.deepEqual(r.thermalPairs,[explicit,{a:'U1',b:'U2',minDistance:5}])
  assert.deepEqual(r.softHeatPairs,[])
})
test('antenna keepouts retain source geometry; interface roles omit controller and pull-up',()=>{
  const board={parts:[{ref:'U1',value:'STM32'},{ref:'R1'},{ref:'SW1'},{ref:'SW2'},
    {ref:'J1'},{ref:'ANT1'},{ref:'U2',antenna:true},{ref:'SW3',value:'复位'}],
    pads:[['U1','NRST'],['R1','NRST'],['SW1','RESET_N'],['SW2','BOOT0'],
      ['J1','SWDIO'],['U1','SWDIO']].map(([ref,net])=>({ref,net}))}
  const zone={kind:'antenna',x:3,y:8,width:5,height:6,layer:1}
  const rules={keepouts:[zone,{...zone,kind:'screw'}],intent:{version:1}}
  const {intent,keepouts}=placementIntent(board,rules)
  assert.deepEqual(intent.reset,['SW1','SW3'])
  assert.deepEqual(intent.boot,['SW2'])
  assert.deepEqual(intent.debug,['J1'])
  assert.deepEqual(intent.interfaces,['J1','SW1','SW2','SW3'])
  assert.deepEqual(intent.antennas,['ANT1','U2'])
  assert.deepEqual(intent.antennaKeepouts,[zone])
  assert.deepEqual(keepouts,rules.keepouts)
  assert.equal(intent.version,1)
})
test('no implied hard constraints for an empty board or a lone antenna',()=>{
  for (const parts of [[],[{ref:'ANT1'}]]) {
    const r=placementIntent({parts})
    assert.deepEqual(r.alignmentGroups,[])
    assert.deepEqual(r.thermalPairs,[])
    assert.deepEqual(r.softHeatPairs,[])
    assert.deepEqual(r.intent.antennaKeepouts,[])
    assert.equal(r.keepouts,undefined)
  }
})
