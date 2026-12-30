import test from 'node:test'
import assert from 'node:assert/strict'
import {onlineManifest,onlineStageCode} from './online-write.mjs'
const call=new (async()=>{}).constructor('eda','__CLI__',onlineStageCode)
const part={ref:'R1',code:'C1',symbol:'s',footprint:'f',uuid:'u',sch:[100,100,0],pcb:[250,300,90],pins:{1:'A',2:'B'}}
function fixture(){
 const writes=[],cs=[]
 const device={uuid:'u',footprintUuid:'f',symbolUuid:'s',otherProperty:{'Supplier Part':'C1',Symbol:'s',Footprint:'f'}}
 const rows=data=>data.map(([type,id,item])=>JSON.stringify({type,id})+'||'+JSON.stringify(item)+'|').join('\n')
 const eda={
  lib_Symbol:{getDocumentSource:async()=>rows([1,2].flatMap(i=>[['PIN',i,{}],['ATTR',i+2,{parentId:i,key:'Pin Number',value:String(i)}]]))},
  lib_Footprint:{getDocumentSource:async()=>rows([2,1].map(i=>['PAD',i,{num:String(i)}]))},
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

import {readFileSync} from 'node:fs'
import {previewOnlineParts} from './online-parts.mjs'
import {compareAssembly} from './online-assembly.mjs'
test('divider uses one verified non-purchased test pad and rejects wrong pad or pin data',async()=>{
 const {eda,writes}=fixture()
 const template=path=>JSON.parse(readFileSync(new URL('../../resources/easyeda/skills/easyeda-eprj3-skill/templates/library/'+path+'.json',import.meta.url)))
 const fp=template('footprint/TP0.5').footprintDoc.join('\n')
 const sym=template('symbol/TEST_POINT').symbolDoc.join('\n')
 const source=doc=>JSON.parse(doc.split('\n')[1].split('||')[1].slice(0,-1)).source.split('|')[0]
 eda.lib_Device.get=async(uuid,libraryUuid)=>({uuid,libraryUuid,name:'Test-Point',association:{
   symbolUuid:source(sym),footprintUuid:source(fp),symbol:{libraryUuid},footprint:{libraryUuid}
 }})
 eda.lib_Device.getByLcscIds=()=>assert.fail('test pads have no supplier ID')
 eda.lib_Footprint={getDocumentSource:async()=>fp}
 eda.lib_Symbol={getDocumentSource:async()=>sym}
 const parts=[{id:'TP1',symbol:'TEST_POINT',footprint:'TP0.5',pins:{1:'MID'}}]
 const lookup=()=>previewOnlineParts(parts,code=>new (async()=>{}).constructor('eda',code)(eda))
 const preview=await lookup()
 assert.deepEqual(preview.unresolved,[])
 const placement={place:{TP1:[150,100,0]}}
 const items=onlineManifest({approved:true,parts,items:preview.items.map(row=>({...row,choice:row.candidates[0].code})),
   schematic:placement,plan:{pcb:placement}})
 const create=eda.sch_PrimitiveComponent.create
 eda.sch_PrimitiveComponent.create=async(...args)=>{
   assert.deepEqual(args.slice(-2),[false,true])
   const c=await create(...args)
   c.getAllPins=async()=>[{getState_PinNumber:()=>1,getState_X:()=>150,getState_Y:()=>100}]
   return c
 }
 eda.sch_Netlist.getNetlist=async()=>({components:[{props:{Designator:'TP1',FootprintName:'Test-Point-0.5mm'},pinInfoMap:[{number:1,net:'MID'}]}]})
 await call(eda,{args:{stage:'schematic',uuid:'p',items}})
 assert.deepEqual(writes,[{line:[150,100,150,70],net:'MID'}])
 const common={ref:'TP1',boardId:'a',uniqueId:'1',footprint:'Test-Point-0.5mm'}
 const pins=[{number:1,net:'MID'}]
 const graph={components:[{...common,pins,addIntoBom:false}],pcbBoards:[{boardId:'a',components:[{...common,pads:pins,x:150,y:100,rotation:0}]}]}
 const check=()=>compareAssembly(graph,parts,{TP1:items[0]})
 assert.equal(check().matched,true)
 graph.components[0].addIntoBom=true
 assert.equal(check().matched,false)
 eda.lib_Footprint.getDocumentSource=async()=>fp.replaceAll('19.685','29.685')
 await assert.rejects(lookup(),/焊盘/)
 eda.lib_Footprint.getDocumentSource=async()=>fp
 eda.lib_Symbol.getDocumentSource=async()=>sym.replaceAll('"value":"1"','"value":"2"')
 await assert.rejects(lookup(),/引脚/)
})
test('library inspection rejects wrong pad numbering before any writing',async()=>{
 const {run,eda,writes}=fixture()
 assert.deepEqual(await run('pins'),[{ref:'R1',code:'C1',pins:['1','2'],pads:['1','2']}])
 const original=eda.lib_Footprint.getDocumentSource
 eda.lib_Footprint.getDocumentSource=async()=>(await original()).replace('"num":"2"','"num":"3"')
 await assert.rejects(run('inspect'),/焊盘/)
 assert.deepEqual(writes,[])
})
