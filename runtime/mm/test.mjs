import test from "node:test"
import assert from "node:assert/strict"
import {EasyEdaCliAdapter} from './eda.mjs'
import {execute,tools} from './tools.mjs'
import {gateway,endpoint} from './model.mjs'
test('multi-window selection, invalidation, disconnection and CLI allowlist',async()=>{
 let rows=['a','b'], doc=0
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
 if(args[0]==='--help')return '4.1.140'
 if(args[0]==='session')return rows.map(sessionId=>({sessionId,status:'alive',title:'test'}))
 return {uuid:'p',document:String(doc++),components:[]}
 })
 await a.connect()
 assert.equal(a.selected,'')
 assert.throws(()=>a.select('unknown'))
 a.select('a')
 await assert.rejects(a.read('execute'),/禁止/)
 await assert.rejects(a.read('components'),/切换/)
 rows=[]
 await a.connect()
 assert.equal(a.selected,'')
 rows=['c']
 await a.connect()
 assert.equal(a.selected,'c')
})
test('tools validate arguments and deduplicate multi-part references',async()=>{
 assert.equal(tools.length,9)
 const a=new EasyEdaCliAdapter(process.execPath,async ()=>({uuid:'p',type:1,document:'d',components:['R1','C1','U3','U3'].map(ref=>({ref}))}))
 a.selected='a'
 for(const name of ['constructor','exec','eda_get_project'])await assert.rejects(execute(a,{name,arguments:'{"code":"run"}'}))
 const r=await execute(a,{name:'eda_get_component_stats'})
 assert.deepEqual([r.R,r.C,r.U,r.total],[1,1,1,3])
 assert.equal((await execute(a,{name:'eda_find_component',arguments:'{"ref":"u3"}'})).component.ref,'U3')
})
test('proxy rejects invalid token, unknown model, unapproved disclosure; streams after approval',async(t)=>{
 assert.throws(()=>endpoint('http://example.org'))
 const request=global.fetch
 let sent=0,approved=false
 global.fetch=async(_,o)=>{
 const body=JSON.parse(o.body)
 if(body.tools){
 assert.doesNotMatch(o.body,/sensitive/)
 return Response.json({choices:[{message:{tool_calls:[{function:{name:'eda_get_project',arguments:'{}'}}]}}]})
 }
 assert.match(o.body,/sensitive/);sent++
 return new Response('data: hello\n\n',{headers:{'content-type':'text/event-stream'}})
 }
 const cfg={name:'test',base:'https://example.org',key:'dummy',id:'x',model:'m'}
 const g=await gateway(()=>[cfg],{read:async()=>({project:'sensitive'})},()=>approved)
 t.after(()=>{global.fetch=request;g.server.close()})
 const post=(model='m',token=g.token)=>request(g.url+'/x/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({model,stream:true,messages:[{role:'user',content:'工程'}]})})
 assert.equal((await post('m','bad')).status,403)
 assert.equal((await post('wrong')).status,400)
 assert.equal((await post()).status,400)
 assert.equal(sent,0)
 approved=true
 assert.match(await (await post()).text(),/hello/)
 assert.equal(sent,1)
})
