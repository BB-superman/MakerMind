import test from 'node:test'
import assert from 'node:assert/strict'
import {planMechanicalIntent as plan} from './mechanical-intent.mjs'

const codes=r=>r.unresolved.map(u=>u.code)
const hole={ref:'MH7',x:6,y:4,drill:3.1,plated:false}
const port={ref:'X2',side:'left',angle:180,width:7,depth:2}
test('mounting holes shared by board and rules retain NPTH, with no inferred pillar diameter',()=>{
  const board={holes:[hole]}
  const rules={mountingHoles:[hole]}
  const r=plan(board,rules)
  assert.deepEqual(codes(r),['mount-clearance'])
  assert.deepEqual(r.keepouts,[])
  assert.deepEqual(r.mountingHoles,[hole])
  const s=plan(board,{...rules,mountClearanceDiameterMm:6})
  assert.deepEqual(s.keepouts,[{ref:'MH7',kind:'standoff',x:6,y:4,width:6,height:6,angle:0}])
  assert.deepEqual(s.unresolved,[])
  assert.deepEqual(s.copperKeepouts,[])
  assert.deepEqual(plan(board,s),s)
})
test('contradictory holes and offset screw keepouts remain unresolved',()=>{
  const r=plan({holes:[hole]},{mountingHoles:[{...hole,plated:true}],
    keepouts:[{ref:hole.ref,kind:'standoff',x:4,y:4,width:7,height:7}]})
  assert.deepEqual(codes(r),['mount-conflict','mount-clearance-conflict'])
})
test('unlocked mounting part location is not a mechanical datum',()=>{
  const p={...hole,role:'mounting'}
  const r=plan({parts:[p]},{mountClearanceDiameterMm:7})
  assert.deepEqual(codes(r),['mount-position'])
  assert.deepEqual(r.keepouts,[])
})
test('external roles distinguish control envelope, port corridor, ordinary locked part',()=>{
  const board={parts:[{ref:'X2'},{ref:'A',operationArea:{width:3,height:6}},{ref:'Q1'}]}
  const rules={locks:[{ref:'Q1',x:1,y:1}],access:[port]}
  const original=structuredClone({board,rules})
  const relations={roles:{A:'button',X2:'connector'}}
  const r=plan(board,rules,relations)
  assert.deepEqual(r.anchors.map(a=>a.kind),['control','locked','connector'])
  assert.deepEqual(r.anchors[0].operationArea,board.parts[1].operationArea)
  assert.deepEqual(r.anchors[2].access,[port])
  assert.deepEqual(r.keepouts,[])
  assert.deepEqual(r.unresolved,[])
  assert.deepEqual({board,rules},original)
  assert.deepEqual(plan({parts:board.parts.toReversed()},rules,relations),r)
})
test('controller signals do not create buttons and conflicting locks cannot change plug orientation',()=>{
  const board={parts:[{ref:'U1'},{ref:'X2',role:'usb'},{ref:'SW8'}],pads:[{ref:'U1',net:'RESET'}]}
  const r=plan(board,{locks:[{ref:'X2',x:0,y:3,angle:90}],access:[port]})
  assert.deepEqual(codes(r),['operation-area','access-lock'])
  assert.equal(r.anchors.length,2)
  assert.equal(r.anchors[1].lock.angle,90)
})
test('antenna keepouts need an associated owner, copper and body are distinct',()=>{
  const zone={kind:'antenna',owner:'RFA',x:7,y:8,width:6,height:8}
  const copper={owner:'RFA',outer:[[4,4],[10,4],[10,12],[4,12]],layers:[1,2]}
  const r=plan({parts:[{ref:'RFA',antenna:true},{ref:'ANT4'}]},
    {keepouts:[zone],copperKeepouts:[copper]})
  assert.deepEqual(codes(r),['antenna-zone','antenna-copper'])
  assert.ok(r.unresolved.every(u=>u.ref==='ANT4'))
  assert.deepEqual(r.anchors[1].zones,[zone])
})
test('edge ports and vertical headers need different mechanical data',()=>{
  const board={parts:[{ref:'J8'},{ref:'P1',matingDirection:'vertical'}]}
  assert.deepEqual(codes(plan(board)),['insertion','insertion-height'])
  assert.deepEqual(plan({}).anchors,[])
})
