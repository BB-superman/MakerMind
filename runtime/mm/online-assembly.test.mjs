import test from 'node:test'
import assert from 'node:assert/strict'
import {compareAssembly,verifyOnlineAssembly} from './online-assembly.mjs'

function fixture(){
 const common={boardId:'a',ref:'R1',uniqueId:'gge1',footprint:'R0603',supplierId:'C25804'}
 const pins=[{number:'1',net:'IN'},{number:'2',net:'OUT'}]
 const symbol={...common,otherProperty:{Value:'10kΩ'},pins}
 const layout={...common,pads:structuredClone(pins).reverse()}
 const graph={components:[symbol],pcbBoards:[{boardId:'a',components:[layout]}]}
 const parts=[{id:'R1',symbol:'RES',value:'10k',pins:{1:'IN',2:'OUT'}}]
 const selected={R1:{code:'C25804',packageName:'R0603'}}
 return {symbol,layout,graph,check:()=>compareAssembly(graph,parts,selected)}
}
test('assembly checks the recipe independently of agreement between schematic and board',()=>{
 const {symbol,layout,check}=fixture()
 assert.equal(check().matched,true)
 symbol.pins[0].net=layout.pads[1].net='GND'
 assert.equal(check().matched,false)
 assert.deepEqual(check().evidence,[{ref:'R1',number:'2',net:'OUT'}])
})
test('reject ambiguous or missing pads, wrong identity, footprint, value and extra parts',()=>{
 for(const mutate of [
  x=>x.layout.pads.push(x.layout.pads[0]),x=>x.layout.pads.pop(),
  x=>x.layout.uniqueId='',x=>x.symbol.supplierId='C999',x=>x.layout.footprint='R0402',
  x=>x.symbol.otherProperty.Value='1kΩ',x=>x.symbol.pins[0].noConnected=true,
  x=>x.graph.components.push({...x.symbol,ref:'R2'}),x=>x.graph.components.push(x.symbol)
 ]){
  const x=fixture()
  mutate(x)
  assert.equal(x.check().matched,false)
 }
 assert.throws(()=>verifyOnlineAssembly({project:{uuid:'other'}},{uuid:'mine'}),/工程标识/)
})

import {recoverOnline} from './online-generation.mjs'
test('read-only recovery rejects an active writer, disconnected reader and switched session',async()=>{
 const list={approved:true,parts:[{id:'R1',pins:{1:'A',2:'B'}}],
  items:[{id:'R1',choice:'C1',candidates:[{code:'C1',symbol:'s',footprint:'f',uuid:'d',packageName:'R0603'}]}],
  schematic:{place:{R1:[100,100,0]}},plan:{pcb:{place:{R1:[200,300,0]}}}}
 const write={uuid:'p',sessionId:'writer',list}
 const rows=[{sessionId:'writer',status:'alive'}]
 let calls=0
 const reader={selected:'read',status:()=>({selected:reader.selected,uuid:'p',path:''}),
  listSessions:async()=>rows,projectGraph:async()=>{calls++;reader.selected='switched';return {}}}
 const recover=()=>recoverOnline(reader,write,AbortSignal.timeout(1000))
 await assert.rejects(recover(),/写入会话/)
 rows.length=0
 await assert.rejects(recover(),/未连接/)
 assert.equal(calls,0)
 rows.push({sessionId:'read',mode:'ONLINE',status:'alive'})
 await assert.rejects(recover(),/请打开/)
 assert.equal(calls,1)
})
