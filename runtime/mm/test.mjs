import test from "node:test"
import assert from "node:assert/strict"
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {EasyEdaCliAdapter} from './eda.mjs'
import {execute,tools} from './tools.mjs'
import {chatWithPool,gateway,endpoint} from './model.mjs'
import {catalog} from './catalog.mjs'
import {discoverCcSwitch,discoverEasyEda,scanRootsForFiles} from './discovery.mjs'
import {normalizeBaseUrl,readCcSwitchDatabase} from './cc-switch.mjs'
import {batchUpdateProjects,importLocalProjects,importWorkspaceProjects,rememberCurrentProject,refreshWorkspaceProjects} from './project-library.mjs'
test('multi-window selection, invalidation, disconnection and CLI allowlist',async()=>{
 let rows=['a','b'], doc=0
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
 if(args[0]==='--help')return '4.1.140'
 if(args[0]==='session')return rows.map(sessionId=>({sessionId,status:'alive',title:'test',path:'/tmp/'+sessionId+'.eprj3'}))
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
test('a running editor without an open project is not auto-queried as an empty project',async()=>{
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'blank',status:'alive',title:'嘉立创EDA',path:null}]
  throw Error('must not invoke an empty editor session')
 })
 await a.connect()
 assert.equal(a.selected,'')
 assert.match(a.fault,/尚未打开工程/)
 assert.deepEqual(a.windows,['blank'])
})
test('workspace project listing reuses a live CLI session and opens a selected project by uuid',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [
   {sessionId:'blank',status:'alive',path:null},
   {sessionId:'project-session',status:'alive',path:'/tmp/demo.eprj3'},
  ]
  if(args.some(value=>typeof value==='string'&&value.includes('getWorkspaceTree')))return {
   account:{loggedIn:true,displayName:'Test'},
   workspace:{uuid:'w',name:'Personal'},
   teams:2,
   projects:[{uuid:'project-uuid',name:'Demo',teamUuid:'t',teamName:'Personal',folderPath:'',lastModifiedAt:'1'}],
  }
  return {uuid:'project-uuid',name:'Demo'}
 })
 const listed=await a.listWorkspaceProjects()
 assert.equal(listed.projects[0].name,'Demo')
 const invoke=calls.find(args=>args[0]==='invoke')
 assert.equal(invoke[invoke.indexOf('--session')+1],'project-session')
 const opened=await a.openWorkspaceProject('project-uuid')
 assert.equal(opened.name,'Demo')
 assert.equal(a.selected,'project-session')
 assert.equal(a.status().project,'Demo')
 await assert.rejects(a.openWorkspaceProject('../bad'),/工程标识无效/)
})
test('background login starts EasyEDA headless without creating a visible editor window',async()=>{
 const calls=[]
 let alive=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return alive
  if(args[0]==='open'){
   alive=[{sessionId:'hidden-session',status:'alive',headless:true,path:null,title:'嘉立创EDA'}]
   return {sessionId:'hidden-session'}
  }
  throw Error('unexpected '+args.join(' '))
 })
 const started=await a.startHeadless()
 assert.equal(started.sessionId,'hidden-session')
 assert.deepEqual(calls.find(args=>args[0]==='open'),['open','--headless'])
 const again=await a.startHeadless()
 assert.equal(again.sessionId,'hidden-session')
 assert.equal(calls.filter(args=>args[0]==='open').length,1)
 await a.connect(true)
 assert.equal(a.selected,'')
 assert.deepEqual(a.windows,[])
 assert.match(a.fault,/后台运行/)
})
test('desktop login is initiated inside EasyEDA through its official electronAPI window',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'hidden',status:'alive',headless:true,path:null}]
  if(args[0]==='invoke')return {opened:true,desktop:true,loginUrl:'https://pro.lceda.cn/login?from=editor&agreementSwitch=true'}
  throw Error('unexpected '+args.join(' '))
 })
 const result=await a.openDesktopLogin()
 assert.equal(result.opened,true)
 const invoke=calls.find(args=>args[0]==='invoke')
 const code=invoke[invoke.indexOf('--code')+1]
 assert.match(code,/openWindowSelf/)
 assert.match(code,/\/login\?from=editor&agreementSwitch=true/)
 assert.match(code,/getUserInfo/)
})
test('account avatar status reads the official EasyEDA user session',async()=>{
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'project-session',status:'alive',path:'/tmp/demo.eprj3'}]
  if(args[0]==='invoke')return {loggedIn:true,displayName:'Hardware Maker',avatar:'//image.lceda.cn/avatars/test.png'}
  throw Error('unexpected '+args.join(' '))
 })
 const account=await a.getAccountInfo()
 assert.equal(account.loggedIn,true)
 assert.equal(account.displayName,'Hardware Maker')
 assert.equal(account.avatar,'//image.lceda.cn/avatars/test.png')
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

test('CC Switch import maps OpenAI-compatible providers, preserves secrets in main-only entries and skips unsupported protocols',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-ccswitch-'))
 const dbPath=join(root,'cc-switch.db')
 try{
  const db=new DatabaseSync(dbPath)
  db.exec(`CREATE TABLE providers (
   app_type TEXT, id TEXT, name TEXT, settings_config TEXT, meta TEXT,
   is_current INTEGER, sort_index INTEGER, website_url TEXT
  )`)
  const insert=db.prepare('INSERT INTO providers (app_type,id,name,settings_config,meta,is_current,sort_index) VALUES (?,?,?,?,?,?,?)')
  insert.run('codex','current-id','Preferred',JSON.stringify({
   auth:{OPENAI_API_KEY:'sk-fake-responses-secret'},
   config:'model = "responses-model"\nmodel_provider = "custom"\n[model_providers.custom]\nbase_url = "https://responses.example.test/v1"\nwire_api = "responses"\n',
   modelCatalog:{models:[{model:'responses-model'}]},
  }),JSON.stringify({apiFormat:'openai_responses'}),1,0)
  insert.run('hermes','current-id','Preferred',JSON.stringify({
   api:'https://chat.example.test/v1/chat/completions',
   api_key:'sk-fake-hermes-secret',
   models:[{id:'model-a'},{id:'model-b'}],
   default_model:'model-b',
   transport:'chat_completions',
  }),JSON.stringify({}),0,0)
  insert.run('mcode','current-id','Preferred',JSON.stringify({
   name:'Preferred',api:'openai-completions',enabled:true,
   options:{baseURL:'https://chat.example.test/v1',apiKey:'sk-fake-duplicate-secret'},
   models:{'model-a':{},'model-b':{}},
  }),JSON.stringify({}),0,1)
  insert.run('codex','other-id','Catalog Provider',JSON.stringify({
   auth:{OPENAI_API_KEY:'sk-fake-codex-secret'},
   config:'model = "chat-default"\nmodel_provider = "custom"\n[model_providers.custom]\nbase_url = "https://catalog.example.test/v1"\nwire_api = "chat"\n',
   modelCatalog:{models:[{model:'chat-default'},{model:'chat-second'},{model:'gpt-image-2'}]},
  }),JSON.stringify({apiFormat:'openai_chat'}),0,2)
  insert.run('grokbuild','grok-id','Grok Responses',JSON.stringify({
   config:'[models]\ndefault = "grok-chat"\n[model."grok-chat"]\nmodel = "grok-chat"\nbase_url = "https://grok.example.test"\napi_key = "sk-fake-grok-secret"\napi_backend = "responses"\n',
  }),JSON.stringify({apiFormat:'openai_responses'}),0,3)
  insert.run('opencode','local-id','Local OpenAI',JSON.stringify({
   name:'Local OpenAI',package:'@opencode/ai/providers/openai-compatible',
   settings:{baseURL:'http://127.0.0.1:9999/v1'},
   models:{'local-model':{name:'Local'}},
  }),JSON.stringify({}),0,4)
  insert.run('claude','claude-id','Claude',JSON.stringify({
   env:{ANTHROPIC_BASE_URL:'https://claude.example.test',ANTHROPIC_AUTH_TOKEN:'sk-fake-claude-secret',ANTHROPIC_MODEL:'claude-model'},
  }),JSON.stringify({apiFormat:'anthropic'}),0,5)
  insert.run('gemini','gemini-id','Gemini',JSON.stringify({}),JSON.stringify({}),0,6)
  db.close()

  const existing=[
   {id:'saved-cc-id',name:'Preferred',base:'https://chat.example.test/v1',model:'model-b',key:'old-key',source:'ccswitch',capability:'tools'},
   {id:'manual-entry',name:'Manual',base:'https://manual.example.test/v1',model:'manual-model',key:'manual-key'},
  ]
  const result=readCcSwitchDatabase(dbPath,existing)
  const entries=result.entries, summary=result.summary
  assert.equal(normalizeBaseUrl('https://chat.example.test/v1/chat/completions'),'https://chat.example.test/v1')
  assert.equal(summary.currentModel.name,'Preferred')
  assert.equal(summary.currentModel.model,'model-b')
  assert.equal(entries[0].id,'saved-cc-id')
  assert.equal(entries[0].model,'model-b')
  assert.equal(entries[0].base,'https://chat.example.test/v1')
  assert.equal(entries[0].key,'sk-fake-hermes-secret')
  assert.equal(entries[0].capability,'tools')
  assert.equal(summary.updated,1)
  assert.equal(summary.imported>=4,true)
  assert.equal(entries.some(e=>e.model==='responses-model'),false)
  assert.equal(entries.some(e=>e.name==='Grok Responses'),false)
  assert.equal(entries.some(e=>e.model==='gpt-image-2'),false)
  assert.equal(entries.find(e=>e.model==='local-model')?.key,'local-no-key')
  assert.equal(entries.at(-1).id,'manual-entry')
  assert.ok(summary.unsupported.some(item=>/Responses/.test(item.reason)))
  assert.ok(summary.unsupported.some(item=>/Anthropic/.test(item.reason)))
  assert.ok(summary.unsupported.some(item=>/图片生成/.test(item.reason)))
  const safeSummary=JSON.stringify(summary)
  for(const secret of ['sk-fake-hermes-secret','sk-fake-codex-secret','sk-fake-claude-secret','sk-fake-grok-secret','sk-fake-duplicate-secret','local-no-key']){
   assert.equal(safeSummary.includes(secret),false)
  }
 }finally{
  await rm(root,{recursive:true,force:true})
 }
})

test('desktop discovery scans runtime locations instead of relying on fixed installation paths',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-discovery-'))
 try{
  const install=join(root,'portable-apps','vendor-client')
  const home=join(root,'user-home')
  const dbDirectory=join(home,'.cc-switch')
  mkdirSync(install,{recursive:true})
  mkdirSync(dbDirectory,{recursive:true})
  const edaExe=join(install,'lceda-pro.exe')
  writeFileSync(edaExe,'')
  const dbFile=join(dbDirectory,'cc-switch.db')
  writeFileSync(dbFile,Buffer.concat([Buffer.from('SQLite format 3\u0000'),Buffer.alloc(128)]))
  const machine={
   apps:[{DisplayName:'LCEDA Pro',InstallLocation:install}],
   drives:[],
   processes:[],
  }
  const eda=await discoverEasyEda({env:{},home,host:machine,shouldScanDisk:false})
  assert.equal(eda.executable,edaExe)
  assert.ok(eda.sources.includes('registry'))
  const scanned=scanRootsForFiles([root],['cc-switch.db'],{maxDepth:4,timeLimitMs:2000})
  assert.deepEqual(scanned,[dbFile])
  const cc=await discoverCcSwitch({env:{},home,host:{apps:[],drives:[],processes:[]},shouldScanDisk:true})
  assert.equal(cc.path,dbFile)
  assert.ok(cc.candidates[0].score>0)
  const override=join(root,'chosen','cc-switch.db')
  mkdirSync(join(root,'chosen'),{recursive:true})
  writeFileSync(override,Buffer.concat([Buffer.from('SQLite format 3\u0000'),Buffer.alloc(128)]))
  const chosen=await discoverCcSwitch({env:{MAKERMIND_CCSWITCH_DB:override},home,shouldScanDisk:false})
  assert.equal(chosen.path,override)
 }finally{
  await rm(root,{recursive:true,force:true})
 }
})

test('project library deduplicates workspace and local imports and supports batch management',()=>{
 const first=importWorkspaceProjects([],[
  {uuid:'u1',name:'Alpha',teamName:'Personal',folderPath:'',lastModifiedAt:'1'},
  {uuid:'u2',name:'Beta',teamName:'Team A',folderPath:'Motor',lastModifiedAt:'2'},
  {uuid:'u1',name:'Duplicate'},
 ],100)
 assert.deepEqual(first.summary,{imported:2,updated:0,skipped:1})
 assert.equal(first.projects.length,2)
 assert.equal(first.projects[0].pinned,false)

 const second=importWorkspaceProjects(first.projects,[
  {uuid:'u1',name:'Alpha Renamed',teamName:'Personal',folderPath:'',lastModifiedAt:'3'},
  {uuid:'u3',name:'Gamma',teamName:'Team B',folderPath:'',lastModifiedAt:'4'},
 ],200)
 assert.deepEqual(second.summary,{imported:1,updated:1,skipped:0})
 assert.equal(second.projects.find(entry=>entry.edaProjectUuid==='u1').name,'Alpha Renamed')

 const local=importLocalProjects(second.projects,[
  'D:/Projects/Demo.eprj2',
  'd:\\projects\\demo.eprj2',
  'D:/Projects/Case.eprj3',
 ],300)
 assert.deepEqual(local.summary,{imported:2,updated:0,skipped:1})
 assert.equal(local.projects.length,5)

 const pinned=batchUpdateProjects(local.projects,{ids:[local.projects[0].id],action:'pin'})
 assert.equal(pinned.changed,1)
 assert.equal(pinned.projects[0].pinned,true)

 const refreshed=refreshWorkspaceProjects(pinned.projects,[
  {uuid:'u1',name:'Alpha Final',teamName:'Personal',folderPath:'',lastModifiedAt:'5'},
 ])
 assert.equal(refreshed.updated,1)
 assert.equal(refreshed.projects.find(entry=>entry.edaProjectUuid==='u1').name,'Alpha Final')

 const current=rememberCurrentProject(refreshed.projects,{uuid:'u9',name:'Current',path:''},400)
 assert.equal(current.changed,true)
 assert.equal(current.projects.at(-1).edaProjectUuid,'u9')

 const removed=batchUpdateProjects(current.projects,{ids:[current.id],action:'remove'})
 assert.equal(removed.changed,1)
 assert.equal(removed.projects.some(entry=>entry.id===current.id),false)
})
