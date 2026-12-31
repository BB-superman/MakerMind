import test from 'node:test'
import assert from 'node:assert/strict'
import {routePolicy} from './route-policy.mjs'
import {routeTree} from './route-tree.mjs'
import {findPath} from './path-search.mjs'
const rules={minWidth:.2,minClearance:.2,layers:2,maxVias:0,gridMm:.25}
const pads=(net,y)=>[2,8].map((x,i)=>({net,x,y,ref:net+i,pin:1,width:.5,height:.5,layer:1}))
const board={width:10,height:12,tracks:[],vias:[]}

test('USB DM paired only for routing, no implicit approval of electrical properties',()=>{
 const policy=routePolicy({...board,pads:['USB_DM','USB_DP','DN','DP'].flatMap((n,i)=>pads(n,i+2))},rules)
 assert.deepEqual(policy.jobs[0].pair,{p:'USB_DP',n:'USB_DM',inferred:true})
 assert.equal(policy.jobs[2].pair.n,'DN')
 assert.equal(policy.issues.filter(i=>i.code==='usbReview'&&i.required.includes('pair')).length,4)
 assert.equal(policy.rules.differentialPairs,undefined)
 const ambiguous=routePolicy({...board,pads:['USB_DM','USB_DP','USB_DN'].flatMap((n,i)=>pads(n,i+2))},rules)
 assert.ok(ambiguous.jobs.every(j=>!j.pair))
})

test('real search reports obstructing copper on the correct layer',()=>{
 const [start,end]=pads('X',5),hits=new Set()
 const tracks=[1,2].map(layer=>({net:'wall'+layer,x1:5,x2:5,y1:0,y2:12,width:.5,layer}))
 const result=findPath({...board,tracks},{...rules,maxExpanded:300,onCopperBlock:n=>hits.add(n)},{net:'X',start,end,width:.2})
 assert.ok(result.reason)
 assert.deepEqual([...hits],['wall1'])
})

test('one rip-up budget goes to actual obstruction even off the direct line',()=>{
 const b={...board,pads:[...pads('near',5.5),...pads('far',8),...pads('X',5)]}
 const result=routeTree(b,routePolicy(b,rules),(current,r,{net,start,end})=>{
  if(net==='X'&&current.tracks.some(t=>t.net==='far')){
   r.onCopperBlock('far',4,8,1)
   return {reason:'SEARCH_LIMIT'}
  }
  return {tracks:[{net,x1:start.x,y1:start.y,x2:end.x,y2:end.y,width:.2,layer:1}],vias:[]}
 },{ripLimit:1})
 assert.equal(result.events.at(-1).displaced,'far')
 assert.deepEqual(result.failures,[])
})
test('a budget miss without copper interference reverses the leg before any displacement',()=>{
 const b={...board,pads:pads('X',4)}
 const result=routeTree(b,routePolicy(b,rules),(current,r,{net,start,end})=>{
  if(start.x<end.x)return {reason:'SEARCH_LIMIT'}
  return {tracks:[{net,x1:start.x,y1:start.y,x2:end.x,y2:end.y,width:.2,layer:1}],vias:[]}
 },{ripLimit:1})
 assert.deepEqual(result.events.map(e=>e.action),['reverseSearch','route'])
 assert.deepEqual(result.failures,[])
})

test('paired search reverses and re-samples before displacing power copper',()=>{
 const b={...board,pads:[...pads('VBUS',2),...pads('USB_DM',4),...pads('USB_DP',5)]}
 const probes=[]
 const result=routeTree(b,routePolicy(b,rules),(current,r,{net,start,end,width})=>{
  assert.equal(width,rules.minWidth)
  assert.equal(r.minClearance,rules.minClearance)
  if(net!=='VBUS'){
   assert.equal(current.tracks[0].net,'VBUS')
   probes.push([net,start.x,r.gridMm])
   if(r.gridMm===rules.gridMm){
    r.onCopperBlock('VBUS',3,2,1)
    return {reason:'SEARCH_LIMIT',expanded:2}
   }
  }
  return {tracks:[{net,x1:start.x,y1:start.y,x2:end.x,y2:end.y,width,layer:1}],vias:[],expanded:1}
 },{ripLimit:1})
 assert.deepEqual(probes,['USB_DM','USB_DP'].flatMap(n=>[[n,2,.25],[n,8,.4]]))
 assert.deepEqual(result.failures,[])
 assert.equal(result.expanded,7)
})

test('two-terminal pair uses shorter span only as a tie breaker',()=>{
 const dm=pads('USB_DM',4),dp=pads('USB_DP',5)
 dp[1].x=6
 const b={...board,pads:[...dm,...dp]}
 const order=names=>routeTree(b,routePolicy(b,rules),findPath,{order:names}).events.map(e=>e.net)
 assert.deepEqual(order([]),['USB_DP','USB_DM'])
 assert.deepEqual(order(['USB_DM']),['USB_DM','USB_DP'])
})
