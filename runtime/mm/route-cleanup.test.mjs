import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanRoutes} from './route-cleanup.mjs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {skillsDirectory} from './skills.mjs'
const {measureRouting}=await import(pathToFileURL(join(skillsDirectory(),'makermind-hardware','scripts','measure-routing.mjs')))

const r={layers:2,minClearance:.2,minWidth:.15,maxDiagonalMm:2,minSegmentMm:.2,highSpeed:[],differentialPairs:[],planes:{}}
const t=(x1,y1,x2,y2,layer=1,net='A')=>({x1,y1,x2,y2,layer,net,width:.2})
const via=(x,y)=>({x,y,diameter:.6,drill:.3,net:'A'})
const board=(tracks,ends,vias=[])=>({width:20,height:20,tracks,vias,
  pads:ends.map(([x,y,layer=1,net='A'],i)=>({x,y,layer,net,ref:'U'+i,pin:1}))})
function clean(b) {
  const saved=structuredClone(b)
  const out=cleanRoutes(b,r)
  assert.deepEqual(b,saved)
  assert.deepEqual(out.issues,measureRouting(out.board,r).issues)
  assert.ok(out.changes.length)
  assert.ok(!out.issues.some(i=>['PAD_ANCHOR','DISJOINT_COPPER','COPPER_SHORT','CLEARANCE'].includes(i.code)))
  assert.deepEqual(cleanRoutes(out.board,r).changes,[])
  return out
}
test('zero, reversed duplicate, partial retrace, collinear fragment and isolated residue are audited',()=>{
  const b=board([t(1,2,5,2),t(5,2,1,2),t(5,2,5,2),t(4,2,7,2),t(7,2,7.1,2),t(12,2,14,2)],
    [[1,2],[7.1,2]])
  const out=clean(b)
  assert.equal(out.board.tracks.length,1)
  for (const k of ['zero','duplicate','overlap','collinear','isolated']) assert.ok(out.changes.some(c=>c.kind===k),k)
  assert.equal(out.changes.reduce((n,c)=>n+c.removed.tracks.length-c.added.tracks.length,0),5)
})
test('right angle, acute turn and continuous long diagonal receive physical chamfers',()=>{
  for (const tracks of [[t(2,2,9,2),t(9,2,9,9)],[t(2,2,12,2),t(12,2,9,5)],
    [t(2,2,5,5),t(5,5,9,9)]]) {
    const last=tracks.at(-1)
    const out=clean(board(tracks,[[2,2],[last.x2,last.y2]]))
    assert.deepEqual(out.issues,[])
    assert.ok(out.board.tracks.some(x=>x.x1===x.x2||x.y1===x.y2))
  }
})
test('different-net pad envelopes block both elbow orders and preserve the failed measurement',()=>{
  const b=board([t(2,2,9,9)],[[2,2],[9,9],[6,2.6,1,'B'],[2.6,6,1,'C']])
  for (const p of b.pads.slice(2)) Object.assign(p,{width:1,height:1})
  const out=cleanRoutes(b,r)
  assert.deepEqual(out.board,b)
  assert.ok(out.issues.some(i=>i.code==='LONG_DIAGONAL'))
})
test('valid through transition and terminal-bearing branch survive; same-layer via and dangling tail disappear',()=>{
  const b=board([t(2,2,6,2),t(6,2,10,2),t(6,2,6,7),t(10,2,12,2,2),t(8,2,8,4)],
    [[2,2],[6,7],[12,2,2]],[via(10,2),via(4,2)])
  const out=clean(b)
  assert.deepEqual(out.board.vias,[via(10,2)])
  assert.equal(out.board.tracks.length,4)
  assert.ok(out.board.tracks.some(x=>x.y2===7))
  assert.ok(out.changes.some(c=>c.kind==='tail'))
})
test('do not discard a one-layer via if a pad on the other layer needs its barrel',()=>{
  const b=board([t(2,2,6,2)],[[2,2],[6,2,2]],[via(6,2)])
  assert.deepEqual(cleanRoutes(b,r).board,b)
})
test('test, antenna, locked, differential, high-speed, plane and special nets are never rewritten',()=>{
  const b=board([t(2,2,6,2),t(2,2,6,2)],[[2,2],[6,2]])
  for (const ext of [{differentialPairs:[{p:'A',n:'B'}]},{highSpeed:[{net:'A'}]},
    {planes:{A:{}}},{protectedNets:['A']},{specialNets:['A']},{antennaNets:['A']},{testNets:['A']}])
    assert.deepEqual(cleanRoutes(b,{...r,...ext}).board,b)
  for (const props of [{test:true},{antenna:true},{testPoint:true},{locked:true},{purpose:'thermal'}]) {
    const x={...b,vias:[{...via(4,2),...props}]}
    assert.deepEqual(cleanRoutes(x,r).board,x)
  }
})
test('incomplete or disconnected nets retain evidence',()=>{
  const b=board([t(2,2,6,2),t(2,2,6,2)],[[2,2],[9,2]])
  assert.deepEqual(cleanRoutes(b,r).board,b)
  assert.deepEqual(cleanRoutes(b,{}).board,b)
  assert.deepEqual(cleanRoutes({...b,pads:[]},r).changes,[])
})
test('roll back an otherwise valid chamfer if it adds a body crossing',()=>{
  const b=board([t(2,2,9,9)],[[2,2],[9,9]])
  b.parts=[{ref:'X',x:6,y:2,width:1,height:1,layer:1}]
  assert.deepEqual(clean(b).issues,[])
  b.parts.push({ref:'Y',x:2,y:6,width:1,height:1,layer:1})
  const result=cleanRoutes(b,r)
  assert.deepEqual(result.changes,[])
  assert.deepEqual(result.board,b)
  assert.ok(result.issues.some(i=>i.code==='LONG_DIAGONAL'))
})
