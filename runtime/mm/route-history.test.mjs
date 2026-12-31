import assert from 'node:assert/strict'
import test from 'node:test'
import {routeHistory} from './route-history.mjs'
import {findPath} from './path-search.mjs'
import {routeTree} from './route-tree.mjs'
import {routePolicy} from './route-policy.mjs'
const rules={layers:2,gridMm:.5,minWidth:.2,minClearance:.2,maxExpanded:1200,maxVias:0}
const pad=(ref,x,y,net='X')=>({ref,net,x,y,pin:1,layer:1,width:.4,height:.4,shape:'rect'})
const board=pads=>({width:16,height:12,pads,tracks:[],vias:[]})

test('several legal contacts share a budget and preserve the original SMD pads',()=>{
 const start={...pad('A',3,3),width:3},end={...pad('B',12,3),width:3}
 const b=board([start,end]),copy=structuredClone(b),args={net:'X',start,end}
 const path=findPath(b,rules,args)
 assert.equal(path.tracks.length,1)
 assert.equal(path.tracks[0].x1,4.5)
 assert.equal(path.tracks[0].x2,10.5)
 assert.deepEqual(b,copy)
 const limited=findPath(b,{...rules,maxExpanded:1},args)
 assert.equal(limited.reason,'SEARCH_LIMIT')
 assert.equal(limited.expanded,1)
 assert.deepEqual(limited.tracks,[])
})
test('a completed branch supplies another entry without seeding disconnected same-net pads',()=>{
 const start=pad('A',5,0.5),other=pad('B',8,3.5),end=pad('C',8,9),loose=pad('D',8,8)
 const b=board([start,other,end,loose])
 b.tracks.push({net:'X',layer:1,width:.2,x1:5,y1:.5,x2:8,y2:3.5})
 const result=findPath(b,rules,{net:'X',start,end,connected:[other]})
 assert.deepEqual(result.tracks,[{net:'X',layer:1,width:.2,x1:8,y1:3.5,x2:8,y2:9}])
})
test('rejected regions are layer-local, bounded, de-duplicated and isolated per candidate',()=>{
 const h=routeHistory(.5)
 for(let i=0;i<10;i++){
  const f=h.record('X')
  f.reject(4,4,1)
  f.reject(4,4,1)
  f.miss()
 }
 assert.equal(h.penalty('X',4,4,1),0)
 assert.equal(h.penalty('Y',4,4,2),0)
 assert.equal(h.penalty('Y',4,4,1),.8)
 assert.equal(routeHistory(.5).penalty('Y',4,4,1),0)
 assert.deepEqual(h.stats(),{cells:1,failures:10})
})
test('failed searches publish blocked channels to subsequent production jobs',()=>{
 const b=board([pad('A',2,3),pad('B',8,3),pad('C',2,8,'Y'),pad('D',8,8,'Y')])
 const policy=routePolicy(b,{...rules,keepouts:[{x:5,y:3,width:1,height:6,layer:1}],maxExpanded:20})
 let learned
 const result=routeTree(b,policy,(current,r,args)=>{
  if(args.net==='Y')learned=args.history(4.5,3,1)
  return findPath(current,r,args)
 })
 assert.equal(result.failures[0].net,'X')
 assert.ok(result.congestion.cells>0)
 assert.ok(learned>0)
 assert.equal(result.board.tracks.some(t=>t.net==='X'),false)
})
