import test from 'node:test'
import assert from 'node:assert/strict'
import {generateCandidates} from './placement-v2.mjs'
const rules={minWidth:.2,minClearance:.25,minAssembly:.35,minEdge:.4,layers:2,locks:[],keepouts:[],
 access:[],thermalPairs:[],alignmentGroups:[],criticalPairs:[]}
function sample(...refs){
 return {width:30,height:22,parts:refs.map(ref=>({ref,x:1,y:1,width:2,height:1,footprint:'pkg',angle:0,layer:1})),
 pads:refs.map(ref=>({ref,pin:'1',x:1.7,y:1,width:.4,height:.4,net:'N',layer:1}))}
}
test('four bounded searches preserve locks, angles, inventory and input',()=>{
 const b=sample('J1','U1','C1','R1')
 const input=structuredClone(b)
 const lock={ref:'U1',x:7,y:5,angle:90,layer:1}
 const r={...rules,locks:[lock],fixedSize:{width:16,height:10},
 access:[{ref:'J1',side:'right',angle:180,width:3,depth:.5}],
 criticalPairs:[{a:{ref:'U1',pin:'1'},b:{ref:'C1',pin:'1'},maxDistance:2,net:'N'}]}
 const result=generateCandidates(b,r)
 assert.deepEqual(result.map(c=>c.id),['compact','electrical','channel','balanced'])
 for(const c of result){
  assert.ok(c.feasible,JSON.stringify(c.rejected))
  assert.ok(Number.isFinite(c.cost))
  assert.ok(c.attempts<=16)
  assert.equal(c.board.width,16)
  assert.equal(c.board.parts[0].angle,180)
  assert.equal(c.board.parts[0].x,14.6)
  assert.equal(c.board.parts[1].x,7)
  assert.equal(c.board.pads[1].y,5.7)
  assert.equal(c.board.pads.length,4)
  assert.ok(c.placement.measurements.critical[0].distance<=2)
 }
 assert.deepEqual(b,input)
})
test('adaptive frames shrink and align array using explicit pitch',()=>{
 const b=sample('R1','R2','R3')
 const r={...rules,alignmentGroups:[{refs:['R1','R2','R3'],axis:'x',angle:0,pitch:3,tolerance:.01}]}
 const c=generateCandidates(b,r).find(x=>x.feasible&&!x.placement.issues.some(i=>i.severity==='quality'&&i.source.endsWith('visual')))
 assert.ok(c)
 assert.ok(c.board.width*c.board.height<660)
 assert.equal(c.board.parts[0].y,c.board.parts[1].y)
})
test('infeasible thermal spacing, port lock, projected pad and stale copper fail closed',()=>{
 const b=sample('U1','U2')
 for(const r of [{thermalPairs:[{a:'U1',b:'U2',minDistance:60}]},
 {locks:[{ref:'U1',x:4,y:5,angle:0,layer:1}],access:[{ref:'U1',side:'top',width:2,angle:90,depth:1}]}]){
  assert.ok(generateCandidates(b,{...rules,...r}).every(c=>!c.feasible&&!c.board))
 }
 b.pads[0].x=70
 assert.ok(generateCandidates(b,rules).every(c=>!c.feasible))
 b.tracks=[{}]
 assert.ok(generateCandidates(b,rules).every(c=>c.reason==='requires_unrouted_input'))
})
test('sensor isolation, antenna clearance and cancellation',()=>{
 const b=sample('U1','U2')
 b.parts[0].role='sensor'
 b.parts[1].role='regulator'
 const r={...rules,minThermalDistance:4,keepouts:[{kind:'antenna',x:2,y:2,width:4,height:4}]}
 for(const c of generateCandidates(b,r)){
  assert.ok(c.feasible)
  assert.ok(c.placement.measurements.thermal[0].gap>=4-1e-7)
  assert.ok(!c.placement.issues.some(i=>i.severity==='hard'))
 }
 assert.throws(()=>generateCandidates(b,r,{signal:AbortSignal.abort()}),{name:'AbortError'})
})

test('refinement cannot move a filter away, even inside the nominal limit',async()=>{
 const {preservesFilterDistances}=await import('./placement-search.mjs')
 const b=sample('C1','U1'), next=structuredClone(b)
 next.pads[0].x+=1
 const pairs=[{kind:'filter',a:{ref:'C1',pin:'1'},b:{ref:'U1',pin:'1'},maxDistance:4}]
 assert.equal(preservesFilterDistances(b,next,pairs),false)
 assert.equal(preservesFilterDistances(next,b,pairs),true)
 next.pads.pop()
 assert.equal(preservesFilterDistances(b,next,pairs),false)
})
