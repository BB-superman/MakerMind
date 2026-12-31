import assert from 'node:assert/strict'
import test from 'node:test'
import {findPath} from './path-search.mjs'

// R13 is boxed between the antenna, the mounting boss, and its own supply
// pin. The other side of the PCB has room only after a legal via escape.
const rules={layers:2,minEdgeMm:.254,minClearance:.254,minWidth:.254,
 viaDiameter:.6096,viaDrill:.3048,maxExpanded:3000,maxDiagonalMm:3,
 keepouts:[{x:2.8575,y:17.36,width:5.715,height:15.24},{x:2.9,y:29.3,width:5,height:5}]}
function trial(dx,maxExpanded=3000){
 const start={ref:'R13',pin:'1',net:'UNIT',x:.9620504+dx,y:26.0631968,
   width:.8064754,height:.8640064,shape:'rect',layer:1}
 const supply={...start,pin:'2',net:'3V3',x:2.4685244+dx}
 const end={ref:'SW3',pin:'4',net:'UNIT',x:6.5095,y:30.84,angle:90,
   width:1.524,height:1.27,shape:'rect',layer:1}
 const gnd={...end,pin:'2',net:'GND',y:25.76}
 const board={width:27.7,height:32.2,pads:[start,supply,end,gnd]}
 return findPath(board,{...rules,maxExpanded},{net:'UNIT',start,end,history:()=>0})
}

test('local exhaustion identifies the trapped source and the missing space for a via',()=>{
 const failed=trial(0)
 assert.equal(failed.reason,'NO_PATH')
 const [pin]=failed.blockedTerminals
 assert.equal(pin.code,'TRAPPED_PAD_ESCAPE')
 assert.equal(pin.ref,'R13')
 assert.ok(pin.maxReachMm<1)
 assert.ok(Math.abs(pin.minimumShiftMm-.5587873)<1e-7)
 assert.equal(trial(.508).reason,'NO_PATH')
 const route=trial(.762)
 assert.equal(route.reason,undefined)
 assert.equal(route.vias.length,2)
 assert.ok(route.vias[0].x>=rules.minEdgeMm+rules.viaDiameter/2)
 assert.ok(route.vias[0].x<=.9620504+.762-.8064754/2-rules.minClearance-rules.viaDiameter/2)
})

test('an interrupted escape search is not a trapped pad',()=>{
 const limited=trial(0,2)
 assert.equal(limited.reason,'SEARCH_LIMIT')
 assert.equal(limited.blockedTerminals,undefined)
})
