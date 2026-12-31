import test from 'node:test'
import assert from 'node:assert/strict'
import {routePolicy} from './route-policy.mjs'
import {priorityOrder} from './route-tree.mjs'
import {moduleOrder} from './placement-search.mjs'
test('mechanical anchors precede cohesive blocks with stable internal ordering',()=>{
 const parts=['J1','U1','U2','R1','R2','C2'].map(ref=>({ref}))
 const result=moduleOrder(parts,{J1:'B',U1:'A',U2:'B',R1:'A',R2:'B',C2:'B'},p=>p.ref==='J1'?0:2)
 assert.deepEqual(result.map(p=>p.ref),['J1','U2','R2','C2','U1','R1'])
})
test('repair priority cannot displace supplies or split inferred and declared pairs',()=>{
 const b=board('SDA','DP','CLK_P','DN','CLK_N','3V3','VBUS','ADC1','USB_DM','USB_DP')
 const p=routePolicy(b,{...rules,powerNets:['ADC1'],differentialPairs:[{p:'CLK_P',n:'CLK_N'}]})
 const queue=priorityOrder(p.jobs,['SDA','DN','CLK_P','USB_DP'])
 assert.deepEqual(queue.map(t=>t.net),['3V3','VBUS','ADC1','DN','DP','CLK_P','CLK_N','USB_DP','USB_DM','SDA'])
})
const rules={layers:2,minWidth:.2,planes:{}}
const board=(...nets)=>({pads:nets.flatMap(net=>['P9','A'].map(ref=>({ref,pin:net,net}))),
 parts:[{ref:'P9',powerEntry:true},{ref:'A'}]})
test('ground entry from project, no point-to-point earth fallback',()=>{
 const b=board('GND','SDA')
 const r=routePolicy(b,rules)
 assert.deepEqual(r.rules.planes.GND,{layers:[1,2],anchor:'P9.GND',minNeck:.2})
 assert.deepEqual(r.jobs.map(j=>j.net),['SDA'])
 b.parts[1].powerEntry=true
 assert.equal(routePolicy(b,rules).issues[0].code,'groundEntry')
 assert.deepEqual(rules.planes,{})
})
test('isolated, RF, high current, multi-layer require explicit topology',()=>{
 for(const r of [{isolated:true},{highCurrent:true},{rf:true},{layers:4}]){
  assert.equal(routePolicy(board('GND'),{...rules,...r}).issues[0].code,'groundTopology')
 }
 const b=board('AGND','DGND')
 assert.equal(routePolicy(b,rules).issues.length,2)
 const planes={AGND:{layers:[1]},DGND:{layers:[2]}}
 assert.equal(routePolicy(b,{...rules,planes}).groundJobs.length,2)
})
test('special families remain unverified without declared parameters',()=>{
 const b=board('DP','DN','SDA','SCK','XTAL','ADC0','FB','GATE1','RF','VCC')
 const p=routePolicy(b,{...rules,minWidthByNet:{VCC:.6},differentialPairs:[{p:'DP',n:'DN'}]})
 assert.deepEqual(p.jobs.map(j=>j.kind),['usb','usb','i2c','spi','crystal','adc','dcdc','foc','rf','power'])
 assert.equal(p.jobs.at(-1).width,.6)
 assert.ok(p.issues.every(i=>i.severity==='unknown'))
 assert.equal(p.issues.length,10)
 assert.ok(p.rules.protectedNets.includes('DP'))
 assert.ok(p.rules.protectedNets.includes('XTAL'))
})
test('pair inventory and invalid copper layers block routing',()=>{
 const p=routePolicy(board('GND','DP'),{...rules,planes:{GND:{layers:[3]}},differentialPairs:[{p:'DP',n:'DN'}]})
 assert.deepEqual(p.issues.map(i=>i.code),['planeRules','usbReview','pairIncomplete'])
})
