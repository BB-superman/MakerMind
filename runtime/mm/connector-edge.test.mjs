import test from 'node:test'
import assert from 'node:assert/strict'
import {placementFrames} from './placement-frames.mjs'
import {generatePlacements} from './placement-search.mjs'
import {measurePlacement,edgeOverhang,topOverhang} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-placement.mjs'

for(const [side,x,y,angle] of [['top',5,1,0],['right',9,5,90],['bottom',5,9,180],['left',1,5,270]]){
 test('only the locked shell may cross the '+side+' edge',()=>{
  const pose={ref:'J1',layer:1,x,y,angle}
  const p={...pose,width:4,height:3}
  const board={width:10,height:10,parts:[p],pads:[{...pose,pin:1,net:'A',width:1.6,height:1,shape:'rect'}]}
  const rules={minEdge:.25,minClearance:.25,locks:[pose],fixedSize:{width:10,height:10},
   access:[{ref:'J1',side,width:4,angle,depth:0}],
   bodyOverhangs:[{ref:'J1',source:'drawing',side,angle,maxMm:.5,minPadEdgeMm:.5}]}
  const result=edgeOverhang(p,rules,board.pads,board)
  assert.equal(result.side,side)
  assert.ok(Math.abs(result.padEdge-.5)<1e-8)
  assert.equal(!!topOverhang(p,rules,board.pads),side==='top')
  const audit=measurePlacement(board,rules)
  assert.deepEqual(audit.issues.filter(i=>i.severity==='hard'),[])
  assert.ok(Math.abs(audit.measurements.edges[0][side]+.5)<1e-8)
  assert.deepEqual(placementFrames(board,rules),[rules.fixedSize])
  assert.ok(placementFrames(board,{...rules,fixedSize:undefined}).length)
  const candidates=generatePlacements(board,rules,{limit:0})
  assert.equal(candidates.filter(c=>c.feasible).length,4)
  for(const c of candidates)assert.equal(c.board.parts[0].angle,angle)
  for(const change of [
   (b,r)=>r.locks[0].angle+=90,(b,r)=>r.locks[0].layer=2,(b,r)=>r.locks[0].x+=.01,
   (b,r)=>r.bodyOverhangs[0].side=side==='left'?'right':'left',
   (b,r)=>r.bodyOverhangs[0].maxMm=.49,(b,r)=>r.bodyOverhangs[0].source='',
   (b,r)=>r.bodyOverhangs.push(r.bodyOverhangs[0]),
   b=>b.pads[0].angle+=90,b=>b.pads.push({...b.pads[0],x:0,y:0})
  ]){
   const [b,r]=structuredClone([board,rules])
   change(b,r)
   assert.ok(measurePlacement(b,r).issues.some(i=>i.severity==='hard'))
   assert.deepEqual(placementFrames(b,r),[])
  }
 })
}

test('locked connector overhang is directional and does not exempt copper',()=>{
 const pose={ref:'J',layer:1,x:5,y:1,angle:0}
 const board={width:10,height:10,parts:[{...pose,width:4,height:3}],pads:[{...pose,width:1,height:1}]}
 const rules={fixedSize:{width:10,height:10},minEdge:.25,minClearance:.25,locks:[pose],
   bodyOverhangs:[{ref:'J',source:'mount drawing',side:'top',angle:0,maxMm:.5,minPadEdgeMm:.5}]}
 const pass=(b,r)=>!measurePlacement(b,r).issues.some(i=>i.code==='edge')
 assert.ok(pass(board,rules))
 assert.equal(placementFrames(board,rules).length,1)
 for(const change of [
  (b,r)=>r.locks=[],(b,r)=>r.bodyOverhangs=[],(b,r)=>r.bodyOverhangs[0].maxMm=.49,
  b=>b.parts[0].angle=180,b=>b.pads[0].y=.99,b=>b.pads=[],b=>b.parts[0].width=10
 ]){
  const [b,r]=structuredClone([board,rules])
  change(b,r)
  assert.equal(pass(b,r),false)
 }
})
