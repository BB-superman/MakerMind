import test from 'node:test'
import assert from 'node:assert/strict'
import {planModuleRoutes} from './module-routes.mjs'
import {routeOffline} from './route-offline.mjs'
import {routeTree} from './route-tree.mjs'
import {routePolicy} from './route-policy.mjs'
const rules={minWidth:.2,minClearance:.2,minEdge:.25,layers:2,maxExpanded:1000}
function fixture(net='DATA'){
 const items=[0,4].map((x,i)=>{
  const part={ref:'R'+i,layer:1,x,y:0,width:1,height:1,angle:0}
  return {part,pads:[{...part,width:.5,height:.5,net,pin:1}]}
 })
 const blocks=[{name:'a',items,box:{left:-.5,top:-.5,right:4.5,bottom:.5}}]
 const move=p=>({...p,x:3,y:p.x+2,angle:90})
 const board={width:10,height:9,parts:items.map(i=>move(i.part)),pads:items.map(i=>move(i.pads[0]))}
 return {board,blocks}
}
test('quarter-turn and translation retain a short leg in either tree direction',()=>{
 const {board,blocks}=fixture()
 const preRoutes=planModuleRoutes(blocks,rules)
 assert.equal(preRoutes.length,1)
 for(const reverse of [false,true]){
  const result=routeOffline(board,rules,{preRoutes,reverse})
  assert.deepEqual(result.failures,[])
  const leg=result.events.find(e=>e.action==='moduleLeg')
  assert.equal(leg.retained,true)
  assert.equal(leg.turn,90)
  assert.equal(result.expanded,0)
  const [track]=result.board.tracks
  assert.equal(track.x1,3)
  assert.equal(track.x2,3)
  assert.deepEqual([track.y1,track.y2].sort(),[2,6])
 }
 assert.equal(board.tracks,undefined)
})
test('a moved terminal or new obstacle discards provisional copper',()=>{
 for(const move of [false,true]){
  const {board,blocks}=fixture()
  const preRoutes=planModuleRoutes(blocks,rules)
  if(move){board.pads[1].x++;board.parts[1].x++}
  const result=routeOffline(board,{...rules,keepouts:move?[]:[{x:5,y:4,width:10,height:1}]},{preRoutes,ripLimit:0})
  assert.ok(result.events.some(e=>e.action==='moduleFallback'))
  assert.ok(!result.events.some(e=>e.action==='moduleLeg'))
  if(!move)assert.equal(result.board.tracks.length,0)
  else assert.equal(result.failures.length,0)
 }
})
test('plane, USB and explicit protected jobs stay with specialist routing',()=>{
 for(const net of ['GND','DP','SCK','TEST']){
  const {blocks}=fixture(net)
  assert.deepEqual(planModuleRoutes(blocks,{...rules,protectedNets:['TEST']}),[])
 }
})
test('a cached leg cannot override newly protected or specialised routing',()=>{
 const {board,blocks}=fixture()
 const preRoutes=planModuleRoutes(blocks,rules)
 for(const changes of [{protectedNets:['DATA']},{netRules:{DATA:{kind:'spi'}}},
  {netRules:{DATA:{protected:true}}},{netRules:{DATA:{priority:96}}}]){
  const result=routeOffline(board,{...rules,...changes},{preRoutes})
  assert.ok(result.events.some(e=>e.action==='moduleFallback'&&e.reason==='changed-constraints'))
  assert.deepEqual(result.failures,[])
  assert.ok(result.expanded>0)
 }
})
test('straight module legs respect minimum escape and exclude hole terminals',()=>{
 const {blocks}=fixture()
 assert.deepEqual(planModuleRoutes(blocks,{...rules,minEscapeMm:4}),[])
 for(const field of ['drill','hole','throughHole']){
  const copy=structuredClone(blocks)
  copy[0].items[1].pads[0][field]=true
  assert.deepEqual(planModuleRoutes(copy,rules),[])
 }
})
test('route replay rejects a non-octilinear detour even if its endpoints match',()=>{
 const {board,blocks}=fixture()
 const preRoutes=planModuleRoutes(blocks,rules)
 preRoutes[0].offsets=[[0,0],[1,.8],[3,.8],[4,0]]
 const result=routeOffline(board,rules,{preRoutes})
 assert.ok(result.events.some(e=>e.action==='moduleFallback'&&e.reason==='geometry'))
 assert.deepEqual(result.failures,[])
})
test('a leg meeting existing module copper at a right angle uses normal routing',()=>{
 const {board,blocks}=fixture()
 const preRoutes=planModuleRoutes(blocks,rules)
 const pad={...board.pads[0],ref:'A1',x:1}
 board.parts.push({...board.parts[0],ref:pad.ref,x:pad.x})
 board.pads.push(pad)
 const result=routeOffline(board,rules,{preRoutes})
 assert.ok(result.events.some(e=>e.action==='moduleFallback'&&e.reason==='geometry'))
 assert.deepEqual(result.failures,[])
})
test('a preplanned supply cannot cross the final chip body when its pad geometry changes',()=>{
 const {board,blocks}=fixture('3V3')
 // The IC is itself on 3V3. The ordinary unrelated-body exclusion would
 // not catch an approach through the package from the wrong side.
 const ic=blocks[0].items[0]
 for(const p of [board.parts[0],board.pads[0],ic.part,ic.pads[0]])p.ref='U1'
 ic.part.x=-.5
 blocks[0].box.left=-1
 const icPlans=planModuleRoutes(blocks,rules)
 assert.equal(icPlans.length,1)
 Object.assign(board.parts[0],{y:3,height:2,width:2})
 const result=routeOffline(board,rules,{preRoutes:icPlans})
 assert.ok(result.events.some(e=>e.action==='moduleFallback'&&e.reason==='geometry'))
 assert.ok(!result.events.some(e=>e.action==='moduleLeg'))
})
test('retry a power pad pair with coarser pitch after exhaustion without changing copper rules',()=>{
 const {board}=fixture('3V3')
 const policy=routePolicy(board,rules)
 const grids=[]
 const result=routeTree({...board,tracks:[],vias:[]},policy,(b,r,q)=>{
  assert.equal(r.minClearance,.2)
  assert.equal(q.width,.2)
  grids.push(r.gridMm??.25)
  return grids.length===1?{reason:'SEARCH_LIMIT',expanded:10}:{tracks:[],vias:[],expanded:4}
 },{ripLimit:1})
 assert.deepEqual(grids,[.25,.4])
 assert.equal(result.expanded,14)
 assert.equal(result.events[0].action,'powerResample')
})
