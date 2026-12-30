import test from 'node:test'
import assert from 'node:assert/strict'
import {measurePlacement} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-placement.mjs'

const body=(ref,x,y)=>({ref,x,y,width:2,height:2,layer:'top'})
function sample() {
  const board={width:20,height:10,parts:[body('J',4,5),body('U',8,5),body('C',12,5)],
    pads:[{ref:'U',pin:1,x:9,y:5,net:'V'},{ref:'C',pin:2,x:11,y:5,net:'V'}]}
  const rules={minEdge:3,minClearance:2,maxWidth:20,maxHeight:10,maxDensity:0.06,
    maxNeighbors:2,congestionRadius:4,expectedRefs:['J','U','C'],
    locks:[{ref:'J',x:4,y:5,angle:360,layer:'top'}],
    keepouts:[{x:14,y:5,width:2,height:2}],
    thermalPairs:[{a:'U',b:'C',minDistance:2}],
    criticalPairs:[{a:{ref:'U',pin:1},b:{ref:'C',pin:2},maxDistance:2,net:'V'}],
    alignmentGroups:[{refs:['C','J','U'],axis:'x',pitch:4,tolerance:0,angle:0}],
    access:[{ref:'J',side:'left',width:3,depth:3,angle:0}]}
  return {board,rules}
}
test('exact limits, tangent keepout and wraparound orientation pass',()=>{
  const {board,rules}=sample()
  const {metrics,issues,measurements:m}=measurePlacement(board,rules)
  assert.deepEqual(issues,[])
  assert.deepEqual(Object.values(metrics),[100,100,100,100,100])
  assert.equal(m.closest.gap,2)
  assert.equal(m.critical[0].distance,2)
  assert.equal(m.crowding[1].neighbors,2)
})
test('violations retain locations, severity, repair and witnesses',()=>{
  const {board,rules}=sample()
  board.parts.push(body('X',1,5))
  board.parts[0].angle=90
  board.parts[2].x=9
  board.parts[2].y=5.5
  board.pads[1].x=14
  rules.maxNeighbors=1
  rules.maxHeight=9
  rules.keepouts[0].x=8
  const {metrics,issues,measurements}=measurePlacement(board,rules)
  for (const code of ['edge','clearance','keepout','lock','critical_distance','thermal_gap',
    'alignment','pitch','orientation','blocked_access','density','congestion','maxHeight'])
    assert.ok(issues.some(i=>i.code===code),code)
  assert.deepEqual(measurements.access[0].blockers,['X'])
  assert.ok(Object.values(metrics).every(v=>v!==null && v<100))
  for (const i of issues) for (const k of ['code','source','severity','ref','net','layer','at','actual','required','reason','repair'])
    assert.ok(Object.hasOwn(i,k))
})
test('empty, incomplete, unsupported and ambiguous inputs cannot earn scores',()=>{
  const {board,rules}=sample()
  for (const b of [{},{...board,parts:[]},{...board,parts:board.parts.slice(1)},
    {...board,outline:[]},{...board,parts:[...board.parts,board.parts[0]]}]) {
    const r=measurePlacement(b,rules)
    assert.ok(Object.values(r.metrics).every(v=>v===null))
    assert.ok(r.issues.some(i=>i.severity==='unknown'))
  }
  const {space,...withoutRules}=measurePlacement(board).metrics
  assert.ok(Number.isFinite(space))
  assert.ok(Object.values(withoutRules).every(v=>v===null))
  board.pads.push(board.pads[0])
  assert.equal(measurePlacement(board,rules).metrics.placement,null)
})
test('unrelated same-net pads and extra parts cannot hide a distant critical pad',()=>{
  const {board,rules}=sample()
  board.pads[1].x=12
  const score=measurePlacement(board,rules).metrics.placement
  board.pads.push({ref:'X',pin:2,x:9,y:5,net:'V'})
  board.parts.push(body('X',16,5))
  assert.equal(score,50)
  assert.equal(measurePlacement(board,rules).metrics.placement,score)
  board.pads.splice(1,1)
  assert.equal(measurePlacement(board,rules).metrics.placement,null)
})
test('rotated bodies, opposite faces, through holes and zero-clearance overlap',()=>{
  const a={...body('A',5,5),angle:45}, b=body('B',7,5)
  const board={width:10,height:10,parts:[a,b]}
  const run=()=>measurePlacement(board,{minClearance:0,minEdge:0})
  assert.equal(run().metrics.placement,0)
  b.layer='bottom'
  assert.equal(run().metrics.placement,100)
  b.throughHole=true
  assert.equal(run().metrics.placement,0)
  b.x=8
  assert.ok(Math.abs(run().measurements.closest.gap-(2-Math.SQRT2))<1e-8)
})
test('numeric faces, rotated area clipped across quadrants and no density target',()=>{
  const board={width:10,height:10,parts:[{...body('A',5,5),angle:45,layer:0},
    {...body('B',5,5),layer:1}]}
  const rules={minEdge:0,minClearance:0}
  const {metrics,measurements:m,issues}=measurePlacement(board,rules)
  assert.deepEqual(issues,[])
  assert.equal(metrics.space,100)
  assert.deepEqual(m.density,[{layer:0,ratio:0.04},{layer:1,ratio:0.04}])
  for (const q of m.whitespace) {
    assert.ok(q.occupied.every(v=>Math.abs(v-1)<1e-8))
    assert.ok(q.free.every(v=>Math.abs(v-24)<1e-8))
  }
  board.parts[0].x=board.parts[0].y=2
  assert.equal(measurePlacement(board,rules).metrics.space,0)
})
test('module span uses farthest pair across faces, without unrelated components',()=>{
  const {board,rules}=sample()
  board.parts[0].module='input'
  board.parts[1].module=board.parts[2].module=0
  board.parts[2].layer=2
  rules.maxModuleSpan=4
  const measured=measurePlacement(board,rules)
  assert.deepEqual(measured.measurements.modules,[{module:0,count:2,a:'U',b:'C',span:4}])
  assert.equal(measured.metrics.placement,100)
  rules.maxModuleSpan=3
  assert.ok(measurePlacement(board,rules).issues.some(i=>i.code==='module_span'))
  delete board.parts[2].module
  assert.equal(measurePlacement(board,rules).metrics.placement,null)
})
test('board expansion cannot dilute density to evade hard limits',()=>{
  for (const axis of ['width','height']) {
    const {board,rules}=sample()
    board[axis]*=10
    const r=measurePlacement(board,rules)
    assert.ok(r.measurements.density[0].ratio<rules.maxDensity)
    assert.equal(r.metrics.space,0)
    assert.ok(r.issues.some(i=>i.code===(axis==='width'?'maxWidth':'maxHeight') && i.severity==='hard'))
  }
})

function labeled() {
  const {board,rules}=sample()
  for (const p of board.parts) {
    p.layer=0
    p.courtyard={width:3,height:3}
  }
  rules.locks[0].layer=0
  board.silkscreen=[{ref:'U',layer:0,x:8,y:2.5,width:2,height:1,angle:360}]
  rules.silkscreen={angles:[0,90],clearance:0.5,refs:['U']}
  rules.thermalVias=[{ref:'U',net:'GND',radius:1,minCount:2}]
  board.vias=[{x:8,y:5,net:'GND'},{x:9,y:5,net:'GND'}]
  return {board,rules}
}
test('label at exact clearance and via on radius boundary count',()=>{
  const {board,rules}=labeled()
  const r=measurePlacement(board,rules)
  assert.deepEqual(r.issues,[])
  assert.equal(r.measurements.silkscreen[0].gap,0.5)
  assert.equal(r.measurements.thermalVias[0].count,2)
  assert.equal(r.metrics.visual,100)
  assert.equal(r.metrics.thermal,100)
})
test('silkscreen tests neighboring courtyards, orientation, face and board boundary',()=>{
  const {board,rules}=labeled()
  const t=board.silkscreen[0]
  Object.assign(t,{angle:180,x:4,y:3.5})
  const r=measurePlacement(board,rules)
  assert.equal(r.metrics.visual,0)
  assert.equal(r.measurements.silkscreen[0].nearest,'J')
  assert.ok(r.issues.some(i=>i.code==='silkscreen_angle'))
  assert.ok(r.issues.some(i=>i.code==='silkscreen_courtyard' && i.severity==='hard'))
  board.parts[0].layer=1
  assert.ok(!measurePlacement(board,rules).issues.some(i=>i.code==='silkscreen_courtyard'))
  t.y=0
  assert.ok(measurePlacement(board,rules).issues.some(i=>i.code==='silkscreen_edge'))
})
test('omitted labels, duplicate labels, wrong faces and undersized courtyards leave visual unknown',()=>{
  for (const mutate of [b=>delete b.silkscreen,b=>b.silkscreen.pop(),
    b=>b.silkscreen.push(b.silkscreen[0]),b=>b.silkscreen[0].layer=1,
    b=>delete b.silkscreen[0].angle,b=>delete b.parts[1].courtyard,b=>b.parts[1].courtyard.width=1]) {
    const {board,rules}=labeled()
    mutate(board)
    assert.equal(measurePlacement(board,rules).metrics.visual,null)
  }
})
test('duplicate, distant and wrong-net vias cannot raise count; absent or conflicting data stays unknown',()=>{
  const {board,rules}=labeled()
  board.vias=[board.vias[0],board.vias[0],{x:9.01,y:5,net:'GND'},{x:8.1,y:5,net:'V'}]
  const r=measurePlacement(board,rules)
  assert.equal(r.measurements.thermalVias[0].count,1)
  assert.equal(r.metrics.thermal,50)
  assert.ok(r.issues.some(i=>i.code==='thermal_via_count' && i.net==='GND'))
  board.vias.push({x:8,y:5,net:'V'})
  assert.equal(measurePlacement(board,rules).metrics.thermal,null)
  board.vias=[]
  assert.equal(measurePlacement(board,rules).metrics.thermal,0)
  delete board.vias
  assert.equal(measurePlacement(board,rules).metrics.thermal,null)
})
