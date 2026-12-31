import assert from 'node:assert/strict'
import test from 'node:test'
import {findPath} from './path-search.mjs'
import {padContact} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-routing.mjs'

const rules={layers:2,minWidth:.254,minClearance:.254,maxDiagonalMm:3}
const pad=(ref,pin,x,y,net='A')=>({ref,pin,x,y,net,layer:1,shape:'rect',width:.6,height:.6})
const board=(...pads)=>({width:30,height:32.2,pads})

test('asymmetric neighbours allow a shifted flank with copper overlap and full track clearance',()=>{
 const start={...pad('J',1,3,4),width:1.2,height:.3}
 const obstacle={...start,pin:2,net:'B',y:3.6}
 const end=pad('U',1,8,4)
 const b=board(start,obstacle,end),copy=structuredClone(b)
 for(const reverse of [false,true]){
  const r=findPath(b,rules,{net:'A',start:reverse?end:start,end:reverse?start:end})
  assert.equal(r.reason,undefined)
  const t=reverse?r.tracks.at(-1):r.tracks[0]
  const a=[t.x1,t.y1],z=[t.x2,t.y2]
  assert.ok(padContact(start,{a,b:z,width:t.width,layer:1}))
  assert.ok((reverse?z:a)[0]>=start.x+start.width/2)
  assert.ok(Math.min(a[1],z[1])-obstacle.y-obstacle.height/2-t.width/2>=rules.minClearance)
 }
 assert.deepEqual(b,copy)
})

test('J2 B7 of the compact layout is sealed even at the round-cap tangency limit',()=>{
 const pin=(id,x,y,net)=>({...pad('J2',id,x,y,net),angle:90,width:.2999994,height:1.2999974})
 const start=pin('B7',20.6411622,15.349938,'DN'),end=pad('R11',1,26.7091968,24.5854756,'DN')
 const b=board(start,end,pin('A5',20.6411876,14.850066,'CC1'),pin('A6',20.6411876,15.850064,'DP'))
 const r=findPath(b,rules,{net:'DN',start,end})
 assert.equal(r.reason,'NO_PATH')
 assert.equal(r.expanded,0)
 assert.equal(r.tracks.length,0)
 const [issue]=r.blockedTerminals
 assert.deepEqual(issue.blockingPins,['A5','A6'])
 assert.ok(issue.maxPossibleGapMm>.2454&&issue.maxPossibleGapMm<.2455)
 assert.ok(issue.maxPossibleGapMm<issue.clearance)
 // A keepout blocks the search but alone cannot substantiate this bound.
 b.pads.pop()
 const blocked=findPath(b,{...rules,keepouts:[{x:start.x,y:start.y,width:3,height:3}]},{net:'DN',start,end})
 assert.equal(blocked.blockedTerminals[0].maxPossibleGapMm,undefined)
})

test('negotiated search reprioritises the frontier within the same expansion budget',()=>{
 const start=pad('X',1,2,4),end=pad('Y',1,25,14),b=board(start,end)
 const limited={...rules,maxExpanded:200}
 const args={net:'A',start,end,history:()=>0}
 assert.equal(findPath(b,{...limited,searchWeight:1},args).reason,'SEARCH_LIMIT')
 const r=findPath(b,limited,args)
 assert.equal(r.reason,undefined)
 assert.ok(r.expanded<=limited.maxExpanded)
 assert.equal(r.tracks.at(-1).x2,end.x)
 assert.equal(r.tracks.at(-1).y2,end.y)
 for(const t of r.tracks)if(t.x1!==t.x2&&t.y1!==t.y2)
  assert.ok(Math.hypot(t.x2-t.x1,t.y2-t.y1)<=rules.maxDiagonalMm+1e-7)
})

test('only foreign track and via obstructions identify rip-up candidates',()=>{
 const start=pad('X',1,2,4),end=pad('Y',1,9,4)
 for(const obj of [{tracks:[{net:'B',layer:1,x1:4,y1:3,x2:4,y2:5,width:.254}]},
  {vias:[{net:'B',x:4,y:4,diameter:.6,drill:.3}]}]){
  const hits=[]
  const b={...board(start,end,pad('J',1,6,4,'C')),...obj}
  findPath(b,{...rules,onCopperBlock:(...hit)=>hits.push(hit)},{net:'A',start,end})
  assert.ok(hits.length)
  assert.ok(hits.every(([net,x,y,layer])=>net==='B'&&Number.isFinite(x+y)&&layer===1))
 }
})
