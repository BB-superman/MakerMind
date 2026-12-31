import test from 'node:test'
import assert from 'node:assert/strict'
import {measureBranches} from './route-branches.mjs'
import {routeOffline} from './route-offline.mjs'

const net='SDA'
const pad=(ref,x,y,layer=1)=>({ref,pin:1,net,x,y,layer,width:.6,height:.6})
const track=(x1,y1,x2,y2,layer=1)=>({net,x1,y1,x2,y2,layer,width:.2})
const pads=[pad('M',1,2),pad('D',9,2),pad('R',5,4)]
const tee={pads,tracks:[track(1,2,9,2),track(5,2,5,4)]}
const check=(board,maxBranchMm,trunkPads)=>measureBranches(board,{net,pads:board.pads,spec:{maxBranchMm,trunkPads}})
const trunk=['M.1','D.1']

test('unsplit tee, bounded without claiming an inferred trunk',()=>{
 const r=check(tee,3)
 assert.equal(r.reason,'ambiguousTrunk')
 assert.deepEqual([r.minMm,r.maxMm,r.actual],[2,4,null])
 assert.equal(check(tee,4).status,'pass')
 assert.equal(check(tee,1).status,'fail')
 assert.equal(check(tee,2,trunk).status,'pass')
 assert.equal(check(tee,1,trunk).actual,2)
 assert.equal(check(tee,1,trunk).worstCase.terminal,'R.1')
 assert.equal(check(tee,2,['R.1','Z.1']).reason,'invalidTrunk')
})
test('measure bends on both layers and require the via',()=>{
 const board={pads:[...pads.slice(0,2),pad('R',7,5,2)],
  tracks:[track(1,2,9,2),track(5,2,5,3),track(5,3,7,5,2)]}
 assert.equal(check(board,20,trunk).status,'unknown')
 board.vias=[{x:5,y:3,net,diameter:.5,drill:.2}]
 const r=check(board,3.7,trunk)
 assert.equal(r.status,'fail')
 assert.ok(Math.abs(r.actual-(1+Math.sqrt(8)))<1e-7)
})
test('cycles, detached copper, and unconnected terminals cannot pass',()=>{
 for(const tracks of [[...tee.tracks,track(1,2,5,4)],[tee.tracks[0]],[...tee.tracks,track(5,4,6,4)]])
  assert.equal(check({...tee,tracks},20,trunk).status,'unknown')
})
test('two contacts on the same elongated pad link the tree',()=>{
 const board={pads:[...pads.slice(0,2),{...pad('R',5,2),shape:'rect',width:2}],
  tracks:[track(1,2,3.95,2),track(6.05,2,9,2)]}
 assert.equal(check(board,0,trunk).status,'pass')
})
test('offline routing publishes real measurements and rejects excess length',()=>{
 const board={width:12,height:10,pads:[pad('M',2,3),pad('D',8,3),pad('R',8,6)]}
 for(const limit of [1,3]){
  const result=routeOffline(board,{minWidth:.2,minClearance:.2,minEdge:.2,layers:2,highSpeed:[],differentialPairs:[],
   netRules:{SDA:{pullup:'R',loadPf:50,maxBranchMm:limit,trunkPads:trunk}}})
  assert.equal(result.branches[0].actual,3)
  assert.equal(result.blocked,limit<3)
  assert.equal(result.issues.some(i=>i.code==='branchBudget'&&i.severity==='hard'),limit<3)
 }
})
