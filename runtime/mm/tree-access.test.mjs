import test from 'node:test'
import assert from 'node:assert/strict'
import {findPath} from './path-search.mjs'
import {routeTreeLeg} from './tree-access.mjs'

const net='VCC',width=.2
const pad=(x,y,ref)=>({net,x,y,ref,layer:1,width:.5,height:.5})
const start=pad(2,2,'J1'),other=pad(12,2,'J2'),end=pad(7,6,'J3')
const line={net,x1:2,y1:2,x2:12,y2:2,width,layer:1}
const rules={layers:2,minWidth:width,minClearance:.2,maxExpanded:1000}
const board={width:14,height:8,pads:[start,other,end],tracks:[line]}
const request={net,start,end,width,connected:[start,other]}

test('a live tree permits a perpendicular tee but not arbitrary same-net copper',()=>{
 const leg=routeTreeLeg(findPath,board,rules,request,[line])
 assert.equal(leg.access,'tee')
 assert.deepEqual(leg.tracks,[{...line,x1:7,x2:7,y2:6}])
 for(const tracks of [[],[{...line,net:'SCL'}],[{...line,layer:2}],[{...line,width:.15}]]){
  const original=findPath(board,rules,request)
  const route=routeTreeLeg(findPath,board,rules,request,tracks)
  assert.deepEqual(route,original)
 }
})
test('no shortcuts across keepouts or on a protected tree',()=>{
 const barrier={x:7,y:4,width:1,height:1}
 const leg=routeTreeLeg(findPath,board,{...rules,keepouts:[barrier]},request,[line])
 assert.notEqual(leg.access,'tee')
 assert.ok(leg.expanded<=rules.maxExpanded)
 const protectedLeg=routeTreeLeg(findPath,board,rules,{...request,connected:[]},[line])
 assert.notEqual(protectedLeg.access,'tee')
})
test('single-source reverse fallback shares original expansion budget',()=>{
 const attempts=[]
 const stub=(b,r,j)=>{
  attempts.push({budget:r.maxExpanded,start:j.start,end:j.end,roots:j.connected})
  if(j.start===end)return {tracks:[line],vias:[],expanded:75}
  return {expanded:r.maxExpanded,reason:'SEARCH_LIMIT'}
 }
 const roots=[start,other,pad(8,2,'J4')]
 const result=routeTreeLeg(stub,board,rules,{...request,connected:roots},[line])
 assert.equal(result.access,'reverse')
 assert.equal(attempts.reduce((sum,a)=>sum+a.budget,0),rules.maxExpanded)
 assert.equal(result.expanded,rules.maxExpanded-attempts.at(-1).budget+75)
 assert.equal(attempts.at(-1).end,start)
 assert.deepEqual(attempts.at(-1).roots,[])
})
