import test from 'node:test'
import assert from 'node:assert/strict'
import {previewOnlineParts} from './online-parts.mjs'
import {WishService} from './wish.mjs'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

const r={symbol:'RES',footprint:'R0603',value:'10k',pins:{1:'IN',2:'OUT'}}
test('online candidates require exact value, footprint and a unique detailed record',async()=>{
 const parts=[{...r,id:'R1'},{...r,id:'R2'},{id:'TP1',footprint:'TP0.5'}]
 const result=await previewOnlineParts(parts,async(code,args)=>{
  assert.deepEqual(args.keywords,['10kΩ 0603'])
  const eda={lib_Device:{
   batchSearchDevices:async()=>[{devices:[1,2,3,4].map(i=>({attributes:{'Supplier Part':'C'+i},footprint:{displayTitle:i===3?'R0805':'R0603'}}))}],
   getByLcscIds:async()=>[4,1,2,4,3].map(i=>({uuid:'u'+i,otherProperty:{'Supplier Part':'C'+i,Symbol:'s',Footprint:'f','Supplier Footprint':'0603','LCSC Part Name':i===2?'110kΩ':'厚膜电阻 10kΩ ±1%'}}))
  }}
  return new (async()=>{}).constructor('eda','__CLI__',code)(eda,{args})
 })
 assert.deepEqual(result.unresolved,['TP1'])
 for(const x of result.items.slice(0,2))assert.deepEqual(x.candidates.map(c=>c.code),['C1'])
})
test('online lookup rejects incomplete replies and cancellation',async()=>{
 await assert.rejects(previewOnlineParts([r],async()=>[]),/不完整/)
 const ctrl=new AbortController()
 await assert.rejects(previewOnlineParts([r],async()=>{ctrl.abort();return [[]]},ctrl.signal),{name:'AbortError'})
})
test('failed online authoring leaves no draft and permits another attempt',async()=>{
 const root=mkdtempSync(join(tmpdir(),'mm-preflight-test-'))
 try{
  let calls=0
  const service=new WishService({root,complete:async()=>{calls++;throw Object.assign(Error('模型离线'),{code:'MM_MODEL_REFUSED'})}})
  service.recipes=[]
  for(let i=0;i<2;i++)await assert.rejects(service.prepareOnlineWish({},'分压器','RC'),/模型离线/)
  assert.equal(calls,2)
  assert.deepEqual(readdirSync(root),[])
 }finally{rmSync(root,{recursive:true,force:true})}
})
test('network loss does not send a repair request to an unreachable model',async()=>{
 const root=mkdtempSync(join(tmpdir(),'mm-outage-'))
 try{
  let calls=0
  const service=new WishService({root,complete:async()=>{calls++;throw TypeError('fetch failed')}})
  service.recipes=[]
  await assert.rejects(service.prepareOnlineWish({},'分压器','RC'),/无法连接云端模型/)
  assert.equal(calls,1)
 }finally{rmSync(root,{recursive:true,force:true})}
})
test("official divider geometry uses both recommended arms for non-half ADC goals",async()=>{
 const root=mkdtempSync(join(tmpdir(),"mm-ratio-"))
 try {
  const plan={recipe:"divider",inputVoltage:5,set:{upperR:"15k",lowerR:"10k"},pcb:{place:{R1:[200,200,0],R2:[450,300,0],TP1:[700,200,0]}}}
  const service=new WishService({root,complete:async()=>JSON.stringify(plan)})
  const result=await service.prepareOnlineWish({},"把 5V 降到 2V 给 ADC 采样","ADC")
  assert.deepEqual(result.plan.proposal.request,{analysis:"divider-dc",vin:5,r1:15000,r2:10000})
  const parts=result.prepared.skeleton.parts
  assert.equal(parts.find(p=>p.id==="R1").value,"15k")
  assert.equal(parts.find(p=>p.id==="TP1").value,"DIV_OUT")
  assert.equal(parts.find(p=>p.id==="R1").pins[2],parts.find(p=>p.id==="R2").pins[1])
 } finally {rmSync(root,{recursive:true,force:true})}
})
