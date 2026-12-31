import assert from 'node:assert/strict'
import test from 'node:test'
import {measureServicePaths} from './service-path.mjs'

function fixture(){
 const pair={kind:'filter',a:{ref:'C1',pin:1},b:{ref:'U1',pin:2},maxDistance:11}
 const rules={minWidth:.2,minClearance:.2,layers:2,minEdge:.2,gridMm:.5,criticalPairs:[pair]}
 const pad=(ref,pin,x)=>({ref,pin,x,y:4,net:'V',width:.6,height:.6,layer:1})
 const board={width:12,height:8,pads:[pad('C1',1,1),pad('U1',2,11)],tracks:[],vias:[],parts:[]}
 return {board,rules,pair,run:()=>measureServicePaths(board,rules)[0]}
}
test('center, rotated rectangle and round pad edges, and independent manual limits',()=>{
 const {board,rules,pair,run}=fixture()
 Object.assign(board.pads[0],{width:1.8,height:.8,angle:90})
 board.pads[1].shape='circle'
 rules.datasheetPairs=[{a:pair.b,b:pair.a,maxDistance:9,evidence:'sheet §4'},
  {...pair,net:'WRONG',maxDistance:1,evidence:'other'}]
 const original=structuredClone(board)
 const r=run()
 assert.equal(r.centerMm,10)
 assert.ok(Math.abs(r.edgeMm-9.3)<1e-8)
 assert.equal(r.maxDistanceMm,9)
 assert.equal(r.withinLimit,false)
 assert.deepEqual(r.datasheet,[{source:'sheet §4',maxDistanceMm:9}])
 assert.equal(r.vias,0)
 assert.deepEqual(board,original)
})
test('direct foreign pad forces detour despite acceptable center distance',()=>{
 const {board,run}=fixture()
 assert.equal(run().pathMm,10)
 const p={...board.pads[0],ref:'U1',pin:3,net:'GND',x:5,y:4,layer:2}
 board.pads.push(p)
 assert.equal(run().obstacles.length,0)
 p.layer=1
 const r=run()
 assert.equal(r.withinLimit,true)
 assert.ok(r.pathMm>10)
 assert.equal(r.obstacles[0].pin,3)
 assert.equal(r.returnVerified,false)
 assert.ok(r.unknown.includes('datasheet'))
})
test('layer transitions, limited budget, and cancellation do not fabricate lengths',()=>{
 const {board,rules,run}=fixture()
 rules.routeKeepouts=[{x:6,y:4,width:1,height:8,layer:1}]
 assert.equal(run().vias,2)
 rules.maxExpanded=1
 assert.equal(run().pathMm,null)
 assert.equal(run().reason,'SEARCH_LIMIT')
 assert.throws(()=>measureServicePaths(board,rules,{signal:AbortSignal.abort()}),{name:'AbortError'})
})
test('ambiguous pins and unsupported geometry fail explicitly, service plane declarations are not proof',()=>{
 const {board,rules,pair,run}=fixture()
 rules.engineering={electrical:{loops:[{capacitor:pair.a,host:pair.b,net:'V',returnNet:'G',
  returnPins:[{ref:'C1',pin:2},{ref:'U1',pin:3}]}]}}
 assert.equal(run().returnNet,'G')
 assert.equal(run().returnVerified,false)
 assert.ok(run().unknown.includes('returnPins'))
 board.pads.push({...board.pads[0],pin:2,y:2,net:'G'},{...board.pads[1],pin:3,y:2,net:'G'})
 assert.equal(run().returnPins.length,2)
 assert.equal(run().unknown.includes('returnPins'),false)
 board.pads.push({...board.pads[1]})
 assert.equal(run().reason,'SERVICE_PIN_UNKNOWN')
 board.pads.pop()
 board.pads[1].shape='oval'
 assert.equal(run().reason,'UNSUPPORTED_PAD')
})
test('service route respects mechanical holes and does not replace existing same-net traces',()=>{
 const {board,run}=fixture()
 board.holes=[{x:6,y:4,drill:2.2,plated:false}]
 assert.ok(run().pathMm>10)
 board.tracks.push({net:'V',layer:1,x1:1,y1:4,x2:3,y2:4,width:.2})
 assert.equal(run().reason,'EXISTING_COPPER')
})
