import test from 'node:test'
import assert from 'node:assert/strict'
import {orientationOptions,preferOrientation} from './route-orientation.mjs'
import {comparePcb} from './pcb-loop.mjs'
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
test('recovering a net outweighs extra copper but never a new clearance failure',()=>{
 const rating={stage:'prePour',fingerprint:'same',checks:{locks:true},notApplicable:[],passed:false,blockers:['open'],missing:[],gatesPassed:false}
 const make=nets=>({board,rating,placement:{passed:true},prePour:{},issues:nets.map(net=>({code:'open',net,severity:'hard'}))})
 const old=make(['A','B']),next=make(['A'])
 next.board={...board,vias:[{},{}]}
 assert.ok(preferOrientation(old,next))
 next.issues.push({net:'A',severity:'hard',code:'routeFailed'})
 assert.ok(comparePcb(next,old)<0)
 next.issues.push({net:'C',severity:'hard',code:'clearance'})
 assert.ok(comparePcb(next,old)>0)
 assert.equal(preferOrientation(old,next),false)
})
test('shorter diagonal is insufficient if a different net opens or a via is added',()=>{
 const old={board,rating:{stage:'prePour'},placement:{passed:true},prePour:{},issues:[{code:'open',net:'A',severity:'hard'}]}
 const next={...old,board:{tracks:[{x1:4,y1:5,x2:3,y2:6},{x1:3,y1:6,x2:2,y2:6}],vias:[]}}
 assert.ok(preferOrientation(old,next))
 assert.equal(preferOrientation(old,{...next,issues:[{...old.issues[0],net:'B'}]}),false)
 assert.equal(preferOrientation(old,{...next,board:{...next.board,vias:[{}]}}),false)
})
