import test from "node:test"
import assert from "node:assert/strict"
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EasyEdaCliAdapter} from './eda.mjs'
import {execute,tools} from './tools.mjs'
import {chatWithPool,gateway,endpoint} from './model.mjs'
import {catalog} from './catalog.mjs'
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
test('open project uses the official visible CLI session and reads back the selected project',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter('unused',async (_,args,timeout)=>{
 calls.push({args,timeout})
 if(args[0]==='open')return {sessionId:'opened-session'}
 return {uuid:'project-1',project:'Test project',document:null}
 })
 const status=await a.openProjectPath('D:/MakerMind-tests/Test.eprj3')
 assert.equal(status.selected,'opened-session')
 assert.equal(status.project,'Test project')
 assert.deepEqual(calls[0].args,['open','--no-headless','--path','D:/MakerMind-tests/Test.eprj3'])
 assert.equal(calls[0].timeout,90000)
})
test('open project waits for the live EDA project to finish loading',async()=>{
 let reads=0
 const a=new EasyEdaCliAdapter('unused',async (_,args)=>{
  if(args[0]==='open')return {sessionId:'slow-session'}
  reads++
  if(reads===1)throw Error('project is still loading')
  return {uuid:'project-2',project:'Loaded project',document:null}
 })
 const status=await a.openProjectPath('D:/MakerMind-tests/Slow.eprj3')
 assert.equal(status.project,'Loaded project')
 assert.equal(reads,2)
})
test('create project uses official beta APIs and verifies a board with schematic and PCB',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter('unused',async (_,args)=>{
 calls.push(args)
 if(args[0]==='open')return {sessionId:'new-session'}
 assert.equal(args[0],'invoke')
 assert.match(args[args.indexOf('--code')+1],/dmt_Project\.createProject\("Hardware demo"\)/)
 assert.match(args[args.indexOf('--code')+1],/dmt_Board\.createBoard\(\)/)
 return {uuid:'project-2',name:'Hardware demo',boards:[{name:'Board 1',schematic:'Schematic 1',pcb:'PCB 1'}]}
 })
 const project=await a.createCloudProject('Hardware demo')
 assert.equal(project.uuid,'project-2')
 assert.deepEqual(project.boards[0],{name:'Board 1',schematic:'Schematic 1',pcb:'PCB 1'})
 assert.deepEqual(calls[0],['open','--no-headless'])
 await assert.rejects(a.createCloudProject(''),/请输入工程名称/)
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
test('model pool remaps the model after a retryable provider failure',async(t)=>{
 const request=global.fetch
 const calls=[]
 global.fetch=async(url,options)=>{
  calls.push({url:String(url),body:JSON.parse(options.body),authorization:options.headers.Authorization})
  if(calls.length===1)return new Response(JSON.stringify({error:{message:'rate_limit_exceeded'}}),{status:429,headers:{'retry-after':'0'}})
  return new Response('data: ok\n\n',{headers:{'content-type':'text/event-stream'}})
 }
 t.after(()=>{global.fetch=request})
 const primary={id:'a',name:'Primary',base:'https://primary.example/v1',model:'model-a',key:'key-a'}
 const backup={id:'b',name:'Backup',base:'https://backup.example/v1',model:'model-b',key:'key-b'}
 const response=await chatWithPool(primary,[primary,backup],{messages:[{role:'user',content:'hello'}],stream:true},AbortSignal.timeout(1000),true)
 assert.equal(response.ok,true)
 assert.deepEqual(calls.map((call)=>call.body.model),['model-a','model-b'])
 assert.deepEqual(calls.map((call)=>call.authorization),['Bearer key-a','Bearer key-b'])
 assert.match(calls[1].url,/backup\.example/)
})
test('model pool retries server errors and provider-reported quota errors',async(t)=>{
 const request=global.fetch
 t.after(()=>{global.fetch=request})
 const primary={id:'a',name:'Primary',base:'https://primary.example/v1',model:'model-a',key:'key-a'}
 const backup={id:'b',name:'Backup',base:'https://backup.example/v1',model:'model-b',key:'key-b'}
 for(const failure of [
  new Response('temporary failure',{status:503}),
  new Response(JSON.stringify({error:{message:'quota exceeded'}}),{status:402}),
 ]){
  const models=[]
  global.fetch=async(_url,options)=>{
   models.push(JSON.parse(options.body).model)
   return models.length===1?failure:new Response('data: ok\n\n',{headers:{'content-type':'text/event-stream'}})
  }
  const response=await chatWithPool(primary,[primary,backup],{messages:[],stream:true},AbortSignal.timeout(1000),true)
  assert.equal(response.ok,true)
  assert.deepEqual(models,['model-a','model-b'])
 }
})
test('model pool does not switch on network failures or when disabled',async(t)=>{
 const request=global.fetch
 let calls=0
 global.fetch=async()=>{calls++;throw new TypeError('network down')}
 t.after(()=>{global.fetch=request})
 const primary={id:'a',name:'Primary',base:'https://primary.example/v1',model:'model-a',key:'key-a'}
 const backup={id:'b',name:'Backup',base:'https://backup.example/v1',model:'model-b',key:'key-b'}
 await assert.rejects(chatWithPool(primary,[primary,backup],{messages:[]},AbortSignal.timeout(1000),true),/network down/)
 assert.equal(calls,1)
 calls=0
 global.fetch=async()=>{calls++;return new Response('limited',{status:429})}
 await assert.rejects(chatWithPool(primary,[primary,backup],{messages:[]},AbortSignal.timeout(1000),false),(error)=>error.status===429)
 assert.equal(calls,1)
})
test('model pool asks before sending a retry to a different provider',async(t)=>{
 const request=global.fetch
 let calls=0
 global.fetch=async()=>{
  calls++
  return new Response('rate limit',{status:429})
 }
 t.after(()=>{global.fetch=request})
 const primary={id:'a',name:'Primary',base:'https://primary.example/v1',model:'model-a',key:'key-a'}
 const backup={id:'b',name:'Backup',base:'https://backup.example/v1',model:'model-b',key:'key-b'}
 await assert.rejects(
  chatWithPool(primary,[primary,backup],{messages:[]},AbortSignal.timeout(1000),true,new Map(),async(candidate)=>candidate.id==='a'),
  /canceled/,
 )
 assert.equal(calls,1)
})
test('model pool does not treat authentication failures as quota failures',async(t)=>{
 const request=global.fetch
 let calls=0
 global.fetch=async()=>{calls++;return new Response(JSON.stringify({error:{message:'quota account requires valid credentials'}}),{status:401})}
 t.after(()=>{global.fetch=request})
 const primary={id:'a',name:'Primary',base:'https://primary.example/v1',model:'model-a',key:'key-a'}
 const backup={id:'b',name:'Backup',base:'https://backup.example/v1',model:'model-b',key:'key-b'}
 await assert.rejects(chatWithPool(primary,[primary,backup],{messages:[]},AbortSignal.timeout(1000),true),(error)=>error.status===401)
 assert.equal(calls,1)
})
test('model pool skips disabled provider members',async(t)=>{
 const request=global.fetch
 const calls=[]
 global.fetch=async(url,options)=>{
  calls.push({url:String(url),model:JSON.parse(options.body).model})
  return new Response('data: ok\n\n',{headers:{'content-type':'text/event-stream'}})
 }
 t.after(()=>{global.fetch=request})
 const primary={id:'a',name:'Primary',base:'https://primary.example/v1',model:'model-a',key:'key-a',enabled:false}
 const backup={id:'b',name:'Backup',base:'https://backup.example/v1',model:'model-b',key:'key-b',enabled:true}
 const response=await chatWithPool(primary,[primary,backup],{messages:[],stream:true},AbortSignal.timeout(1000),true)
 assert.equal(response.ok,true)
 assert.deepEqual(calls,[{url:'https://backup.example/v1/chat/completions',model:'model-b'}])
})
test('Pi catalog exposes only enabled pool members',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-model-pool-'))
 try{
  catalog(root,[
   {id:'primary',name:'Primary',base:'https://primary.example/v1',model:'model-a',key:'key-a',enabled:false},
   {id:'backup',name:'Backup',base:'https://backup.example/v1',model:'model-b',key:'key-b',enabled:true},
  ],{url:'http://127.0.0.1:1234',token:'local-token'})
  const models=JSON.parse(await readFile(join(root,'models.json'),'utf8'))
  const settings=JSON.parse(await readFile(join(root,'settings.json'),'utf8'))
  assert.deepEqual(Object.keys(models.providers),['backup'])
  assert.equal(settings.defaultProvider,'backup')
  assert.deepEqual(settings.enabledModels,['backup/model-b'])
 }finally{
  await rm(root,{recursive:true,force:true})
 }
})
