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


// Each audit case receives a fresh fixture. A violation may affect other
// dimensions too, so require the exact diagnostic, not just any low score.
function audit(key,code,kind,mutate) {
  const {board:b,rules:r}=labeled()
  mutate(b,r,...b.parts)
  const {issues,metrics}=measurePlacement(b,r)
  if (kind==='missing') {
    assert.equal(metrics[key],null)
    if (key==='space' && (code===null || code==='maxWidth' || code==='maxHeight')) {
      assert.ok(issues.some(i=>i.severity==='unknown' && i.code==='missing_rectangular_outline'))
    } else {
      assert.ok(issues.some(i=>i.severity==='unknown' && i.source.endsWith('/'+key)))
    }
  } else if (kind==='normal'||kind==='boundary') {
    assert.equal(metrics[key],100)
    assert.ok(!issues.some(i=>i.code===code))
  } else {
    if (code!==null) assert.ok(issues.some(i=>i.code===code),code)
    if (code==='missing_expected_ref') assert.equal(metrics[key],null)
    else assert.ok(Number.isFinite(metrics[key]) && metrics[key]<100)
  }
}
test('placement edge normal',()=>audit('placement','edge','normal',(b,r,j,u,c)=>{r.minEdge=2}))
test('placement edge violation',()=>audit('placement','edge','violation',(b,r,j,u,c)=>{j.x=3}))
test('placement edge boundary',()=>audit('placement','edge','boundary',(b,r,j,u,c)=>{}))
test('placement edge missing',()=>audit('placement','edge','missing',(b,r,j,u,c)=>{b.width=undefined}))
test('placement edge gaming',()=>audit('placement','edge','gaming',(b,r,j,u,c)=>{j.width=3}))
test('placement clearance normal',()=>audit('placement','clearance','normal',(b,r,j,u,c)=>{r.minClearance=1}))
test('placement clearance violation',()=>audit('placement','clearance','violation',(b,r,j,u,c)=>{c.x=11}))
test('placement clearance boundary',()=>audit('placement','clearance','boundary',(b,r,j,u,c)=>{}))
test('placement clearance missing',()=>audit('placement','clearance','missing',(b,r,j,u,c)=>{delete r.minClearance}))
test('placement clearance gaming',()=>audit('placement','clearance','gaming',(b,r,j,u,c)=>{c.layer=1; c.throughHole=true; c.x=11}))
test('placement lock normal',()=>audit('placement','lock','normal',(b,r,j,u,c)=>{r.locks[0].angle=0}))
test('placement lock violation',()=>audit('placement','lock','violation',(b,r,j,u,c)=>{j.y=4}))
test('placement lock boundary',()=>audit('placement','lock','boundary',(b,r,j,u,c)=>{}))
test('placement lock missing',()=>audit('placement','lock','missing',(b,r,j,u,c)=>{delete r.locks[0].angle}))
test('placement lock gaming',()=>audit('placement','lock','gaming',(b,r,j,u,c)=>{j.layer=1}))
test('placement keepout normal',()=>audit('placement','keepout','normal',(b,r,j,u,c)=>{r.keepouts[0].x=15}))
test('placement keepout violation',()=>audit('placement','keepout','violation',(b,r,j,u,c)=>{r.keepouts[0].x=13}))
test('placement keepout boundary',()=>audit('placement','keepout','boundary',(b,r,j,u,c)=>{}))
test('placement keepout missing',()=>audit('placement','keepout','missing',(b,r,j,u,c)=>{delete r.keepouts[0].height}))
test('placement keepout gaming',()=>audit('placement','keepout','gaming',(b,r,j,u,c)=>{r.keepouts[0].layer=1; c.throughHole=true; c.x=13}))
test('placement module_span normal',()=>audit('placement','module_span','normal',(b,r,j,u,c)=>{r.maxModuleSpan=8; b.parts.forEach(p=>p.module=0); r.maxModuleSpan=10}))
test('placement module_span violation',()=>audit('placement','module_span','violation',(b,r,j,u,c)=>{r.maxModuleSpan=8; b.parts.forEach(p=>p.module=0); r.maxModuleSpan=7}))
test('placement module_span boundary',()=>audit('placement','module_span','boundary',(b,r,j,u,c)=>{r.maxModuleSpan=8; b.parts.forEach(p=>p.module=0)}))
test('placement module_span missing',()=>audit('placement','module_span','missing',(b,r,j,u,c)=>{r.maxModuleSpan=8; b.parts.forEach(p=>p.module=0); delete u.module}))
test('placement module_span gaming',()=>audit('placement','module_span','gaming',(b,r,j,u,c)=>{r.maxModuleSpan=8; b.parts.forEach(p=>p.module=0); c.layer=1; c.x=13}))
test('placement critical_distance normal',()=>audit('placement','critical_distance','normal',(b,r,j,u,c)=>{r.criticalPairs[0].maxDistance=3}))
test('placement critical_distance violation',()=>audit('placement','critical_distance','violation',(b,r,j,u,c)=>{b.pads[1].x=12}))
test('placement critical_distance boundary',()=>audit('placement','critical_distance','boundary',(b,r,j,u,c)=>{}))
test('placement critical_distance missing',()=>audit('placement','critical_distance','missing',(b,r,j,u,c)=>{b.pads.pop()}))
test('placement critical_distance gaming',()=>audit('placement','critical_distance','gaming',(b,r,j,u,c)=>{b.pads[1].x=12; b.pads.push({ref:'J',pin:2,x:9,y:5,net:'V'})}))
test('placement thermal_gap normal',()=>audit('thermal','thermal_gap','normal',(b,r,j,u,c)=>{r.thermalPairs[0].minDistance=1}))
test('placement thermal_gap violation',()=>audit('thermal','thermal_gap','violation',(b,r,j,u,c)=>{c.x=11}))
test('placement thermal_gap boundary',()=>audit('thermal','thermal_gap','boundary',(b,r,j,u,c)=>{}))
test('placement thermal_gap missing',()=>audit('thermal','thermal_gap','missing',(b,r,j,u,c)=>{delete r.thermalPairs[0].b}))
test('placement thermal_gap gaming',()=>audit('thermal','thermal_gap','gaming',(b,r,j,u,c)=>{c.layer=1; c.x=11}))
test('placement thermal_via_count normal',()=>audit('thermal','thermal_via_count','normal',(b,r,j,u,c)=>{r.thermalVias[0].minCount=1}))
test('placement thermal_via_count violation',()=>audit('thermal','thermal_via_count','violation',(b,r,j,u,c)=>{b.vias=[]}))
test('placement thermal_via_count boundary',()=>audit('thermal','thermal_via_count','boundary',(b,r,j,u,c)=>{}))
test('placement thermal_via_count missing',()=>audit('thermal','thermal_via_count','missing',(b,r,j,u,c)=>{delete b.vias}))
test('placement thermal_via_count gaming',()=>audit('thermal','thermal_via_count','gaming',(b,r,j,u,c)=>{b.vias[1]={...b.vias[0]}}))
test('placement density normal',()=>audit('space','density','normal',(b,r,j,u,c)=>{r.maxDensity=0.1}))
test('placement density violation',()=>audit('space','density','violation',(b,r,j,u,c)=>{r.maxDensity=0.05}))
test('placement density boundary',()=>audit('space','density','boundary',(b,r,j,u,c)=>{}))
test('placement density missing',()=>audit('space','density','missing',(b,r,j,u,c)=>{r.maxDensity=NaN}))
test('placement density gaming',()=>audit('space','density','gaming',(b,r,j,u,c)=>{r.maxDensity=0.05; c.layer=1; c.throughHole=true}))
test('placement congestion normal',()=>audit('space','congestion','normal',(b,r,j,u,c)=>{r.maxNeighbors=3}))
test('placement congestion violation',()=>audit('space','congestion','violation',(b,r,j,u,c)=>{r.maxNeighbors=1}))
test('placement congestion boundary',()=>audit('space','congestion','boundary',(b,r,j,u,c)=>{}))
test('placement congestion missing',()=>audit('space','congestion','missing',(b,r,j,u,c)=>{delete r.congestionRadius}))
test('placement congestion gaming',()=>audit('space','congestion','gaming',(b,r,j,u,c)=>{c.layer=1; c.throughHole=true; r.maxNeighbors=1}))
test('placement maxWidth normal',()=>audit('space','maxWidth','normal',(b,r,j,u,c)=>{r.maxWidth=21}))
test('placement maxWidth violation',()=>audit('space','maxWidth','violation',(b,r,j,u,c)=>{b.width=21}))
test('placement maxWidth boundary',()=>audit('space','maxWidth','boundary',(b,r,j,u,c)=>{}))
test('placement maxWidth missing',()=>audit('space','maxWidth','missing',(b,r,j,u,c)=>{delete b.width}))
test('placement maxWidth gaming',()=>audit('space','maxWidth','gaming',(b,r,j,u,c)=>{b.width=200}))
test('placement maxHeight normal',()=>audit('space','maxHeight','normal',(b,r,j,u,c)=>{r.maxHeight=11}))
test('placement maxHeight violation',()=>audit('space','maxHeight','violation',(b,r,j,u,c)=>{b.height=11}))
test('placement maxHeight boundary',()=>audit('space','maxHeight','boundary',(b,r,j,u,c)=>{}))
test('placement maxHeight missing',()=>audit('space','maxHeight','missing',(b,r,j,u,c)=>{delete b.height}))
test('placement maxHeight gaming',()=>audit('space','maxHeight','gaming',(b,r,j,u,c)=>{b.height=100}))
test('placement alignment normal',()=>audit('visual','alignment','normal',(b,r,j,u,c)=>{r.alignmentGroups[0].tolerance=1}))
test('placement alignment violation',()=>audit('visual','alignment','violation',(b,r,j,u,c)=>{c.y=6}))
test('placement alignment boundary',()=>audit('visual','alignment','boundary',(b,r,j,u,c)=>{}))
test('placement alignment missing',()=>audit('visual','alignment','missing',(b,r,j,u,c)=>{delete r.alignmentGroups[0].axis}))
test('placement alignment gaming',()=>audit('visual','alignment','gaming',(b,r,j,u,c)=>{c.y=6; delete c.group}))
test('placement pitch normal',()=>audit('visual','pitch','normal',(b,r,j,u,c)=>{r.alignmentGroups[0].tolerance=1}))
test('placement pitch violation',()=>audit('visual','pitch','violation',(b,r,j,u,c)=>{c.x=13}))
test('placement pitch boundary',()=>audit('visual','pitch','boundary',(b,r,j,u,c)=>{}))
test('placement pitch missing',()=>audit('visual','pitch','missing',(b,r,j,u,c)=>{r.alignmentGroups[0].pitch=NaN}))
test('placement pitch gaming',()=>audit('visual','pitch','gaming',(b,r,j,u,c)=>{u.x=9}))
test('placement angle normal',()=>audit('visual','angle','normal',(b,r,j,u,c)=>{r.alignmentGroups[0].angle=360}))
test('placement angle violation',()=>audit('visual','angle','violation',(b,r,j,u,c)=>{c.angle=90}))
test('placement angle boundary',()=>audit('visual','angle','boundary',(b,r,j,u,c)=>{}))
test('placement angle missing',()=>audit('visual','angle','missing',(b,r,j,u,c)=>{r.alignmentGroups[0].angle=NaN}))
test('placement angle gaming',()=>audit('visual','angle','gaming',(b,r,j,u,c)=>{c.angle=450}))
test('placement silkscreen_angle normal',()=>audit('visual','silkscreen_angle','normal',(b,r,j,u,c)=>{b.silkscreen[0].angle=0}))
test('placement silkscreen_angle violation',()=>audit('visual','silkscreen_angle','violation',(b,r,j,u,c)=>{b.silkscreen[0].angle=180}))
test('placement silkscreen_angle boundary',()=>audit('visual','silkscreen_angle','boundary',(b,r,j,u,c)=>{}))
test('placement silkscreen_angle missing',()=>audit('visual','silkscreen_angle','missing',(b,r,j,u,c)=>{delete b.silkscreen[0].angle}))
test('placement silkscreen_angle gaming',()=>audit('visual','silkscreen_angle','gaming',(b,r,j,u,c)=>{b.silkscreen[0].angle=540}))
test('placement silkscreen_courtyard normal',()=>audit('visual','silkscreen_courtyard','normal',(b,r,j,u,c)=>{b.silkscreen[0].y=2}))
test('placement silkscreen_courtyard violation',()=>audit('visual','silkscreen_courtyard','violation',(b,r,j,u,c)=>{b.silkscreen[0].y=3}))
test('placement silkscreen_courtyard boundary',()=>audit('visual','silkscreen_courtyard','boundary',(b,r,j,u,c)=>{}))
test('placement silkscreen_courtyard missing',()=>audit('visual','silkscreen_courtyard','missing',(b,r,j,u,c)=>{delete u.courtyard}))
test('placement silkscreen_courtyard gaming',()=>audit('visual','silkscreen_courtyard','gaming',(b,r,j,u,c)=>{b.silkscreen[0].x=4; b.silkscreen[0].y=3}))
test('placement silkscreen_edge normal',()=>audit('visual','silkscreen_edge','normal',(b,r,j,u,c)=>{b.silkscreen[0].y=0.5; b.silkscreen[0].y=1}))
test('placement silkscreen_edge violation',()=>audit('visual','silkscreen_edge','violation',(b,r,j,u,c)=>{b.silkscreen[0].y=0.5; b.silkscreen[0].y=0}))
test('placement silkscreen_edge boundary',()=>audit('visual','silkscreen_edge','boundary',(b,r,j,u,c)=>{b.silkscreen[0].y=0.5}))
test('placement silkscreen_edge missing',()=>audit('visual','silkscreen_edge','missing',(b,r,j,u,c)=>{b.silkscreen[0].y=0.5; delete b.silkscreen[0].width}))
test('placement silkscreen_edge gaming',()=>audit('visual','silkscreen_edge','gaming',(b,r,j,u,c)=>{b.silkscreen[0].y=0.5; b.silkscreen[0].angle=90}))
test('placement orientation normal',()=>audit('maintenance','orientation','normal',(b,r,j,u,c)=>{j.angle=360}))
test('placement orientation violation',()=>audit('maintenance','orientation','violation',(b,r,j,u,c)=>{j.angle=90}))
test('placement orientation boundary',()=>audit('maintenance','orientation','boundary',(b,r,j,u,c)=>{}))
test('placement orientation missing',()=>audit('maintenance','orientation','missing',(b,r,j,u,c)=>{delete r.access[0].angle}))
test('placement orientation gaming',()=>audit('maintenance','orientation','gaming',(b,r,j,u,c)=>{j.angle=450}))
test('placement setback normal',()=>audit('maintenance','setback','normal',(b,r,j,u,c)=>{r.access[0].depth=4}))
test('placement setback violation',()=>audit('maintenance','setback','violation',(b,r,j,u,c)=>{j.x=5}))
test('placement setback boundary',()=>audit('maintenance','setback','boundary',(b,r,j,u,c)=>{}))
test('placement setback missing',()=>audit('maintenance','setback','missing',(b,r,j,u,c)=>{delete r.access[0].depth}))
test('placement setback gaming',()=>audit('maintenance','setback','gaming',(b,r,j,u,c)=>{j.width=1}))
test('placement blocked_access normal',()=>audit('maintenance','blocked_access','normal',(b,r,j,u,c)=>{const x={...body('X',1,7.5),layer:0}; b.parts.push(x); x.y=8}))
test('placement blocked_access violation',()=>audit('maintenance','blocked_access','violation',(b,r,j,u,c)=>{const x={...body('X',1,7.5),layer:0}; b.parts.push(x); x.y=5}))
test('placement blocked_access boundary',()=>audit('maintenance','blocked_access','boundary',(b,r,j,u,c)=>{const x={...body('X',1,7.5),layer:0}; b.parts.push(x)}))
test('placement blocked_access missing',()=>audit('maintenance','blocked_access','missing',(b,r,j,u,c)=>{const x={...body('X',1,7.5),layer:0}; b.parts.push(x); delete r.access[0].width}))
test('placement blocked_access gaming',()=>audit('maintenance','blocked_access','gaming',(b,r,j,u,c)=>{const x={...body('X',1,7.5),layer:0}; b.parts.push(x); x.layer=1; x.throughHole=true; x.y=5}))
test('placement group_layer normal',()=>audit('visual','group_layer','normal',(b,r,j,u,c)=>{r.alignmentGroups[0].refs.reverse()}))
test('placement group_layer violation',()=>audit('visual','group_layer','violation',(b,r,j,u,c)=>{c.layer=1}))
test('placement group_layer boundary',()=>audit('visual','group_layer','boundary',(b,r,j,u,c)=>{}))
test('placement group_layer missing',()=>audit('visual','group_layer','missing',(b,r,j,u,c)=>{r.alignmentGroups[0].refs.push("D")}))
test('placement group_layer gaming',()=>audit('visual','group_layer','gaming',(b,r,j,u,c)=>{c.layer=1; c.throughHole=true}))
test('placement expectedRefs normal',()=>audit('placement','missing_expected_ref','normal',(b,r,j,u,c)=>{r.expectedRefs=["J","U"]}))
test('placement expectedRefs violation',()=>audit('placement','missing_expected_ref','violation',(b,r,j,u,c)=>{r.expectedRefs.push("X")}))
test('placement expectedRefs boundary',()=>audit('placement','missing_expected_ref','boundary',(b,r,j,u,c)=>{}))
test('placement expectedRefs missing',()=>audit('placement','missing_expected_ref','missing',(b,r,j,u,c)=>{r.expectedRefs=null}))
test('placement expectedRefs gaming',()=>audit('placement','missing_expected_ref','gaming',(b,r,j,u,c)=>{b.parts.pop(); b.parts.push({...u})}))
test('placement whitespace normal',()=>audit('space',null,'normal',(b,r,j,u,c)=>{delete r.maxDensity; delete r.maxWidth; delete r.maxHeight; delete r.expectedRefs; b.parts=[{...u,x:10,y:5}]}))
test('placement whitespace violation',()=>audit('space',null,'violation',(b,r,j,u,c)=>{delete r.maxDensity; delete r.maxWidth; delete r.maxHeight; delete r.expectedRefs; b.parts=[{...u,x:10,y:5}]; b.parts[0].x=2; b.parts[0].y=2}))
test('placement whitespace boundary',()=>audit('space',null,'boundary',(b,r,j,u,c)=>{delete r.maxDensity; delete r.maxWidth; delete r.maxHeight; delete r.expectedRefs; b.parts=[{...u,x:10,y:5}]; b.parts[0].angle=45}))
test('placement whitespace missing',()=>audit('space',null,'missing',(b,r,j,u,c)=>{delete r.maxDensity; delete r.maxWidth; delete r.maxHeight; delete r.expectedRefs; b.parts=[{...u,x:10,y:5}]; delete b.height}))
test('placement whitespace gaming',()=>audit('space',null,'gaming',(b,r,j,u,c)=>{delete r.maxDensity; delete r.maxWidth; delete r.maxHeight; delete r.expectedRefs; b.parts=[{...u,x:10,y:5}]; b.width=100; b.height=100}))
