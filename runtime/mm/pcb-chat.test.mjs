import test from 'node:test'
import assert from 'node:assert/strict'
import {gateway} from './model.mjs'

test('gateway retains read-only demand handling and PCB instructions, excludes task control',async t=>{
 const post=globalThis.fetch
 const sent=[]
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(String(url),'https://example.invalid/v1/chat/completions')
  sent.push(JSON.parse(opts.body).messages)
  return new Response('{}',{headers:{'Content-Type':'application/json'}})
 })
 const cfg={model:'fixture',id:'test',key:'offline-fixture',base:'https://example.invalid/v1',capability:'chat'}
 const turn={kind:'existing',mode:'discussion',type:'requirements',queryText:'优化铺铜与回流'}
 const g=await gateway(()=>[cfg],{},async()=>true,{conversations:{take:()=>turn}})
 t.after(()=>g.server.close())
 for(const type of ['requirements','control']){
  turn.type=type
  const response=await post(g.url+'/test/v1/chat/completions',{method:'POST',
   headers:{authorization:'Bearer '+g.token},
   body:JSON.stringify({model:cfg.model,messages:[{role:'user',content:turn.queryText}]})})
  assert.equal(response.status,200,await response.text())
 }
 assert.match(sent[0][0].content,/\[H6\]/)
 assert.match(sent[0][1].content,/不执行工程修改/)
 assert.ok(!sent[1].some(m=>m.content.includes('[H6]')))
})
