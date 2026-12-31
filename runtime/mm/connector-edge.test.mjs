import test from 'node:test'
import assert from 'node:assert/strict'
import {placementFrames} from './placement-frames.mjs'
import {measurePlacement} from '../../resources/easyeda/skills/makermind-hardware/scripts/measure-placement.mjs'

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
