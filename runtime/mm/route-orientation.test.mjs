import test from 'node:test'
import assert from 'node:assert/strict'
import {orientationOptions,preferOrientation} from './route-orientation.mjs'
const base={parts:[{ref:'R31',x:4,y:4,angle:90}],pads:[
 {ref:'R31',pin:1,x:4,y:3,net:'IO'},{ref:'R31',pin:2,x:4,y:5,net:'VCC'},
 {ref:'U9',x:2,y:6,net:'IO'}]}
const board={tracks:[{net:'IO',x1:4,y1:3,x2:2,y2:5},{net:'IO',x1:2,y1:5,x2:2,y2:6}],vias:[]}
test('rank a reversed resistor using pin distance without changing pin assignments',()=>{
 const [o]=orientationOptions(base,board,{})
 assert.equal(o.angle,270)
 assert.equal(o.board.pads[0].y,5)
 assert.equal(o.board.pads[0].net,'IO')
 assert.equal(base.pads[0].y,3)
 for(const r of [{locks:[{ref:'R31'}]},{protectedNets:['VCC']},{differentialPairs:[{p:'IO'}]}])
  assert.deepEqual(orientationOptions(base,board,r),[])
})
test('shorter diagonal is insufficient if a different net opens or a via is added',()=>{
 const old={board,rating:{stage:'prePour'},placement:{passed:true},prePour:{},issues:[{code:'open',net:'A',severity:'hard'}]}
 const next={...old,board:{tracks:[{x1:4,y1:5,x2:3,y2:6},{x1:3,y1:6,x2:2,y2:6}],vias:[]}}
 assert.ok(preferOrientation(old,next))
 assert.equal(preferOrientation(old,{...next,issues:[{...old.issues[0],net:'B'}]}),false)
 assert.equal(preferOrientation(old,{...next,board:{...next.board,vias:[{}]}}),false)
})
