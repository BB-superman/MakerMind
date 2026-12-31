import test from 'node:test'
import assert from 'node:assert/strict'
import {planBoardDesign,compareEngineeringDelta} from './engineering-intent.mjs'
import {generateCandidates} from './design-loop.mjs'
const board={parts:[{ref:'U1',role:'mcu'},{ref:'C1',value:'100nF'}],
 pads:['U1','C1'].flatMap(ref=>[{ref,pin:1,net:'VDD'},{ref,pin:2,net:'GND'}])}
const pair={a:{ref:'U1',pin:1},b:{ref:'C1',pin:1},net:'VDD'}
test('datasheet limit dominates loose input without mutating original or inventing limits',()=>{
 const criticalPairs=[{...pair,maxDistance:5}]
 const plan=planBoardDesign(board,{criticalPairs,datasheetPairs:[{...pair,maxDistance:1.2,evidence:'fixture §2'}]})
 assert.equal(plan.criticalPairs.length,1)
 assert.equal(plan.criticalPairs[0].maxDistance,1.2)
 assert.equal(plan.criticalPairs[0].a.ref,'C1')
 assert.equal(criticalPairs[0].maxDistance,5)
 assert.deepEqual(planBoardDesign(board).criticalPairs,[])
})
test('locked part conflict rejects every layout before search',()=>{
 const b=structuredClone(board)
 Object.assign(b.parts[0],{locked:true,x:4,y:3,layer:1})
 const plan=planBoardDesign(b,{locks:[{ref:'U1',x:5,y:3,layer:1}]})
 assert(generateCandidates(b,plan).every(c=>!c.feasible&&c.reason==='engineering_conflict'))
})
test('product text creates hints only, electrical regression vetoes alignment',()=>{
 const {engineering:e}=planBoardDesign(board,{requirements:'USB 桌面温湿度计带按键，小巧'})
 assert.equal(e.hints.length,5)
 assert(e.electrical.loops.length&&e.electrical.loops.every(l=>l.verified===false))
 assert.equal(compareEngineeringDelta({visual:-40,electrical:1}).decision,'reject')
 assert.equal(compareEngineeringDelta({area:-20,locks:null}).decision,'review')
})

