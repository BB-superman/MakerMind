import test from 'node:test'
import assert from 'node:assert/strict'
import {placementFrames} from './placement-frames.mjs'

const part=(ref,width=4,height=2,layer=1)=>({ref,width,height,layer,angle:0,x:99,y:99})
const base={minEdge:1,minAssembly:0.5,minClearance:0.2}
const fixed=(width,height)=>({...base,fixedSize:{width,height}})
const area=p=>p.width*p.height

test('automatic frames adapt to physical sizes, density and independent caps',()=>{
  const board={width:24,height:18,parts:Array.from({length:8},(_,i)=>part('C'+i))}
  const copy=structuredClone(board)
  const rules={...base,maxWidth:21,maxHeight:22,maxDensity:0.45}
  const frames=placementFrames(board,rules)
  assert.ok(frames.length>=3)
  assert.deepEqual(frames.at(-1),{width:21,height:18})
  assert.equal(new Set(frames.map(f=>f.width/f.height)).size>=3,true)
  assert.ok(frames.every((p,i)=>p.width<=21 && p.height<=18 && area(p)>=64/0.45 &&
    (!i || area(p)>=area(frames[i-1]))))
  assert.deepEqual(board,copy)
  assert.deepEqual(placementFrames(board,rules),frames)
  board.parts[0].width=20
  assert.deepEqual(placementFrames(board,rules),[])
})

test('fixed size is exact, including fractional dimensions, and cannot override a cap',()=>{
  const b={width:10,height:8,parts:[part('A')]}
  assert.deepEqual(placementFrames(b,fixed(6.001,4)),[{width:6.001,height:4}])
  for (const size of [[5.99,4],[6,3.99],[10.001,8],[6,8.1]])
    assert.deepEqual(placementFrames(b,fixed(...size)),[])
  assert.deepEqual(placementFrames(b,{...fixed(9,8),maxWidth:8}),[])
})

test('assembly gap, opposite faces and through-hole occupancy',()=>{
  const b={parts:[part('A'),part('B')]}
  assert.deepEqual(placementFrames(b,fixed(10.49,4)),[])
  assert.equal(placementFrames(b,fixed(10.5,4)).length,1)
  b.parts[1].layer=2
  assert.equal(placementFrames(b,fixed(6,4)).length,1)
  b.parts[1].throughHole=true
  assert.deepEqual(placementFrames(b,fixed(6,4)),[])
})

test('rotated right connector constrains both minimum and maximum dimensions',()=>{
  const b={parts:[part('J',8,2)]}
  const rules={...base,locks:[{ref:'J',x:11,y:6,angle:90,layer:1}],
    access:[{ref:'J',side:'right',depth:2,width:12,angle:90}]}
  const frames=placementFrames(b,rules)
  assert.ok(frames.length && frames.every(f=>f.width>=13 && f.width<=14 && f.height>=12))
  assert.deepEqual(placementFrames(b,{...rules,fixedSize:{width:14.01,height:15}}),[])
  rules.access[0].angle=0
  assert.deepEqual(placementFrames(b,rules),[])
})

test('overlapping keepouts counted once, locked collisions and blocked access rejected',()=>{
  const b={parts:[part('J')]}
  const zone={x:3,y:2,width:4,height:2}
  const rules={...fixed(10,4),keepouts:[zone,zone]}
  assert.equal(placementFrames(b,rules).length,1)
  rules.locks=[{ref:'J',x:3,y:2,layer:1,angle:0}]
  assert.deepEqual(placementFrames(b,rules),[])
  rules.keepouts=[]
  rules.access=[{ref:'J',side:'right',depth:5,width:2,angle:0}]
  b.parts.push(part('B',1,1))
  rules.locks.push({ref:'B',x:7,y:2,layer:1,angle:0})
  assert.deepEqual(placementFrames(b,rules),[])
})

test('no body, unsupported outline, unknown anchor, outlying keepout and impossible port',()=>{
  const board={width:20,height:10,parts:[part('J')]}
  assert.deepEqual(placementFrames({}),[])
  assert.deepEqual(placementFrames({...board,outline:[]}),[])
  for (const extras of [{locks:[{ref:'A',x:5,y:5}]},{keepouts:[{x:20,y:3,width:1,height:2}]},
    {access:[{ref:'J',side:'left',angle:0,width:3,depth:0.9}]},
    {locks:[{ref:'J',x:1,y:3,layer:1,angle:0}]}])
    assert.deepEqual(placementFrames(board,{...base,...extras}),[])
})

test('a central strip splits available area and a single-face zone leaves the back usable',()=>{
  const b={parts:[part('M',5,2)]}
  const rules={...fixed(10,8),keepouts:[{x:5,y:4,width:1,height:8,layer:1}]}
  assert.deepEqual(placementFrames(b,rules),[])
  b.parts[0].layer=2
  assert.equal(placementFrames(b,rules).length,1)
})

test('an uncapped array has finite frames and scales with count',()=>{
  const b={parts:Array.from({length:400},(_,i)=>part('D'+i,1,1))}
  const frames=placementFrames(b,base)
  assert.ok(frames.length>2 && frames.every(p=>Number.isFinite(area(p)) && area(p)>=400))
  assert.ok(frames.some(p=>p.width>p.height) && frames.some(p=>p.width<p.height))
})

