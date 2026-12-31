import test from 'node:test'
import assert from 'node:assert/strict'
import {routeOffline} from './route-offline.mjs'
import {routeTree} from './route-tree.mjs'
import {routePolicy} from './route-policy.mjs'
import {evaluateBoard,scoringReference} from './board-evaluation.mjs'
const rules={minWidth:.2,minDrill:.2,minAnnular:.1,minClearance:.2,minEdge:.2,minAssembly:.2,
 layers:2,planes:{},highSpeed:[],differentialPairs:[],supplies:[],locks:[],access:[],thermalPairs:[],
 alignmentGroups:[],criticalPairs:[],maxExpanded:2000}
function fixture(){
 const pads=[[2,3,'X'],[8,3,'X'],[8,6,'X'],[2,7,'GND'],[10,7,'GND']].map(([x,y,net],k)=>
  ({x,y,net,layer:1,width:.6,height:.6,ref:'P'+k,pin:1}))
 return {width:12,height:10,revision:'offline',pads,tracks:[],vias:[],pours:[],
  parts:pads.map(({ref,x,y,layer})=>({ref,x,y,layer,width:.8,height:.8,footprint:'fixture',powerEntry:ref==='P3'}))}
}
test('multi-terminal tree + two filled faces checked against original inventory',()=>{
 const b=fixture(),snapshot=structuredClone(b)
 const r=routeOffline(b,rules)
 assert.deepEqual(r.failures,[])
 assert.ok(!r.blocked,JSON.stringify(r.issues))
 assert.ok(r.board.tracks.length>=2&&r.board.tracks.every(t=>t.net==='X'))
 assert.deepEqual([...new Set(r.board.pours.map(p=>p.layer))].sort(),[1,2])
 const reference=scoringReference(b,r.rules)
 const result=evaluateBoard({stage:'postPour',reference,board:r.board})
 assert.ok(result.passed,JSON.stringify(result.issues))
 assert.equal(result.productionEligible,false)
 assert.deepEqual(b,snapshot)
})
test('impossible barrier retains terminal identities and skips fill',()=>{
 const b=fixture()
 const r=routeOffline(b,{...rules,keepouts:[{x:5,y:5,width:1,height:10}]})
 assert.ok(r.blocked)
 assert.equal(r.feedback[0].net,'X')
 assert.ok(r.feedback[0].refs.includes('P0'))
 assert.equal(r.board.pours.length,0)
 assert.equal(r.board.tracks.length,0)
})
test('bounded cleanup retry escapes a top layer barrier without relaxing geometry',()=>{
 const b=fixture()
 b.pads=b.pads.slice(0,2)
 b.parts=b.parts.slice(0,2)
 const limits={...rules,maxExpanded:400,keepouts:[{x:5,y:5,width:1,height:10,layer:1}]}
 const initial=routeOffline(b,limits,{retryAfterCleanup:false})
 assert.equal(initial.feedback[0].reason,'SEARCH_LIMIT')
 const r=routeOffline(b,limits)
 assert.deepEqual(r.events.at(-1).recovered,['X'])
 assert.equal(r.expanded,initial.expanded+r.events.at(-1).expanded)
 assert.deepEqual(r.feedback,[])
 assert.equal(r.board.vias.length,2)
 assert.ok(r.board.tracks.every(t=>t.layer===2||Math.max(t.x1,t.x2)<4.5||Math.min(t.x1,t.x2)>5.5))
 const protectedResult=routeOffline(b,{...limits,protectedNets:['X']})
 assert.ok(!protectedResult.events.some(e=>e.action==='retryAfterCleanup'))
 const alternate=routeOffline(b,{...limits,gridMm:.27,maxExpanded:140})
 const passes=alternate.events.filter(e=>e.action==='retryAfterCleanup')
 assert.deepEqual(passes.map(e=>e.recovered),[[],['X']])
 assert.equal(passes[1].gridMm,.27*1.2)
 assert.ok(passes.every(e=>e.expanded<=140))
 assert.deepEqual(alternate.failures,[])
 assert.equal(alternate.rules.minClearance,rules.minClearance)
})
test('transactional displacement, restoration and protected networks',()=>{
 const b=fixture()
 b.pads[2].net='Y';b.pads[3].net='Y';b.pads.pop()
 for(const mode of ['reroute','restore','protected']){
  const policy=routePolicy(b,{...rules,protectedNets:mode==='protected'?['X']:[]})
  // A controlled capacity fixture tests ordering, not physical clearance.
  const r=routeTree(b,policy,(current,r,{net,start,end})=>{
   if(current.tracks.length&&(net==='Y'||mode==='restore'))return {reason:'NO_PATH'}
   return {tracks:[{net,x1:start.x,y1:start.y,x2:end.x,y2:end.y,layer:1,width:.2}],vias:[]}
  })
  assert.equal(r.events.at(-1).action,mode==='protected'?'route':mode)
  assert.equal(r.failures.length,mode==='reroute'?0:1)
  assert.equal(r.board.tracks.filter(t=>t.net==='X').length,1)
 }
})
test('never clear existing copper, never silently drop GND',()=>{
 const b=fixture()
 b.tracks=[{net:'X'}]
 assert.ok(routeOffline(b,rules).blocked)
 b.tracks=[]
 b.parts[3].powerEntry=false
 assert.ok(routeOffline(b,rules).blocked)
})
test('explicit maximum length enforced independently of a connected tree',()=>{
 const b=fixture()
 b.pads=b.pads.slice(0,3)
 const r=routeOffline(b,{...rules,netRules:{X:{maxLengthMm:2,maxBranchMm:1}}})
 assert.ok(r.blocked)
 assert.ok(r.issues.some(i=>i.code==='lengthBudget'&&i.actual>i.required))
 assert.ok(r.issues.some(i=>i.code==='branchReview'&&i.severity==='unknown'))
})

test('extra escape budget retries unresolved trees only and never relaxes the barrier',()=>{
 const b=fixture()
 b.pads=b.pads.slice(0,2)
 b.parts=b.parts.slice(0,2)
 const limits={...rules,maxExpanded:3,keepouts:[{x:5,y:5,width:1,height:10,layer:1}]}
 const initial=routeOffline(b,limits)
 assert.equal(initial.failures[0].reason,'SEARCH_LIMIT')
 const recovered=routeOffline(b,limits,{escapeBudget:2000})
 assert.deepEqual(recovered.failures,[])
 assert.equal(recovered.events.at(-1).maxExpanded,2000)
 assert.equal(recovered.rules.maxExpanded,3)
 assert.ok(recovered.board.tracks.some(t=>t.layer===2))
 assert.equal(recovered.rules.minClearance,limits.minClearance)
})
