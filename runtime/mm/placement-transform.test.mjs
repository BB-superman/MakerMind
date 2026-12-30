import test from 'node:test'
import assert from 'node:assert/strict'
import {placementBounds,transformPart} from './placement-transform.mjs'

function sample() {
  return {
    parts:[{ref:'J',x:10,y:8,width:6,height:2,angle:90,layer:2,footprint:'F'},
      {ref:'X',x:0,y:0,width:1,height:1,layer:1}],
    pads:[
      {ref:'J',pin:1,net:'A',x:10,y:12,width:1,height:4,angle:120,layer:2},
      {ref:'X',pin:1,net:'A',x:0,y:0,width:1,height:1,layer:1},
      {ref:'J',pin:2,net:'G',x:9,y:7,width:2,height:2,shape:'circle',drill:1,layer:1}
    ]
  }
}

test('absolute target pose uses delta from original, preserving nets, pin order and layers',()=>{
  const board=sample(),before=structuredClone(board)
  const {part,pads}=transformPart(board,'J',5,6,0)
  assert.deepEqual(part,{...board.parts[0],x:5,y:6,angle:0})
  assert.deepEqual(pads,[{...board.pads[0],x:9,y:6,angle:30},{...board.pads[2],x:4,y:7,angle:270}])
  assert.deepEqual(board,before)
  assert.notEqual(pads[0],board.pads[0])
  assert.deepEqual(transformPart(board,'J',5,6,360).pads,pads)
})

test('arbitrary and negative angles preserve absolute offsets after inverse transform',()=>{
  const board=sample()
  for (const target of [-30,17.5,450]) {
    const {part,pads}=transformPart(board,'J',-7,8,target)
    const inverse=transformPart({parts:[part],pads},'J',10,8,90)
    for (const [i,expected] of [board.pads[0],board.pads[2]].entries()) {
      const p=inverse.pads[i]
      assert.ok(Math.hypot(p.x-expected.x,p.y-expected.y)<1e-12)
      assert.equal(p.angle,expected.angle??0)
    }
  }
})

test('body and protruding pads bound exact quarter turns and arbitrary rectangles',()=>{
  const {part,pads}=transformPart(sample(),'J',5,6,0)
  assert.deepEqual(placementBounds(part),{left:2,right:8,top:5,bottom:7})
  const bounds=placementBounds(part,pads)
  assert.equal(bounds.left,2)
  assert.ok(Math.abs(bounds.right-(10+Math.sqrt(3)/4))<1e-12)
  assert.ok(Math.abs(bounds.top-(6-0.25-Math.sqrt(3)))<1e-12)
  assert.equal(bounds.bottom,8) // circular pad at y=7 extends below the rotated rectangle
  const translated=transformPart(sample(),'J',0,0)
  assert.deepEqual(placementBounds(translated.part),{left:-1,right:1,top:-3,bottom:3})
})

test('circular pad bounds do not expand on rotation; unpadded bodies remain placeable',()=>{
  const part={ref:'M',x:0,y:0,width:2,height:2,angle:45}
  const {pads}=transformPart({parts:[part]},'M',0,0,0)
  assert.deepEqual(pads,[])
  const bounds=placementBounds(part,[{x:3,y:1,width:2,height:2,angle:45,shape:'circle'}])
  assert.equal(bounds.right,4)
  assert.equal(bounds.bottom,2)
  assert.ok(Math.abs(bounds.top+Math.SQRT2)<1e-12)
})

test('unknown and ambiguous parts, bad poses and missing dimensions fail explicitly',()=>{
  const board=sample()
  assert.throws(()=>transformPart(board,'?',0,0,0),RangeError)
  assert.throws(()=>transformPart(board,'J',NaN,0,0),RangeError)
  assert.throws(()=>placementBounds(board.parts[0],[{x:1,y:1}]),RangeError)
  board.parts.push(board.parts[0])
  assert.throws(()=>transformPart(board,'J',0,0,0),RangeError)
})
