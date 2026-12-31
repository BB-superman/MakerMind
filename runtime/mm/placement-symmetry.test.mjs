import test from 'node:test'
import assert from 'node:assert/strict'
import {measureSymmetry} from './placement-symmetry.mjs'

function crystal(){
  const parts=[['Y1',5,5],['C1',7,3],['C2',7,7]].map(([ref,x,y])=>({ref,x,y}))
  const pads=[['Y1',5,4,'XI'],['Y1',5,6,'XO'],['C1',6,3,'XI'],['C1',8,3,'GND'],
    ['C2',6,7,'XO'],['C2',8,7,'GND']].map(([ref,x,y,net],i)=>({ref,x,y,net,pin:1+i%2}))
  return {parts,pads}
}
test('rotated crystal evaluates connected load pads, independent of body centres',()=>{
  const b=crystal()
  b.parts[2].x+=1
  const r=measureSymmetry(b)
  assert.equal(r.rows[0].code,'crystalSymmetry')
  assert.equal(r.cost,0)
  b.pads[4].y+=.5
  const {issues,cost}=measureSymmetry(b)
  assert.equal(issues[0].actual,.5)
  assert.equal(cost,.4)
  assert.deepEqual(issues[0].nets,['XI','XO'])
})
test('ambiguous loads, unrelated nearby capacitors and service capacitors are excluded',()=>{
  const b=crystal()
  b.pads[4].net='OTHER'
  assert.equal(measureSymmetry(b).rows.length,0)
  b.pads[4].net='XO'
  assert.equal(measureSymmetry(b,{criticalPairs:[{kind:'filter',a:{ref:'C2',pin:1},b:{ref:'Y1',pin:2}}]}).rows.length,0)
  b.parts.push({ref:'C3',x:9,y:9})
  b.pads.push(...b.pads.slice(4).map(p=>({...p,ref:'C3'})))
  assert.equal(measureSymmetry(b).rows.length,0)
})
test('oscillator bypass supply is never a visual load, even for a custom rail',()=>{
  const board=crystal()
  for(const net of ['VDD','AUX_RAIL']){
    board.pads[1].net=board.pads[4].net=net
    const result=measureSymmetry(board,{powerNets:['AUX_RAIL'],
      mirrorGroups:[{axis:'x',center:5,pairs:[['C1','C2']]}]})
    assert.deepEqual(result.rows,[])
  }
})
test('only explicit local functional pairs contribute, not service capacitors',()=>{
  const parts=[['U1',2,1],['U2',8,1],['R1',3,2],['R2',7,2],['C1',4,2],['C2',9,3]]
    .map(([ref,x,y])=>({ref,x,y}))
  const board={width:40,height:25,parts,pads:[]}
  const rules={mirrorGroups:[{axis:'x',pairs:[['U1','U2'],['R1','R2'],['C1','C2']]}],
    criticalPairs:[{kind:'filter',a:{ref:'C1',pin:1},b:{ref:'U1',pin:1}}]}
  assert.equal(measureSymmetry(board).rows.length,0)
  const result=measureSymmetry(board,rules)
  assert.deepEqual(result.rows.map(r=>r.center),[5,5])
  assert.equal(result.cost,0)
  parts[3].y++
  assert.equal(measureSymmetry(board,rules).issues[0].actual,1)
})
test('four corners compare like margins and preserve fixed NPTH geometry',()=>{
  const holes=[[3,2],[17,2],[3,8],[17,8]].map(([x,y],i)=>({ref:'H'+i,x,y,drill:2.2,plated:false}))
  const board={width:20,height:10,parts:[],holes}
  assert.equal(measureSymmetry(board).cost,0)
  holes[2].x++
  const before=structuredClone(board)
  assert.equal(measureSymmetry(board).issues[0].code,'mountMargins')
  assert.deepEqual(board,before)
})
test('broad free strip is measured but a reserved region is not a shrink opportunity',()=>{
  const parts=[[2,2],[6,2],[2,6],[6,6]].map(([x,y],i)=>({ref:'R'+i,x,y,width:4,height:4}))
  const board={width:16,height:8,parts}
  const {issues}=measureSymmetry(board)
  assert.deepEqual(issues.map(i=>i.code),['visualBalance','visualWhitespace'])
  assert.deepEqual(issues[1].box,[8,0,16,8])
  const result=measureSymmetry(board,{keepouts:[{x:12,y:4,width:8,height:8}]})
  assert.equal(result.cost,0)
})
