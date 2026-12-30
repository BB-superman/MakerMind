import test from 'node:test'
import assert from 'node:assert/strict'
import {onlineManifest,onlineStageCode} from './online-write.mjs'
const call=new (async()=>{}).constructor('eda','__CLI__',onlineStageCode)
const part={ref:'R1',code:'C1',symbol:'s',footprint:'f',uuid:'u',sch:[100,100,0],pcb:[250,300,90],pins:{1:'A',2:'B'}}
function fixture(){
 const writes=[],cs=[]
 const device={uuid:'u',footprintUuid:'f',symbolUuid:'s',otherProperty:{'Supplier Part':'C1',Symbol:'s',Footprint:'f'}}
 const eda={
  lib_Device:{getByLcscIds:async()=>[device]},
  dmt_Project:{getCurrentProjectInfo:async()=>({uuid:'p'})},
  dmt_Board:{getAllBoardsInfo:async()=>[{schematic:{uuid:'sch',page:[{uuid:'page'}]},pcb:{uuid:'pcb'}}]},
  dmt_EditorControl:{openDocument:async t=>t,activateDocument:async t=>{eda.target=t},waitForDocumentReady:async()=>true},
  dmt_SelectControl:{getCurrentDocumentInfo:async()=>({uuid:eda.target,parentProjectUuid:'p'})},
  sch_PrimitiveComponent:{getAll:async()=>cs,create:async(d,x,y)=>{
    const c={getState_X:()=>x,getState_Y:()=>y,getState_Designator:()=>c.ref,getAllPins:async()=>[1,2].map(n=>({
      getState_PinNumber:()=>n,getState_X:()=>x+(n===1?-20:20),getState_Y:()=>y
    }))}
    cs.push(c)
    return c
  },modify:async(c,m)=>c.ref=m.designator},
  sch_PrimitiveWire:{getAll:async()=>[],create:async(line,net)=>writes.push({line,net})},
  sch_Document:{save:async()=>true},
  sch_Netlist:{getNetlist:async()=>({components:[{props:{Designator:'R1','Supplier Part':'C1'},pinInfoMap:[{number:1,net:'A'},{number:2,net:'B'}]}]})}
 }
 return {eda,writes,run:stage=>call(eda,{args:{stage,uuid:'p',items:[part]}})}
}
test('serialized host uses actual pin endpoints and refuses to repeat a populated schematic',async()=>{
 const {run,writes}=fixture()
 assert.equal((await run('schematic')).count,1)
 assert.deepEqual(writes,[{line:[80,100,50,100],net:'A'},{line:[120,100,150,100],net:'B'}])
 await assert.rejects(run('schematic'),/非空/)
})
test('only missing library rows are retried and changed identity stops before writing',async()=>{
 const {run,eda}=fixture()
 const get=eda.lib_Device.getByLcscIds
 let count=0
 eda.lib_Device.getByLcscIds=async()=>++count===1?[]:get()
 assert.equal(await run('inspect'),true)
 assert.equal(count,2)
 eda.lib_Device.getByLcscIds=async()=>[{...((await get())[0]),uuid:'other'}]
 await assert.rejects(run('inspect'),/变化/)
 assert.throws(()=>onlineManifest({approved:false}),/确认/)
})
test('project or document changes and wrong readback stop generation',async()=>{
 const a=fixture()
 a.eda.dmt_Project.getCurrentProjectInfo=async()=>({uuid:'other'})
 await assert.rejects(a.run('schematic'),/切换/)
 const b=fixture()
 b.eda.dmt_SelectControl.getCurrentDocumentInfo=async()=>({uuid:'other'})
 await assert.rejects(b.run('pcb'),/切换/)
 const c=fixture()
 c.eda.sch_Netlist.getNetlist=async()=>({components:[]})
 await assert.rejects(c.run('schematic'),/网表/)
})
