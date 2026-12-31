import test from 'node:test'
import assert from 'node:assert/strict'
import {geometry,powerIssues} from './path-search.mjs'
import {powerBus} from './route-tree.mjs'
import {spanningTree} from './terminal-tree.mjs'

const rules={layers:2,minClearance:.254,minWidth:.254}
const p={net:'3V3',ref:'U1',layer:1,x:5,y:6.5,width:.5,height:.5}
const board={width:10,height:10,parts:[{ref:'U1',x:5,y:5,width:4,height:3,angle:90,layer:1}],pads:[p]}
test('power exits a rotated package outward only, including cleanup and bottom copper',()=>{
 const clear=geometry(board,rules,p.net,p,p)
 assert.ok(clear(p,{...p,y:9},.254))
 assert.ok(!clear(p,{...p,y:3},.254))
 for(const layer of [1,2]){
  const line={net:p.net,x1:1,y1:5,x2:9,y2:5,width:.254,layer}
  assert.equal(powerIssues({...board,tracks:[line]},rules)[0].ref,'U1')
  assert.ok(!clear({x:1,y:5,layer},{x:9,y:5,layer},.254))
  assert.equal(powerIssues({...board,tracks:[{...line,net:'SCL'}]},rules).length,0)
 }
 assert.equal(powerIssues({...board,vias:[{net:'AUX',x:5,y:5,diameter:.6}]},{...rules,powerNets:['AUX']}).length,1)
})
test('a shared rail seeds only its own terminals and detours past an obstacle',()=>{
 const pads=[2,5,8].map((y,i)=>({...p,x:2,y,ref:'R'+i}))
 const other={...p,x:8,y:8}
 const bus=powerBus({...board,parts:[],pads:[...pads,other,{...p,x:2,y:3.5,net:'CLK'}]},rules,{net:p.net,pads:[...pads,other],width:.254})
 assert.equal(bus.tracks.length,4)
 assert.equal(spanningTree([...pads,other],false,new Set(bus.pads))[0].end,other)
 assert.equal(spanningTree(pads,false,new Set(bus.pads)).length,0)
})
