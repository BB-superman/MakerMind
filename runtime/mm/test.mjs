import {Conversations} from './conversations.mjs'
import test from "node:test"
import assert from "node:assert/strict"
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {EasyEdaCliAdapter} from './eda.mjs'
import {OfficialMcpTransport,parseMcpCommand} from './eda-transport.mjs'
import {execute,tools} from './tools.mjs'
import {chatWithPool,gateway,endpoint} from './model.mjs'
import {catalog} from './catalog.mjs'
import {discoverCcSwitch,discoverEasyEda,scanRootsForFiles} from './discovery.mjs'
import {normalizeBaseUrl,readCcSwitchDatabase} from './cc-switch.mjs'
import {batchUpdateProjects,importLocalProjects,importWorkspaceProjects,rememberCurrentProject,refreshWorkspaceProjects} from './project-library.mjs'
import {MutationService,manifestDirectory,normalizeSnapshot,planTarget,semanticChanges,validateOperation,validateOperations} from './mutation.mjs'
import {ReviewService,analyzeProjectGraph,normalizeProjectGraph} from './review.mjs'
import {AuditLog} from './audit.mjs'
import {TaskManager} from './tasks.mjs'
import {BomService,PartEvidenceStore,isDnpComponent,scoreKicadHappyExtraction} from './bom.mjs'
import {PipelineService,ReleaseService,ReviewLedger,RuleProfileStore,SIGNOFF_ITEMS,applyRuleProfile} from './pipeline.mjs'
import {BlockRegistry,BlockService} from './blocks.mjs'
import {SimulationService,discoverNgspice} from './simulation.mjs'
import {CrossDomainService,discoverPlatformio,extractBoardGeometry} from './cross-domain.mjs'
import {appendMakerMindReferenceContext,extractMakerMindReferenceContext,resolveMakerMindReferences} from './references.mjs'
import {WishService,renameDirectoryWithRetry,validateWishDesign} from './wish.mjs'
test('official MCP command mapping covers fixed MakerMind EDA transport operations',()=>{
 assert.deepEqual(parseMcpCommand(['session','list']),{path:'session.list',input:{}})
 assert.deepEqual(parseMcpCommand(['open','--no-headless','--mode','half_offline','--path','D:/Demo.eprj3']),{path:'open',input:{headless:false,mode:'half_offline',path:'D:/Demo.eprj3'}})
 assert.deepEqual(parseMcpCommand(['invoke','--session','s1','--timeout','5000','--args','{"x":1}','--code','return __CLI__.args']),{path:'invoke',input:{session:'s1',code:'return __CLI__.args',timeout:5000,args:{x:1}}})
 assert.deepEqual(parseMcpCommand(['session','close','--session','s1','--destroy']),{path:'session.close',input:{session:'s1',destroy:true}})
 assert.equal(parseMcpCommand(['unknown-command']),null)
})
test('official MCP transport stays resident and normalizes fixed tool calls',async()=>{
 let spawned=0
 const requests=[]
 const spawnFake=()=>{
  spawned++
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.pid=4321;child.killed=false
  child.kill=()=>{child.killed=true;queueMicrotask(()=>child.emit('exit',0))}
  queueMicrotask(()=>child.stdout.write('[mcp] HTTP transport listening on http://127.0.0.1:45678\n'))
  return child
 }
 const fetchFake=async (_,options)=>{
  const body=JSON.parse(options.body);requests.push(body)
  if(body.method==='initialize')return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:{}}))
  const command=body.params.arguments
  const data=command.path==='session.list'?[{sessionId:'s1',status:'alive'}]:{args:command.input.args}
  return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:{isError:false,content:[{type:'text',text:JSON.stringify({ok:true,path:command.path,data})}]}}))
 }
 const transport=new OfficialMcpTransport({fallback:async()=>{throw Error('fallback must not run')},spawn:spawnFake,fetch:fetchFake,choosePort:async()=>45678})
 const rows=await transport.run('D:/fake/lceda-pro.exe',['session','list'],10000)
 assert.deepEqual(rows,[{sessionId:'s1',status:'alive'}])
 const invoked=await transport.run('D:/fake/lceda-pro.exe',['invoke','--session','s1','--timeout','5000','--args','{"x":1}','--code','return __CLI__.args'],10000,{retry:'safe-read'})
 assert.deepEqual(invoked,{args:{x:1}})
 assert.equal(spawned,1)
 assert.equal(requests.filter(x=>x.method==='tools/call').length,2)
 assert.equal(transport.status().mode,'mcp-http')
 transport.stop()
})
test('official MCP transport falls back for unsupported clients and never retries side effects',async()=>{
 let fallbackCalls=0,spawned=0
 const unsupportedSpawn=()=>{
  spawned++
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.pid=4322;child.killed=false
  child.kill=()=>{child.killed=true}
  queueMicrotask(()=>{child.stderr.write('UNKNOWN_COMMAND: Unknown command: --mcp\n');child.emit('exit',1)})
  return child
 }
 const fallbackFn=async (_,args)=>args[0]==='invoke'?{value:1}:[{sessionId:'fallback'}]
 const transport=new OfficialMcpTransport({fallback:async (...args)=>{fallbackCalls++;return fallbackFn(...args)},spawn:unsupportedSpawn,fetch:async()=>{throw Error('fetch should not run')},choosePort:async()=>45679})
 assert.deepEqual(await transport.run('D:/fake/laceda.exe',['session','list'],10000),[{sessionId:'fallback'}])
 assert.deepEqual(await transport.run('D:/fake/laceda.exe',['session','list'],10000),[{sessionId:'fallback'}])
 assert.equal(fallbackCalls,2)
 assert.equal(spawned,1)

 let safeFallback=0
 const rejectingFetch=async (_,options)=>{
  const body=JSON.parse(options.body)
  if(body.method==='initialize')return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result:{}}))
  throw Error('socket closed')
 }
 const sideEffectTransport=new OfficialMcpTransport({fallback:async ()=>{safeFallback++;return {value:9}},spawn:()=>{
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.pid=4323;child.killed=false
  child.kill=()=>{child.killed=true;queueMicrotask(()=>child.emit('exit',0))}
  queueMicrotask(()=>child.stdout.write('[mcp] HTTP transport listening on http://127.0.0.1:45680\n'))
  return child
 },fetch:rejectingFetch,choosePort:async()=>45680})
 await assert.rejects(()=>sideEffectTransport.run('D:/fake/laceda.exe',['invoke','--session','s1','--code','save()'],10000),/官方 MCP 传输异常/)
 assert.equal(safeFallback,0)
 sideEffectTransport.stop()
})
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
 a.lastLive={project:{uuid:'a'}};a.lastStructure={project:{uuid:'a'}};a.previewCache.set('a',{})
 a.select('b')
 assert.equal(a.lastLive,null);assert.equal(a.lastStructure,null);assert.equal(a.previewCache.size,1)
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
  if(args[0]==='open'){
   assert.deepEqual(args,['open','--headless','--mode','online'])
   return {sessionId:'hidden-session'}
  }
  if(args[0]==='invoke'&&String(args[args.indexOf('--code')+1]).includes('return {loggedIn:realAccount')){
   return {loggedIn:true,displayName:'Test',avatar:''}
  }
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
 assert.equal(a.selected,'hidden-session')
 assert.equal(a.status().project,'Demo')
 assert.ok(calls.some(args=>{
  if(args[0]!=='invoke'||args[args.indexOf('--session')+1]!=='hidden-session')return false
  return String(args[args.indexOf('--code')+1]).includes('dmt_Project.openProject')
 }))
 assert.ok(!calls.some(args=>args.includes('--no-headless')))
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
 assert.deepEqual(calls.find(args=>args[0]==='open'),['open','--headless','--mode','online'])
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
test('account probe ignores selected half-offline project session and uses the online account session',async()=>{
 const calls=[]
 const rows=[
  {sessionId:'online-account',status:'alive',headless:true,path:null,mode:'ONLINE'},
  {sessionId:'local-offline-project',status:'alive',headless:false,path:'D:/Tests/Local.eprj3',mode:'HALF_OFFLINE'},
 ]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return rows
  if(args[0]==='invoke'){
   const session=args[args.indexOf('--session')+1]
   const code=args[args.indexOf('--code')+1]
   if(session==='local-offline-project')return {uuid:'local-project',project:'Local',document:'page-1'}
   assert.equal(session,'online-account')
   assert.match(code,/user\.username==='LCSC'&&!user\.customerCode/)
   return {loggedIn:true,displayName:'bb_superman',avatar:''}
  }
  return {uuid:'local-project',project:'Local',document:'page-1'}
 })
 await a.connect(true)
 assert.equal(a.selected,'local-offline-project')
 const account=await a.getAccountInfo()
 assert.equal(account.displayName,'bb_superman')
 assert.ok(calls.some(args=>args.includes('online-account')))
})
test('open project uses a hidden official CLI session and reads back the selected project',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter('unused',async (_,args,timeout)=>{
 calls.push({args,timeout})
 if(args[0]==='open')return {sessionId:'opened-session'}
 return {uuid:'project-1',project:'Test project',document:null}
 })
 a.pending=Promise.resolve()
 const status=await a.openProjectPath('D:/MakerMind-tests/Test.eprj3')
 assert.equal(status.selected,'opened-session')
 assert.equal(a.pending,null)
 assert.equal(status.project,'Test project')
 assert.deepEqual(calls[0].args,['open','--headless','true','--mode','half_offline','--path','D:/MakerMind-tests/Test.eprj3'])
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
test('local project open activates a readable schematic page when the CLI opens without an active document',async()=>{
 const calls=[]
 let document=''
 const a=new EasyEdaCliAdapter('unused',async (_,args)=>{
  calls.push(args)
  if(args[0]==='open')return {sessionId:'local-session'}
  if(args[0]==='invoke' && String(args[args.indexOf('--code')+1]||'').includes('openDocument')){
   document='page-1'
   return {uuid:'local-project',project:'Local fixture',document:'page-1'}
  }
  return {uuid:'local-project',project:'Local fixture',document}
 })
 const status=await a.openProjectPath('D:/MakerMind-tests/Local.eprj3')
 assert.equal(status.project,'Local fixture')
 assert.equal(a.current.document,'page-1')
 assert.ok(calls.some(args=>args[0]==='invoke'))
})
test('opening a project reuses the fast snapshot for structure and design and caches high preview separately',async()=>{
 const calls=[]
 const live={
  project:{uuid:'cached-project',name:'Cached project'},
  boards:[{id:'board-1',name:'Board1',schematic:{id:'sch-1',name:'Schematic1',pages:[{id:'page-1',name:'P1'}]},pcb:{id:'pcb-1',name:'PCB1'}}],
  currentDocument:{id:'pcb-1',tabId:'pcb-1',type:3,name:'PCB1'},
  components:[{ref:'R1',name:'10k',footprint:'R0603'}],
  nets:['GND','VCC'],
  pcbLayers:[],
  selection:{documentId:'pcb-1',primitiveIds:[],componentRefs:[],updatedAt:1},
  preview:{mime:'image/png',base64:'aGVsbG8=',bytes:5},
 }
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='open')return {sessionId:'cached-session'}
  if(args[0]==='invoke'){
   const cliArgs=args.includes('--args')?JSON.parse(args[args.indexOf('--args')+1]):{}
   if(cliArgs.mode&&!cliArgs.previewQuality)return {projectUuid:'cached-project',documentId:'pcb-1',preview:live.preview,mode:cliArgs.mode}
  }
  return live
 })
 const progress=[]
 const status=await a.openProjectPath('D:/MakerMind-tests/Cached.eprj3',{onProgress(value){progress.push(value)}})
 assert.deepEqual(progress,[12,35,50,90])
 assert.equal(status.project,'Cached project')
 assert.equal(calls.filter(args=>args[0]==='invoke').length,1)
 const structure=await a.projectStructure()
 const design=await a.liveDesign()
 const preview=await a.highQualityPreview('2d')
 assert.equal(structure.project.uuid,'cached-project')
 assert.equal(design.components[0].ref,'R1')
 assert.equal(preview.preview.base64,'aGVsbG8=')
 assert.equal(calls.filter(args=>args[0]==='invoke').length,2)
 const cachedPreview=await a.highQualityPreview('2d')
 assert.equal(cachedPreview.preview.base64,'aGVsbG8=')
 assert.equal(calls.filter(args=>args[0]==='invoke').length,2)
 const reusedProgress=[]
 const reopened=await a.openProjectPath('D:/MakerMind-tests/Cached.eprj3',{onProgress(value){reusedProgress.push(value)}})
 assert.deepEqual(reusedProgress,[20,45,90])
 assert.equal(reopened.project,'Cached project')
 assert.equal(calls.filter(args=>args[0]==='open').length,1)
 assert.equal(calls.filter(args=>args[0]==='invoke').length,3)
})
test('startup adopts persisted hidden sessions, removes duplicates and prewarms the recent project',async()=>{
 const calls=[]
 const rows=[
  {sessionId:'online1',renderId:1,status:'alive',headless:true,mode:'ONLINE',origin:'cli',path:null,title:'Online'},
  {sessionId:'old-a',renderId:2,status:'alive',headless:true,mode:'HALF_OFFLINE',origin:'cli',path:'C:/Tests/A.eprj3',title:'A old'},
  {sessionId:'new-a',renderId:5,status:'alive',headless:true,mode:'HALF_OFFLINE',origin:'cli',path:'C:\\Tests\\A.eprj3',title:'A new'},
  {sessionId:'kept-b',renderId:4,status:'alive',headless:true,mode:'HALF_OFFLINE',origin:'cli',path:'C:/Tests/B.eprj3',title:'B'},
  {sessionId:'user-visible',renderId:6,status:'alive',headless:false,mode:'HALF_OFFLINE',origin:'user',path:'C:/Tests/A.eprj3',title:'User A'},
 ]
 const live={project:{uuid:'project-a',name:'Project A'},boards:[{id:'b1',name:'Board1',schematic:{id:'s1',name:'Schematic1',pages:[{id:'p1',name:'P1'}]},pcb:{id:'pcb1',name:'PCB1'}}],currentDocument:{id:'p1',tabId:'p1',type:1,name:'P1'},components:[{ref:'R1',name:'10k'}],nets:[],pcbLayers:[],selection:{documentId:'p1',primitiveIds:[],componentRefs:[],updatedAt:1},preview:{mime:'image/png',base64:'aGVsbG8=',bytes:5}}
 const stateEvents=[]
 const a=new EasyEdaCliAdapter('unused',async (_,args)=>{
  calls.push(args)
  if(args[0]==='session'&&args[1]==='list')return rows
  if(args[0]==='session'&&args[1]==='close')return {}
  if(args[0]==='invoke')return live
  return null
 },{maxLocalSessions:2,sessionState:{version:1,onlineSessionId:'online1',ownedSessions:[{sessionId:'kept-b',path:'C:/Tests/B.eprj3',mode:'HALF_OFFLINE',kind:'local',lastUsedAt:100},{sessionId:'dead',path:'C:/Tests/Dead.eprj3',mode:'HALF_OFFLINE',kind:'local',lastUsedAt:1}]},onSessionStateChange:(state)=>stateEvents.push(state)})
 a.setKnownProjectPaths(['C:/Tests/A.eprj3','C:/Tests/B.eprj3'])
 const initialized=await a.initializeSessionState()
 assert.equal(a.onlineSessionId,'online1')
 assert.equal(a.pathSessions.get('c:/tests/a.eprj3'),'new-a')
 assert.equal(a.pathSessions.get('c:/tests/b.eprj3'),'kept-b')
 assert.equal(a.sessionRecords.has('dead'),false)
 assert.ok(calls.some(args=>args.join(' ').includes('close --session old-a --destroy')))
 assert.ok(!calls.some(args=>args.join(' ').includes('user-visible')))
 assert.ok(initialized.adopted.includes('new-a'))
 assert.ok(stateEvents.length>0)
 assert.equal(await a.prewarmRecentSession(),'project-a')
 const openCallsBefore=calls.filter(args=>args[0]==='open').length
 const status=await a.openProjectPath('C:/Tests/A.eprj3',{onProgress(){}})
 assert.equal(status.project,'Project A')
 assert.equal(calls.filter(args=>args[0]==='open').length,openCallsBefore)
})
test('project structure, live design preview and document activation use official read-only CLI operations',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'live-session',status:'alive',path:'D:/Tests/Live.eprj3',mode:'HALF_OFFLINE'}]
  if(args[0]==='invoke'){
   const code=args[args.indexOf('--code')+1]
   const cliArgs=args.includes('--args')?JSON.parse(args[args.indexOf('--args')+1]):{}
   if(cliArgs.openDocumentId)return {uuid:cliArgs.openDocumentId,tabId:cliArgs.openDocumentId}
   if(code.includes('getCurrentRenderedAreaImage'))return {project:{uuid:'p1',name:'Live'},boards:[{id:'b1',name:'Board1',schematic:{id:'s1',name:'Schematic1',pages:[{id:'page1',name:'P1'}]},pcb:{id:'pcb-1',name:'PCB1'}}],currentDocument:{id:'pcb-1',tabId:'pcb-1',type:3,name:'PCB1'},components:[{ref:'R1',x:160,y:150}],nets:['GND','VCC'],selection:{documentId:'pcb-1',primitiveIds:['id-r1'],componentRefs:['R1'],updatedAt:1},preview:{mime:'image/png',base64:'aGVsbG8=',bytes:5}}
   if(code.includes('const project=await eda.dmt_Project.getCurrentProjectInfo'))return {project:{uuid:'p1',name:'Live'},boards:[{id:'b1',name:'Board1',schematic:{id:'s1',name:'Schematic1',pages:[{id:'page1',name:'P1'}]},pcb:{id:'pcb-1',name:'PCB1'}}],currentDocument:{id:'pcb-1',tabId:'pcb-1',type:3,name:'PCB1'}}
   return {uuid:'p1',project:'Live',document:'pcb-1',title:'PCB1',type:3}
  }
  return null
 })
 await a.connect(true)
 a.select('live-session')
 a.current={uuid:'p1',project:'Live',document:'pcb-1'}
 a.currentPath='D:/Tests/Live.eprj3'
 const structure=await a.projectStructure()
 assert.equal(structure.project.name,'Live')
 assert.equal(structure.project.path,'D:/Tests/Live.eprj3')
 assert.equal(structure.boards[0].schematic.pages[0].id,'page1')
 assert.equal(structure.currentDocument.name,'PCB1')
 const live=await a.liveDesign()
 assert.equal(live.components[0].ref,'R1')
 assert.deepEqual(live.selection.componentRefs,['R1'])
 assert.equal(live.preview.mime,'image/png')
 assert.equal(typeof live.updatedAt,'number')
 a.current.document='page1'
 const opened=await a.openDocument('pcb-1')
 assert.equal(opened.uuid,'pcb-1')
 await assert.rejects(a.openDocument('../bad'),/文档标识无效/)
 const activation=calls.find(args=>args[0]==='invoke'&&args.includes('--args')&&JSON.parse(args[args.indexOf('--args')+1]).openDocumentId)
 assert.match(activation[activation.indexOf('--code')+1],/openDocument\(forcedDocument\)/)
 assert.ok(!calls.some(args=>args[0]==='invoke'&&String(args[args.indexOf('--code')+1]).includes('openPcb2DPreview')))
})
test('online startup never selects a leftover hidden local test project',async()=>{
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  if(args[0]==='--help')return '4.1.140'
  assert.equal(args[0],'session')
  return [{sessionId:'hidden',status:'alive',mode:'HALF_OFFLINE',headless:true,path:'D:/local.eprj3'},
    {sessionId:'cloud',status:'alive',mode:'ONLINE',headless:false}]
 })
 await a.connect(true)
 assert.equal(a.selected,'')
 assert.deepEqual(a.windows,['cloud'])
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
 assert.deepEqual(calls[0],['open','--no-headless','--mode','online'])
 await assert.rejects(a.createCloudProject(''),/请输入工程名称/)
})
test('online workspace refuses wrong UUID and incomplete board readback',async()=>{
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='open')return {sessionId:'new-session'}
  if(args[0]==='session')return []
  return {uuid:'other',boards:[{schematic:'Schematic'}]}
 })
 await assert.rejects(a.openWorkspaceProject('expected'),/标识不匹配/)
 assert.ok(!a.current?.uuid)
 await assert.rejects(a.createCloudProject('Test'),/缺少原理图或 PCB/)
 assert.ok(!a.current?.uuid)
})
test('tools validate arguments and deduplicate multi-part references',async()=>{
 assert.equal(tools.length,27)
 assert.equal(tools.filter(t=>t.function.name==='eda_search_devices').length,1)
 const a=new EasyEdaCliAdapter(process.execPath,async ()=>({uuid:'p',type:1,document:'d',components:['R1','C1','U3','U3'].map(ref=>({ref}))}))
 a.selected='a'
 for(const name of ['constructor','exec','eda_get_project'])await assert.rejects(execute(a,{name,arguments:'{"code":"run"}'}))
 const r=await execute(a,{name:'eda_get_component_stats'})
 assert.deepEqual([r.R,r.C,r.U,r.total],[1,1,1,3])
 assert.equal((await execute(a,{name:'eda_find_component',arguments:'{"ref":"u3"}'})).component.ref,'U3')
 await assert.rejects(execute(a,{name:'eda_propose_change',arguments:'{"kind":"schematic.setComponentName","ref":"R1","expected":"10k","value":"20k"}'}),/服务不可用/)
 let proposed
 const proposalResult=await execute(
  a,
  {name:'eda_propose_change',arguments:'{"kind":"schematic.setComponentName","ref":"R1","expected":"10k","value":"20k"}'},
  {mutation:{propose:async (input)=>(proposed=input,{id:'plan-1',state:'proposed',projectName:'Sample',operation:input.operation,target:{documentName:'P1',documentType:'原理图',ref:'R1'},before:{name:'10k'},expectedAfter:{name:'20k'}})}},
 )
 assert.equal(proposalResult.proposalOnly,true)
 assert.equal(proposalResult.status,'awaiting_user_confirmation')
 assert.equal(proposed.sourcePath,'')
})
async function boundChat(t){
 const root=await mkdtemp(join(tmpdir(),'mm-turn-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const conversations=new Conversations({
  file:join(root,'chat.json'),notify:()=>{},
  current:()=>({kind:'existing',path:'D:/fixture/Sample.eprj3',uuid:'p'})
 })
 return {conversations,message(text){
  const id=conversations.prepare('agent-session:gateway',text)
  return text+String.fromCodePoint(0xe0001,...Array.from(id,c=>0xe0000+c.charCodeAt(0)),0xe007f)
 }}
}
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
 const {conversations,message}=await boundChat(t)
 const g=await gateway(()=>[cfg],{read:async()=>({project:'sensitive'})},()=>approved,{conversations})
 t.after(()=>{global.fetch=request;g.server.close()})
 const post=(model='m',token=g.token)=>request(g.url+'/x/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({model,stream:true,messages:[{role:'user',content:message('工程')}]})})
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

test('CC Switch keeps gpt_pro Astra distinct from another account on the same relay',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mm-astra-'))
 try{
  const file=join(root,'cc-switch.db')
  const db=new DatabaseSync(file)
  db.exec('CREATE TABLE providers (app_type TEXT,id TEXT,name TEXT,settings_config TEXT,meta TEXT,is_current INTEGER,sort_index INTEGER,website_url TEXT)')
  for(const [name,model] of [['gpt_pro','gpt-6.2-astra'],['another','gpt-6.3-astra']]){
   db.prepare('INSERT INTO providers VALUES (?,?,?,?,?,?,?,?)').run('hermes',name,name,JSON.stringify({
    api:'https://chat.example.test/v1',api_key:'fake-'+name,models:[{id:model}],default_model:model,transport:'chat_completions'
   }),'{}',0,0,'')
  }
  db.close()
  const first=readCcSwitchDatabase(file).entries
  const second=readCcSwitchDatabase(file,first).entries
  assert.deepEqual(first.map(c=>c.id),second.map(c=>c.id))
  assert.equal(first[0].name,'gpt_pro')
  assert.equal(first[0].model,'gpt-6.3-astra')
  assert.deepEqual(first.filter(c=>c.model==='gpt-6.3-astra').map(c=>c.key),['fake-gpt_pro','fake-another'])
  assert.equal(new Set(first.map(c=>c.id)).size,first.length)
 }finally{await rm(root,{recursive:true,force:true})}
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

function mutationSnapshot(){
 return {
  project:'Controlled fixture',
  schematics:[{uuid:'sch-1',name:'P1',components:[
   {primitiveId:'sch-r1',ref:'R1',name:'10k',manufacturerId:'',footprint:'R0603',x:300,y:300,rotation:0},
   {primitiveId:'sch-r2',ref:'R2',name:'20k',manufacturerId:'',footprint:'R0603',x:600,y:300,rotation:0},
  ]}],
  pcbs:[{uuid:'pcb-1',name:'PCB1',nets:['LINK','RETURN'],components:[
   {primitiveId:'pcb-r1',ref:'R1',name:'10k',manufacturerId:'',footprint:'R0603',x:150,y:150,rotation:0},
   {primitiveId:'pcb-r2',ref:'R2',name:'20k',manufacturerId:'',footprint:'R0603',x:350,y:150,rotation:0},
  ]}],
 }
}
function cloneJson(value){return JSON.parse(JSON.stringify(value))}
class MockMutationAdapter{
 constructor(source){
  this.source=source
  this.version='4.1.140'
  this.snapshot=mutationSnapshot()
  this.candidates=new Map()
  this.closed=[]
  this.failApply=false
  this.failOnOperation=0
  this.appliedCount=0
  this.unexpected=false
 }
 candidate(path){
  if(!this.candidates.has(path))this.candidates.set(path,cloneJson(this.snapshot))
  return this.candidates.get(path)
 }
 async inspectProject(path){
  return path===this.source?cloneJson(this.snapshot):cloneJson(this.candidate(path))
 }
 async readTarget(path,target){
  const snapshot=this.candidate(path)
  const group=target.documentType==='原理图'?snapshot.schematics:snapshot.pcbs
  const item=group.find(doc=>doc.uuid===target.documentUuid)?.components.find(component=>component.ref===target.ref)
  return item||null
 }
 async applyOperation(path,operation){
  this.appliedCount++
  if(this.failApply||this.failOnOperation&&this.appliedCount===this.failOnOperation)throw Error('模拟保存失败')
  const snapshot=this.candidate(path)
  if(operation.kind==='schematic.setComponentName'){
   snapshot.schematics[0].components.find(component=>component.ref===operation.ref).name=operation.value
   if(this.unexpected)snapshot.schematics[0].components.find(component=>component.ref==='R2').name='意外值'
  }else{
   const item=snapshot.pcbs[0].components.find(component=>component.ref===operation.ref)
   item.x+=operation.dx;item.y+=operation.dy
   if(this.unexpected)item.rotation=90
  }
  writeFileSync(join(path,'index.eprj3'),`changed:${operation.kind}:${this.unexpected?'anomaly':'normal'}`)
 }
 async closeSession(id){this.closed.push(id)}
}
async function mutationFixture(root,name='Sample.eprj3'){
 const source=join(root,'source',name)
 mkdirSync(source,{recursive:true})
 writeFileSync(join(source,'index.eprj3'),'{"version":1}\n')
 return source
}
test('controlled mutation copies, verifies after reopen, protects original and rolls back',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-mutation-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const original=await manifestDirectory(source)
  const proposal=await service.propose({sourcePath:source,operation:{kind:'schematic.setComponentName',ref:'R1',value:'20k'}})
  assert.equal(proposal.state,'proposed')
  assert.equal(proposal.operation.expected,'10k')
  assert.equal(proposal.candidatePath,'')
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  const verified=await service.apply(proposal.id)
  assert.equal(verified.state,'verified')
  assert.equal(verified.reopenedAfter.name,'20k')
  assert.deepEqual(verified.semanticDiff.unexpected,[])
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  assert.notEqual((await manifestDirectory(verified.candidatePath)).fingerprint,original.fingerprint)
  const rolled=await service.rollback(proposal.id)
  assert.equal(rolled.state,'rolledBack')
  assert.equal(rolled.restoredFingerprint,original.fingerprint)
  assert.equal((await manifestDirectory(rolled.candidatePath)).fingerprint,original.fingerprint)

  assert.deepEqual((await service.railTransactions(source)).map(x=>x.id),[proposal.id])
  assert.deepEqual(await service.railTransactions(join(root,'other.eprj3')),[])
  assert.deepEqual(await service.railTransactions(''),[])
  const pcbProposal=await service.propose({sourcePath:source,operation:{kind:'pcb.moveComponentBy',ref:'R1',dx:25,dy:-10}})
  const pcbVerified=await service.apply(pcbProposal.id)
  assert.equal(pcbVerified.state,'verified')
  assert.deepEqual([pcbVerified.reopenedAfter.x,pcbVerified.reopenedAfter.y],[175,140])
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
 }finally{await rm(root,{recursive:true,force:true})}
})
test('controlled mutation rejects stale, failed and unexpected changes without touching original',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-mutation-fail-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const original=await manifestDirectory(source)
  const expired=await service.propose({sourcePath:source,operation:{kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'}})
  writeFileSync(join(source,'index.eprj3'),'external-change')
  await assert.rejects(service.apply(expired.id),/源工程已变化/)
  assert.equal((await service.get(expired.id)).state,'failed')
  assert.equal((await manifestDirectory(source)).fingerprint!==original.fingerprint,true)
  assert.equal((await service.rollback(expired.id)).state,'discarded')

  const second=await mkdtemp(join(tmpdir(),'makermind-mutation-anomaly-'))
  try{
   const clean=await mutationFixture(second)
   const cleanAdapter=new MockMutationAdapter(clean)
   const cleanService=new MutationService({root:join(second,'workcopies'),adapter:cleanAdapter})
   const cleanOriginal=await manifestDirectory(clean)
   cleanAdapter.unexpected=true
   const anomaly=await cleanService.propose({sourcePath:clean,operation:{kind:'pcb.moveComponentBy',ref:'R1',dx:10,dy:5}})
   await assert.rejects(cleanService.apply(anomaly.id),/不一致/)
   const failed=await cleanService.get(anomaly.id)
   assert.equal(failed.state,'failed')
   assert.equal(failed.semanticDiff.unexpected.length,1)
   assert.equal((await manifestDirectory(clean)).fingerprint,cleanOriginal.fingerprint)
   assert.equal(existsSync(failed.candidatePath),true)
   const restored=await cleanService.rollback(anomaly.id)
   assert.equal(restored.state,'rolledBack')
   assert.equal(restored.restoredFingerprint,cleanOriginal.fingerprint)
  }finally{await rm(second,{recursive:true,force:true})}
 }finally{await rm(root,{recursive:true,force:true})}
})
test('controlled mutation marks interrupted work and validates strict plans',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-mutation-recover-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const proposal=await service.propose({sourcePath:source,operation:{kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'}})
  const manifest=join(root,'workcopies',proposal.id,'transaction.json')
  const raw=JSON.parse(await readFile(manifest,'utf8'))
  raw.state='applying';raw.edaSessionId='owned-session'
  writeFileSync(manifest,JSON.stringify(raw))
  const recovered=new MutationService({root:join(root,'workcopies'),adapter})
  await recovered.init()
  assert.equal((await recovered.get(proposal.id)).state,'interrupted')
  assert.deepEqual(adapter.closed,['owned-session'])

  assert.throws(()=>validateOperation({kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'10k'}),/相同/)
  assert.throws(()=>validateOperation({kind:'pcb.moveComponentBy',ref:'R1',dx:0,dy:0}),/移动距离/)
  assert.throws(()=>validateOperation({kind:'pcb.moveComponentBy',ref:'R1',dx:1,dy:1,code:'run'}),/未允许/)
  const duplicate=mutationSnapshot()
  duplicate.schematics.push({uuid:'sch-2',name:'P2',components:[cloneJson(duplicate.schematics[0].components[0])]})
  assert.throws(()=>planTarget(normalizeSnapshot(duplicate),{kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'}),/不唯一/)
  const moved=mutationSnapshot()
  moved.pcbs[0].components[0].x=160
  assert.equal(semanticChanges(mutationSnapshot(),moved)[0].path,'pcb.pcb-1.components.R1.x')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('multi-operation ChangeSet applies once, verifies every semantic change and restores by checkpoint id',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-changeset-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const original=await manifestDirectory(source)
  const operations=[
   {kind:'schematic.setComponentName',ref:'R1',value:'20k'},
   {kind:'pcb.moveComponentBy',ref:'R2',dx:15,dy:-5},
  ]
  const proposal=await service.propose({sourcePath:source,operations,checkpointName:'  共同基线  '})
  assert.equal(proposal.state,'proposed')
  assert.equal(proposal.changeCount,2)
  assert.equal(proposal.operations.length,2)
  assert.equal(proposal.targets.length,2)
  assert.equal(proposal.operations[0].expected,'10k')
  assert.equal(proposal.changes[0].expectedAfter.name,'20k')
  assert.deepEqual([proposal.changes[1].expectedAfter.x,proposal.changes[1].expectedAfter.y],[365,145])
  assert.equal(proposal.checkpoint,undefined)
  const plannedDiff=await service.diff(proposal.id)
  assert.equal(plannedDiff.matched,false)
  assert.equal(plannedDiff.expected.length,3)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  const verified=await service.apply(proposal.id)
  assert.equal(verified.state,'verified')
  assert.equal(verified.completedOperations,2)
  assert.equal(verified.confirmation.confirmedBy,'local-user')
  assert.ok(verified.confirmation.confirmedAt>0)
  assert.equal(verified.checkpoint.name,'共同基线')
  assert.equal(verified.checkpoint.state,'available')
  assert.equal(verified.checkpoint.fileCount,1)
  assert.equal(verified.semanticDiff.matched,true)
  assert.equal(verified.semanticDiff.expected.length,3)
  assert.equal(verified.semanticDiff.actual.length,3)
  assert.deepEqual(verified.semanticDiff.unexpected,[])
  assert.equal(verified.reopenedChanges.length,2)
  assert.equal(verified.reopenedChanges[0].reopenedAfter.name,'20k')
  assert.deepEqual([verified.reopenedChanges[1].reopenedAfter.x,verified.reopenedChanges[1].reopenedAfter.y],[365,145])
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  assert.notEqual((await manifestDirectory(verified.candidatePath)).fingerprint,original.fingerprint)
  const diff=await service.diff(proposal.id)
  assert.equal(diff.matched,true)
  assert.equal(diff.actual.length,3)
  const listed=await service.listCheckpoints({limit:10,offset:0})
  assert.equal(listed.length,1)
  assert.equal(listed[0].id,verified.checkpoint.id)
  assert.equal(Object.hasOwn(listed[0],'content'),false)
  assert.equal((await service.getCheckpoint(listed[0].id)).baselineFingerprint,original.fingerprint)
  const restored=await service.restoreCheckpoint(listed[0].id)
  assert.equal(restored.transaction.state,'rolledBack')
  assert.equal(restored.checkpoint.restoreCount,1)
  assert.equal(restored.checkpoint.restoredFingerprint,original.fingerprint)
  assert.equal(restored.transaction.restoredFingerprint,original.fingerprint)
  assert.equal((await manifestDirectory(restored.transaction.candidatePath)).fingerprint,original.fingerprint)
  const restoredAgain=await service.restoreCheckpoint(listed[0].id)
  assert.equal(restoredAgain.checkpoint.restoreCount,2)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  const reloaded=new MutationService({root:join(root,'workcopies'),adapter:new MockMutationAdapter(source)})
  await reloaded.init()
  const persisted=await reloaded.get(proposal.id)
  assert.equal(persisted.operations.length,2)
  assert.equal(persisted.confirmation.confirmedBy,'local-user')
  assert.equal(persisted.checkpoint.restoreCount,2)
  assert.equal((await reloaded.listCheckpoints()).length,1)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('checkpoints with duplicate names restore distinct transactions by id',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-checkpoint-names-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const name='同名里程碑'
  const first=await service.propose({sourcePath:source,operation:{kind:'pcb.moveComponentBy',ref:'R1',dx:1,dy:0},checkpointName:name})
  const second=await service.propose({sourcePath:source,operation:{kind:'pcb.moveComponentBy',ref:'R2',dx:2,dy:0},checkpointName:name})
  const firstVerified=await service.apply(first.id)
  const secondVerified=await service.apply(second.id)
  assert.notEqual(firstVerified.checkpoint.id,secondVerified.checkpoint.id)
  const listed=(await service.listCheckpoints({limit:16})).filter(item=>item.name===name)
  assert.equal(listed.length,2)
  assert.equal(new Set(listed.map(item=>item.id)).size,2)
  const restored=await service.restoreCheckpoint(firstVerified.checkpoint.id)
  assert.equal(restored.transaction.id,first.id)
  assert.equal((await service.get(second.id)).state,'verified')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('a later failure in a ChangeSet records completed operations, keeps source intact and can restore checkpoint',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-changeset-partial-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  adapter.failOnOperation=2
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const original=await manifestDirectory(source)
  const proposal=await service.propose({sourcePath:source,operations:[
   {kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'},
   {kind:'pcb.moveComponentBy',ref:'R2',dx:10,dy:10},
  ]})
  await assert.rejects(service.apply(proposal.id),/模拟保存失败/)
  const failed=await service.get(proposal.id)
  assert.equal(failed.state,'failed')
  assert.equal(failed.completedOperations,1)
  assert.deepEqual(failed.partialApplication,{completed:1,total:2})
  assert.equal(failed.semanticDiff,undefined)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  assert.notEqual((await manifestDirectory(failed.candidatePath)).fingerprint,original.fingerprint)
  const restored=await service.restoreCheckpoint(failed.checkpoint.id)
  assert.equal(restored.transaction.state,'rolledBack')
  assert.equal((await manifestDirectory(restored.transaction.candidatePath)).fingerprint,original.fingerprint)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('checkpoint restore refuses a corrupted baseline before touching the candidate',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-checkpoint-corrupt-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const original=await manifestDirectory(source)
  const proposal=await service.propose({sourcePath:source,operation:{kind:'pcb.moveComponentBy',ref:'R1',dx:5,dy:0}})
  const verified=await service.apply(proposal.id)
  const changedCandidate=await manifestDirectory(verified.candidatePath)
  writeFileSync(join(root,'workcopies',proposal.id,'baseline','Sample.eprj3','index.eprj3'),'corrupted checkpoint')
  await assert.rejects(service.restoreCheckpoint(verified.checkpoint.id),/基线指纹不一致/)
  assert.equal((await service.get(proposal.id)).state,'verified')
  assert.equal((await manifestDirectory(verified.candidatePath)).fingerprint,changedCandidate.fingerprint)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('checkpoint restore is rejected while the same transaction is applying',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-checkpoint-busy-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const service=new MutationService({root:join(root,'workcopies'),adapter})
  const proposal=await service.propose({sourcePath:source,operation:{kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'}})
  const originalApply=adapter.applyOperation.bind(adapter)
  let enteredResolve
  let releaseResolve
  const entered=new Promise(resolve=>{enteredResolve=resolve})
  const release=new Promise(resolve=>{releaseResolve=resolve})
  adapter.applyOperation=async (...args)=>{
   enteredResolve()
   await release
   return originalApply(...args)
  }
  const pending=service.apply(proposal.id)
  await entered
  const checkpoint=(await service.get(proposal.id)).checkpoint
  await assert.rejects(service.restoreCheckpoint(checkpoint.id),/正在处理中/)
  releaseResolve()
  const verified=await pending
  assert.equal(verified.state,'verified')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('ChangeSet validation limits operation count, rejects duplicate targets and model tool stays proposal-only',async()=>{
 assert.throws(()=>validateOperations([]),/1 到 8/)
 assert.throws(()=>validateOperations(Array.from({length:9},(_,index)=>({kind:'pcb.moveComponentBy',ref:`R${index+1}`,dx:1,dy:0}))),/1 到 8/)
 assert.throws(()=>validateOperations([
  {kind:'pcb.moveComponentBy',ref:'R1',dx:1,dy:0},
  {kind:'pcb.moveComponentBy',ref:'r1',dx:2,dy:0},
 ]),/重复修改同一个目标/)
 const toolspec=tools.find(item=>item.function.name==='eda_propose_change')
 assert.equal(toolspec.function.parameters.properties.operations.type,'array')
 assert.equal(toolspec.function.parameters.properties.operations.maxItems,8)
 let captured
 const proposal={id:'plan-2',state:'proposed',projectName:'Sample',changeCount:2,
  operation:{kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'},
  target:{documentName:'P1',documentType:'原理图',ref:'R1'},before:{name:'10k'},expectedAfter:{name:'20k'},
  changes:[
   {operation:{kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'},target:{documentName:'P1',documentType:'原理图',ref:'R1'},before:{name:'10k'},expectedAfter:{name:'20k'}},
   {operation:{kind:'pcb.moveComponentBy',ref:'R2',dx:1,dy:2},target:{documentName:'PCB1',documentType:'PCB',ref:'R2'},before:{x:1,y:2},expectedAfter:{x:2,y:4}},
  ]}
 const result=await execute({status:()=>({path:'D:/fixture/Sample.eprj3'})},{
  name:'eda_propose_change',
  arguments:JSON.stringify({operations:[
   {kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'},
   {kind:'pcb.moveComponentBy',ref:'R2',dx:1,dy:2},
  ]}),
 },{mutation:{propose:async input=>{captured=input;return proposal}}})
 assert.equal(captured.operations.length,2)
 assert.equal(result.proposalOnly,true)
 assert.equal(result.plan.changeCount,2)
 assert.equal(result.plan.operations.length,2)
 assert.equal(tools.some(item=>/apply|rollback|save/.test(item.function.name)&&item.function.name.startsWith('eda_')),false)
})

test('persistent TaskManager cancels between operations, resumes without repeating completed side effects and records audit',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-tasks-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  const originalApply=adapter.applyOperation.bind(adapter)
  let firstCall=true
  let enteredResolve
  let releaseResolve
  const entered=new Promise(resolve=>{enteredResolve=resolve})
  const release=new Promise(resolve=>{releaseResolve=resolve})
  adapter.applyOperation=async (...args)=>{
   if(firstCall){firstCall=false;enteredResolve();await release}
   return originalApply(...args)
  }
  const mutations=new MutationService({root:join(root,'workcopies'),adapter})
  const audit=new AuditLog({directory:join(root,'audit')})
  await audit.init()
  const tasks=new TaskManager({root:join(root,'tasks'),mutations,audit})
  await tasks.init()
  const original=await manifestDirectory(source)
  const proposal=await mutations.propose({sourcePath:source,operations:[
   {kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'},
   {kind:'pcb.moveComponentBy',ref:'R2',dx:10,dy:5},
  ],checkpointName:'任务检查点'})
  const started=await tasks.startChangeSetApply(proposal.id)
  await entered
  const requested=await tasks.cancel(started.id)
  assert.equal(requested.state,'cancelling')
  releaseResolve()
  const cancelled=await tasks.waitForCompletion(started.id)
  assert.equal(cancelled.state,'cancelled')
  assert.equal(cancelled.error.code,'CANCELLED')
  assert.equal(cancelled.canResume,true)
  assert.equal(adapter.appliedCount,1)
  const interruptedTransaction=await mutations.get(proposal.id)
  assert.equal(interruptedTransaction.state,'failed')
  assert.equal(interruptedTransaction.error.code,'CANCELLED')
  assert.equal(interruptedTransaction.completedOperations,1)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  const resumed=await tasks.resume(started.id)
  assert.equal(resumed.state,'running')
  const completed=await tasks.waitForCompletion(started.id)
  assert.equal(completed.state,'completed')
  assert.equal(completed.resumeCount,1)
  assert.equal(completed.progress.completed,2)
  assert.equal(completed.progress.percent,100)
  assert.equal(adapter.appliedCount,2)
  const verified=await mutations.get(proposal.id)
  assert.equal(verified.state,'verified')
  assert.equal(verified.completedOperations,2)
  assert.equal(verified.error,undefined)
  assert.equal(verified.partialApplication,undefined)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  const reapplied=await tasks.reapply(started.id)
  assert.equal(reapplied.status,'already_applied')
  assert.equal(adapter.appliedCount,2)
  assert.equal(reapplied.task.reapplyCount,1)
  const events=await audit.list({transactionId:proposal.id,limit:100})
  const types=events.map(event=>event.type)
  for(const expected of ['task.created','task.started','task.cancel_requested','task.cancelled','task.resumed','task.completed','task.reapply_already_applied'])assert.equal(types.includes(expected),true,`missing ${expected}`)
  assert.equal(events.some(event=>JSON.stringify(event).includes('R2')),false)
  const reloaded=new TaskManager({root:join(root,'tasks'),mutations:new MutationService({root:join(root,'workcopies'),adapter}),audit:new AuditLog({directory:join(root,'audit')})})
  await reloaded.init()
  const persisted=await reloaded.get(started.id)
  assert.equal(persisted.state,'completed')
  assert.equal(persisted.progress.completed,2)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('TaskManager retry continues from completed operation boundary and does not duplicate the first write',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-task-retry-'))
 try{
  const source=await mutationFixture(root)
  const adapter=new MockMutationAdapter(source)
  adapter.failOnOperation=2
  const mutations=new MutationService({root:join(root,'workcopies'),adapter})
  const audit=new AuditLog({directory:join(root,'audit')})
  const tasks=new TaskManager({root:join(root,'tasks'),mutations,audit})
  const original=await manifestDirectory(source)
  const proposal=await mutations.propose({sourcePath:source,operations:[
   {kind:'schematic.setComponentName',ref:'R1',expected:'10k',value:'20k'},
   {kind:'pcb.moveComponentBy',ref:'R2',dx:7,dy:3},
  ]})
  const started=await tasks.startChangeSetApply(proposal.id)
  const failed=await tasks.waitForCompletion(started.id)
  assert.equal(failed.state,'failed')
  assert.equal(failed.canRetry,true)
  assert.equal(adapter.appliedCount,2)
  assert.equal((await mutations.get(proposal.id)).completedOperations,1)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  adapter.failOnOperation=0
  const retrying=await tasks.retry(started.id)
  assert.equal(retrying.state,'running')
  const completed=await tasks.waitForCompletion(started.id)
  assert.equal(completed.state,'completed')
  assert.equal(completed.retryCount,1)
  assert.equal(adapter.appliedCount,3)
  assert.equal((await mutations.get(proposal.id)).state,'verified')
  assert.equal((await mutations.get(proposal.id)).error,undefined)
  assert.equal((await manifestDirectory(source)).fingerprint,original.fingerprint)
  const events=await audit.list({taskId:started.id,limit:100})
  assert.equal(events.some(event=>event.type==='task.retry_started'),true)
  assert.equal(events.at(-1).type,'task.finished')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('TaskManager restart marks unfinished work interrupted and never reruns it automatically',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-task-restart-'))
 try{
  const id='task-restart-0001'
  const folder=join(root,'tasks',id)
  mkdirSync(folder,{recursive:true})
  const persisted={
   id,kind:'change-set-apply',title:'应用 2 项工程变更',transactionId:'transaction-restart',projectName:'Restart fixture',
   state:'running',stage:'applying',progress:{completed:1,total:2,percent:52,message:'正在执行',updatedAt:1},
   attempts:1,resumeCount:0,retryCount:0,reapplyCount:0,resumable:false,createdAt:1,updatedAt:1,startedAt:1,
  }
  writeFileSync(join(folder,'task.json'),JSON.stringify(persisted))
  const audit=new AuditLog({directory:join(root,'audit')})
  let applyCalls=0
  const mutations={
   get:async()=>({state:'interrupted',checkpoint:{id:'cp-restart'}}),
   apply:async()=>{applyCalls++;return {}},
   resume:async()=>{applyCalls++;return {}},
  }
  const tasks=new TaskManager({root:join(root,'tasks'),mutations,audit})
  await tasks.init()
  const recovered=await tasks.get(id)
  assert.equal(recovered.state,'interrupted')
  assert.equal(recovered.error.code,'INTERRUPTED')
  assert.equal(recovered.canResume,true)
  assert.equal(applyCalls,0)
  const disk=JSON.parse(readFileSync(join(folder,'task.json'),'utf8'))
  assert.equal(disk.state,'interrupted')
  const events=await audit.list({taskId:id})
  assert.equal(events.some(event=>event.type==='task.interrupted'),true)
  await new Promise(resolve=>setTimeout(resolve,30))
  assert.equal(applyCalls,0)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('AuditLog persists filtered events and strips unapproved sensitive details',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-audit-'))
 try{
  const audit=new AuditLog({directory:join(root,'audit')})
  await audit.init()
  await audit.append({type:'task.progress',taskId:'task-1',transactionId:'tx-1',state:'running',stage:'applying',message:'已保存第 1 项',details:{completed:1,total:2,apiKey:'sk-secret-value',content:'完整工程机密正文'}})
  await audit.append({type:'task.completed',taskId:'task-1',transactionId:'tx-1',state:'completed',details:{completed:2,total:2}})
  const filtered=await audit.list({taskId:'task-1',type:'task.progress'})
  assert.equal(filtered.length,1)
  assert.equal(filtered[0].details.completed,1)
  assert.equal(filtered[0].details.total,2)
  assert.equal(Object.hasOwn(filtered[0].details,'apiKey'),false)
  assert.equal(Object.hasOwn(filtered[0].details,'content'),false)
  const raw=readFileSync(join(root,'audit','events.json'),'utf8')
  assert.equal(raw.includes('sk-secret-value'),false)
  assert.equal(raw.includes('完整工程机密正文'),false)
  const paged=await audit.list({limit:1,offset:1})
  assert.equal(paged.length,1)
  assert.equal(paged[0].type,'task.progress')
 }finally{await rm(root,{recursive:true,force:true})}
})

function kicadHappyEvidenceFixture(){
 const evidence=(page)=>({confidence:'high',method:'table',page,section:'Electrical Characteristics'})
 return {
  schema_version:{base:'1.4',categories:{}},
  source:{manufacturer:'Texas Instruments',mpn:'LM358DR',lcsc:'C12345',datasheet_revision:'SNOSBT3I',datasheet_date:'2020-11',source_url:'https://example.test/lm358.pdf',local_path:null,sha256:'sha256:'+'a'.repeat(64),page_count:12,family_ref:null},
  extraction:{extracted_at:'2026-01-01T00:00:00Z',extractor_schema_version:'1.4',quality_score:70,plan_ref:null},
  categories:[],
  base:{
   description:'Dual operational amplifier',
   family:'Operational amplifier',
   package:{code:'SOIC-8',pin_count:2,pitch_mm:1.27,evidence:evidence(1)},
   pinout:[
    {numbers:['1'],name:'OUT1',type:'output',power_domain:'VCC',description:'Output 1',evidence:evidence(2)},
    {numbers:['2'],name:'IN1-',type:'input',power_domain:'VCC',description:'Inverting input',evidence:evidence(2)},
   ],
   absolute_max:{VIN_max:[{condition:null,min:-0.3,max:32,typ:null,unit:'V',notes:'Input voltage',evidence:evidence(3)}]},
   recommended_operating:{VIN:[{condition:null,min:3,max:30,typ:null,unit:'V',notes:null,evidence:evidence(3)}],TA:[{condition:null,min:-40,max:85,typ:null,unit:'°C',notes:null,evidence:evidence(3)}]},
   thermal:{theta_ja:{value:120,unit:'°C/W',evidence:evidence(4)}},
   esd:{HBM:{value:2000,unit:'V',evidence:evidence(4)}},
  },
 }
}
function m4Graph(){
 return {
  schemaVersion:1, capturedAt:1, project:{uuid:'project-m4',name:'BOM Fixture',path:''},
  boards:[],pages:[],nets:[],
  components:[
   {id:'p1:r1',ref:'R1',name:'10k',manufacturerId:'',supplierId:'',footprint:'R0603',addIntoBom:true,addIntoPcb:true,boardId:'board-1',pageId:'page-1',primitiveId:'sch-r1',otherProperty:{}},
   {id:'p1:r2',ref:'R2',name:'10k',manufacturerId:'',supplierId:'',footprint:'R0603',addIntoBom:true,addIntoPcb:true,boardId:'board-1',pageId:'page-1',primitiveId:'sch-r2',otherProperty:{}},
   {id:'p1:r3',ref:'R3',name:'10k',manufacturerId:'',supplierId:'',footprint:'R0603',addIntoBom:true,addIntoPcb:true,boardId:'board-1',pageId:'page-1',primitiveId:'sch-r3',otherProperty:{DNP:'yes'}},
   {id:'p1:u1',ref:'U1',name:'LM358DR',manufacturer:'Texas Instruments',manufacturerId:'LM358DR',supplierId:'C12345',footprint:'SOIC-8',addIntoBom:true,addIntoPcb:true,boardId:'board-1',pageId:'page-1',primitiveId:'sch-u1',otherProperty:{}},
   {id:'p1:c1',ref:'C1',name:'100nF',manufacturerId:'',supplierId:'',footprint:'C0603',addIntoBom:false,addIntoPcb:true,boardId:'board-1',pageId:'page-1',primitiveId:'sch-c1',otherProperty:{}},
  ],
  pcbBoards:[{boardId:'board-1',boardName:'Board1',pcbId:'pcb-1',name:'PCB1',nets:[],components:[
   {ref:'R1',primitiveId:'pcb-r1',boardId:'board-1',pads:[]},
   {ref:'R2',primitiveId:'pcb-r2',boardId:'board-1',pads:[]},
   {ref:'R3',primitiveId:'pcb-r3',boardId:'board-1',pads:[]},
   {ref:'U1',primitiveId:'pcb-u1',boardId:'board-1',pads:[]},
   {ref:'C1',primitiveId:'pcb-c1',boardId:'board-1',pads:[]},
  ]}],
  officialChecks:{schematicDrc:[],pcbDrc:[]},sources:{},
 }
}

test('kicad-happy v1.4 datasheet evidence imports with source, page evidence, package, pinout, voltage and quality score',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-evidence-'))
 try{
  const file=join(root,'LM358DR.json')
  writeFileSync(file,JSON.stringify(kicadHappyEvidenceFixture(),null,2))
  const store=new PartEvidenceStore({directory:join(root,'cache'),now:()=>1234})
  await store.init()
  const result=await store.importFile(file)
  assert.equal(result.imported,1)
  assert.equal(result.parts[0].mpn,'LM358DR')
  const evidence=await store.get('lm358dr')
  assert.equal(evidence.manufacturer,'Texas Instruments')
  assert.equal(evidence.package.code,'SOIC-8')
  assert.equal(evidence.pinout.length,2)
  assert.equal(evidence.pinout[0].evidence.page,2)
  assert.equal(evidence.absoluteMax.VIN_max.max,32)
  assert.equal(evidence.absoluteMax.VIN_max.evidence.page,3)
  assert.equal(evidence.source.kind,'kicad-happy-datasheet-extraction')
  assert.equal(evidence.source.version,'1.4/1.4')
  assert.equal(evidence.source.pageCount,12)
  assert.equal(evidence.source.datasheetSha256,'sha256:'+'a'.repeat(64))
  assert.equal(evidence.source.importedFileSha256.length,64)
  assert.equal(evidence.quality.score,70)
  assert.equal(evidence.quality.status,'verified')
  assert.equal(evidence.quality.trusted,true)
  assert.equal((await store.get('C12345')).mpn,'LM358DR')
  assert.equal(await store.get('MISSING'),null)
  const score=scoreKicadHappyExtraction(kicadHappyEvidenceFixture())
  assert.ok(score.score>=70&&score.score<=100)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('BOM groups by MPN or value/footprint, separates DNP and excluded parts, marks missing MPN and never invents zero price',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-bom-'))
 try{
  const fixture=join(root,'LM358DR.json')
  writeFileSync(fixture,JSON.stringify(kicadHappyEvidenceFixture()))
  const evidence=new PartEvidenceStore({directory:join(root,'evidence'),now:()=>100})
  await evidence.importFile(fixture)
  const calls=[]
  const adapter={async highlightComponents(targets){calls.push(targets);return {selected:true,selectedRefs:targets.map(item=>item.ref),skippedRefs:[],documentId:targets[0].documentId,zoomed:true}}}
  const boms=new BomService({evidence,adapter,now:()=>200})
  const bom=await boms.buildFromGraph(m4Graph())
  assert.equal(bom.rows.length,3)
  const tenK=bom.rows.find(row=>row.refs.includes('R1'))
  assert.deepEqual(tenK.refs,['R1','R2'])
  assert.equal(tenK.quantity,2)
  assert.equal(tenK.fittedQuantity,2)
  assert.equal(tenK.missingMpn,true)
  assert.equal(tenK.price.status,'unknown')
  assert.equal(tenK.price.amount,null)
  assert.equal(tenK.quality.status,'unknown')
  assert.equal(tenK.evidenceSource.kind,'none')
  const dnp=bom.rows.find(row=>row.refs.includes('R3'))
  assert.equal(dnp.dnp,true)
  assert.equal(dnp.quantity,1)
  assert.equal(dnp.fittedQuantity,0)
  assert.equal(dnp.issues.includes('dnp'),true)
  const ic=bom.rows.find(row=>row.refs.includes('U1'))
  assert.equal(ic.mpn,'LM358DR')
  assert.equal(ic.manufacturer,'Texas Instruments')
  assert.equal(ic.quality.trusted,true)
  assert.equal(ic.pinCount,2)
  assert.equal(ic.voltageLimits.VIN_max.max,32)
  assert.equal(ic.evidenceSource.kind,'kicad-happy-datasheet-extraction')
  assert.equal(ic.price.status,'unknown')
  assert.deepEqual(bom.excluded.map(item=>item.ref),['C1'])
  assert.equal(bom.summary.bomComponents,4)
  assert.equal(bom.summary.fittedQuantity,3)
  assert.equal(bom.summary.dnpComponents,1)
  assert.equal(bom.summary.missingMpnLines,2)
  assert.equal(bom.summary.unknownEvidenceLines,2)
  assert.equal(bom.summary.trustedEvidenceLines,1)
  assert.equal(bom.summary.priceStatus,'unknown')
  const highlighted=await boms.highlight(['R1'])
  assert.deepEqual(highlighted.selectedRefs,['R1'])
  assert.equal(calls[0][0].documentType,'pcb')
  assert.equal(calls[0][0].documentId,'pcb-1')
  assert.equal(calls[0][0].primitiveId,'pcb-r1')
  assert.equal(isDnpComponent({otherProperty:{'Do Not Populate':'True'}}),true)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('BOM tools stay fixed and read-only, and the EDA adapter only accepts validated highlight targets',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-bom-tools-'))
 try{
  const evidence=new PartEvidenceStore({directory:join(root,'evidence')})
  await evidence.init()
  const boms=new BomService({evidence,adapter:{}})
  const bomResult=await execute({projectGraph:async()=>m4Graph()},{name:'eda_get_bom',arguments:'{}'},{bom:boms})
  assert.equal(bomResult.bom.rows.length,3)
  assert.equal(bomResult.bom.summary.priceStatus,'unknown')
  const missingEvidence=await execute({}, {name:'eda_get_part_evidence',arguments:'{"mpn":"NOT-FOUND"}'},{evidence})
  assert.equal(missingEvidence.status,'unknown')
  assert.equal(missingEvidence.evidence,null)
  assert.equal(tools.find(item=>item.function.name==='eda_get_bom').function.parameters.additionalProperties,false)
  let seen=''
  const adapter=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
   seen=args[args.indexOf('--args')+1]
   return {selected:true,selectedRefs:['R1'],skippedRefs:[],documentId:'pcb-1',zoomed:true}
  })
  adapter.version='4.1.140';adapter.selected='s1';adapter.current={uuid:'project-m4'}
  const highlighted=await adapter.highlightComponents([{projectUuid:'project-m4',boardId:'board-1',documentId:'pcb-1',documentType:'pcb',primitiveId:'pcb-r1',ref:'R1'}])
  assert.equal(highlighted.selectedRefs[0],'R1')
  assert.match(seen,/pcb-r1/)
  await assert.rejects(adapter.highlightComponents([{projectUuid:'project-m4',boardId:'board-1',documentId:'pcb-1',documentType:'pcb',ref:'R1;rm'}]),/位号无效/)
  await assert.rejects(adapter.highlightComponents([{projectUuid:'../bad',boardId:'board-1',documentId:'pcb-1',documentType:'pcb',ref:'R1'}]),/目标无效/)
 }finally{await rm(root,{recursive:true,force:true})}
})

function cleanPipelineRaw(){
 const component=(unique,ref)=>({ref,uniqueId:unique,primitiveId:`sch-${ref.toLowerCase()}`,name:'LM358DR',manufacturer:'Texas Instruments',manufacturerId:'LM358DR',supplierId:'C12345',footprint:'SOIC-8',addIntoBom:true,addIntoPcb:true,otherProperty:{},pins:[{number:'1',name:'OUT',type:'output',noConnected:false},{number:'2',name:'IN-',type:'input',noConnected:false}]})
 return {
  project:{uuid:'project-clean',name:'Clean Pipeline Fixture',path:'D:/Tests/Clean.eprj3'},
  boards:[{
   id:'board-1',name:'Board1',
   schematic:{
    id:'sch-1',name:'Schematic1',
    pages:[{
     id:'page-1',name:'P1',drc:[],
     components:[component('u1','R1'),component('u2','R2')],
    }],
    netlist:{
     version:'2',
     components:{
      u1:{props:{Designator:'R1',Name:'LM358DR',DeviceName:'LM358DR',FootprintName:'SOIC-8',ManufacturerId:'LM358DR',SupplierId:'C12345','Add into BOM':'yes','Convert to PCB':'yes','Unique ID':'u1'},pinInfoMap:{'1':{number:'1',name:'OUT',net:'OUT_A'},'2':{number:'2',name:'IN-',net:'IN_A'}}},
      u2:{props:{Designator:'R2',Name:'LM358DR',DeviceName:'LM358DR',FootprintName:'SOIC-8',ManufacturerId:'LM358DR',SupplierId:'C12345','Add into BOM':'yes','Convert to PCB':'yes','Unique ID':'u2'},pinInfoMap:{'1':{number:'1',name:'OUT',net:'OUT_A'},'2':{number:'2',name:'IN-',net:'IN_A'}}},
     },
    },
    netlistError:'',
   },
   pcb:{
    id:'pcb-1',name:'PCB1',error:'',drcError:'',
    components:[
     {ref:'R1',primitiveId:'pcb-r1',uniqueId:'u1',name:'LM358DR',manufacturerId:'LM358DR',footprint:'SOIC-8',addIntoBom:true,layer:1,x:10,y:10,rotation:0,pads:[{padId:'p1',number:'1',net:'OUT_A'},{padId:'p2',number:'2',net:'IN_A'}]},
     {ref:'R2',primitiveId:'pcb-r2',uniqueId:'u2',name:'LM358DR',manufacturerId:'LM358DR',footprint:'SOIC-8',addIntoBom:true,layer:1,x:20,y:10,rotation:0,pads:[{padId:'p3',number:'1',net:'OUT_A'},{padId:'p4',number:'2',net:'IN_A'}]},
    ],
    nets:[{name:'OUT_A',length:10},{name:'IN_A',length:10}],
    drc:{state:'passed',totalCount:0,violations:[]},
   },
  }],
  schematicNetlist:null,schematicNetlistError:'',
 };
}

test('RuleProfile persists validated rule overrides and reapplies severity and enablement to review findings',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-profiles-'))
 try{
  const store=new RuleProfileStore({directory:root,now:()=>100})
  await store.init()
  const defaults=await store.list()
  assert.equal(defaults[0].id,'default')
  assert.equal(Object.keys(defaults[0].rules).length>=18,true)
  await assert.rejects(store.save({id:'custom',name:'Bad',rules:{'FAKE-RULE':{enabled:false}}}),/未知规则/)
  const saved=await store.save({id:'custom',name:'自定义审查',rules:{'MM-DUPLICATE-REF':{enabled:false},'MM-SINGLE-PIN-NET':{enabled:true,severity:'info'}}})
  assert.equal(saved.rules['MM-DUPLICATE-REF'].enabled,false)
  assert.equal(saved.rules['MM-SINGLE-PIN-NET'].severity,'info')
  await assert.rejects(store.delete('default'),/不能删除/)
  const report=analyzeProjectGraph(normalizeProjectGraph(reviewFixture()))
  const adjusted=applyRuleProfile(report,saved)
  assert.equal(adjusted.findings.some(item=>item.ruleId==='MM-DUPLICATE-REF'||item.ruleId==='MM-CROSS-PAGE-DUPLICATE-REF'&&item.severity==='error'),false)
  const single=adjusted.findings.find(item=>item.ruleId==='MM-SINGLE-PIN-NET')
  assert.equal(single.severity,'info')
  assert.equal(adjusted.summary.info>=1,true)
  const reloaded=new RuleProfileStore({directory:root})
  await reloaded.init()
  assert.equal((await reloaded.get('custom')).rules['MM-SINGLE-PIN-NET'].severity,'info')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('pipeline records explicit passed/failed/not-run states, review issue status and per-pipeline signoff',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-pipeline-'))
 try{
  const evidenceFile=join(root,'evidence.json')
  writeFileSync(evidenceFile,JSON.stringify(kicadHappyEvidenceFixture()))
  const evidence=new PartEvidenceStore({directory:join(root,'evidence')})
  await evidence.importFile(evidenceFile)
  const boms=new BomService({evidence,adapter:{}})
  const profiles=new RuleProfileStore({directory:join(root,'workflow')})
  const ledger=new ReviewLedger({directory:join(root,'workflow')})
  const pipeline=new PipelineService({profiles,ledger,boms,directory:join(root,'workflow','pipeline')})
  await pipeline.init()
  const clean=await pipeline.run(cleanPipelineRaw(),{profileId:'default',trigger:'manual'})
  assert.equal(clean.review.summary.status,'passed')
  assert.equal(clean.checks.find(item=>item.id==='review.local').status,'passed')
  assert.equal(clean.checks.find(item=>item.id==='official.schematic-drc').status,'passed')
  assert.equal(clean.checks.find(item=>item.id==='official.pcb-drc').status,'passed')
  assert.equal(clean.checks.find(item=>item.id==='bom.part-evidence').status,'passed')
  assert.equal(clean.checks.find(item=>item.id==='candidate.verification').status,'not-run')
  assert.equal(clean.checks.find(item=>item.id==='manufacturing.export').status,'not-run')
  assert.equal(clean.summary.status,'incomplete')
  assert.equal(clean.reviewItems.length,0)
  assert.equal(clean.signoff.items.every(item=>item.status==='pending'),true)
  for(const item of SIGNOFF_ITEMS){
   await ledger.updateSignoff({projectUuid:clean.project.uuid,pipelineId:clean.id,itemId:item.id,status:'signed',comment:'本地复核'})
  }
  const signed=await ledger.getSignoff(clean.project.uuid,clean.id)
  assert.equal(signed.items.every(item=>item.status==='signed'),true)
  assert.equal(signed.items.every(item=>item.signedBy==='local-user'),true)
  const release=new ReleaseService({root:join(root,'releases'),ledger})
  const gate=await release.gate(clean,signed,clean.reviewItems)
  assert.equal(gate.status,'incomplete')
  assert.equal(gate.productionReady,false)
  assert.equal(gate.pendingSignoffs.length,0)
  assert.equal(gate.incompleteChecks.includes('manufacturing.export'),true)

  const failing=await pipeline.run(reviewFixture(),{profileId:'default',trigger:'candidate',candidate:{transactionId:'tx',state:'verified',semanticDiff:{matched:true}}})
  assert.equal(failing.review.summary.status,'failed')
  assert.equal(failing.reviewItems.some(item=>item.severity==='error'&&item.status==='open'),true)
  assert.equal(failing.checks.find(item=>item.id==='candidate.verification').status,'passed')
  const firstError=failing.reviewItems.find(item=>item.severity==='error')
  const updated=await ledger.updateItem({id:firstError.id,status:'waived',comment:'本地接受风险'})
  assert.equal(updated.status,'waived')
  assert.equal(updated.comment,'本地接受风险')
  const blocked=await release.gate(failing,(await ledger.getSignoff(failing.project.uuid,failing.id)),await ledger.listItems(failing.project.uuid))
  assert.equal(blocked.status,'blocked')
  await profiles.save({id:'suppress-official',name:'仅调整本地展示',rules:{'OFFICIAL-NETLIST-MISMATCH':{enabled:false}}})
  const suppressed=await pipeline.run(reviewFixture(),{profileId:'suppress-official',trigger:'manual'})
  assert.equal(suppressed.review.findings.some(item=>item.ruleId==='OFFICIAL-NETLIST-MISMATCH'),false)
  assert.equal(suppressed.checks.find(item=>item.id==='official.pcb-drc').status,'failed')
  // A signoff from one pipeline report must not carry to a new report.
  const cleanAgain=await pipeline.run(cleanPipelineRaw(),{profileId:'default',trigger:'manual'})
  assert.equal(cleanAgain.signoff.items.every(item=>item.status==='pending'),true)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('ReleaseService writes BOM, netlist, checks, screenshot, audit and refuses to fake manufacturing outputs',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-release-'))
 try{
  const evidenceFile=join(root,'evidence.json')
  writeFileSync(evidenceFile,JSON.stringify(kicadHappyEvidenceFixture()))
  const evidence=new PartEvidenceStore({directory:join(root,'evidence')})
  await evidence.importFile(evidenceFile)
  const boms=new BomService({evidence,adapter:{}})
  const profiles=new RuleProfileStore({directory:join(root,'workflow')})
  const ledger=new ReviewLedger({directory:join(root,'workflow')})
  const pipeline=new PipelineService({profiles,ledger,boms,directory:join(root,'workflow','pipeline')})
  const report=await pipeline.run(cleanPipelineRaw(),{profileId:'default',trigger:'manual'})
  for(const item of SIGNOFF_ITEMS){
   await ledger.updateSignoff({projectUuid:report.project.uuid,pipelineId:report.id,itemId:item.id,status:'signed'})
  }
  const signoff=await ledger.getSignoff(report.project.uuid,report.id)
  const releases=new ReleaseService({root:join(root,'releases'),ledger,now:()=>200})
  const built=await releases.build({
   requirements:{projectId:'local:private-path',version:4,items:[{text:'USB 供电'}]},
   graph:pipeline.lastGraph,
   report,
   signoff,
   items:report.reviewItems,
   auditEvents:[{type:'task.completed',details:{completed:1}}],
   capturePreview:async()=>({mime:'image/png',base64:Buffer.from('PNG').toString('base64')}),
  })
  const requirements=JSON.parse(readFileSync(join(built.directory,'requirements.json'),'utf8'))
  assert.deepEqual(requirements,{version:4,items:[{text:'USB 供电'}]})
  assert.ok(built.artifacts.some(a=>a.type==='requirements'))
  assert.equal(built.gate.productionReady,false)
  assert.equal(built.gate.incompleteChecks.includes('manufacturing.export'),true)
  for(const path of ['checks/pipeline.json','checks/review.json','bom/bom.csv','netlist/netlist.json','audit/events.json','screenshots/current-document.png','manufacturing/status.json','manifest.json'])assert.equal(existsSync(join(built.directory,path)),true,path)
  const csv=readFileSync(join(built.directory,'bom/bom.csv'),'utf8')
  assert.match(csv,/Reference,Qty/)
  assert.equal(csv.includes(',unknown\r\n'),true)
  const manufacturing=JSON.parse(readFileSync(join(built.directory,'manufacturing/status.json'),'utf8'))
  assert.equal(manufacturing.status,'not-run')
  assert.equal(built.artifacts.some(item=>item.type==='screenshot'),true)
  assert.equal(built.artifacts.some(item=>item.type==='netlist'),true)
  assert.equal(built.artifacts.every(item=>item.sha256.length===64),true)
  const list=await releases.list()
  assert.equal(list.length,1)
  assert.equal((await releases.get(built.id)).gate.status,'incomplete')
 }finally{await rm(root,{recursive:true,force:true})}
})

function rawGraphFromResolvedDesign(design,projectName){
 const components=[];const netlist={components:{}};
 const pcbComponents=[];
 for(const part of design.parts||[]){
  const ref=String(part.id||'')
  const footprint=typeof part.footprint==='string'?part.footprint:part.footprint?.name||''
  const pins=part.pins&&typeof part.pins==='object'?part.pins:{}
  const pinInfoMap=Object.fromEntries(Object.entries(pins).map(([pin,net])=>[pin,{number:String(pin),name:String(pin),net:String(net)}]))
  components.push({ref,primitiveId:`sch-${ref}`,uniqueId:ref,name:String(part.value||part.name||ref),manufacturerId:'',footprint,addIntoBom:true,addIntoPcb:true,pins:Object.keys(pins).map(pin=>({number:String(pin),name:String(pin),type:'passive',noConnected:false})),otherProperty:{}})
  netlist.components[ref]={props:{Designator:ref,Name:String(part.value||ref),FootprintName:footprint,'Add into BOM':'yes','Convert to PCB':'yes','Unique ID':ref},pinInfoMap}
  pcbComponents.push({ref,primitiveId:`pcb-${ref}`,uniqueId:ref,name:String(part.value||ref),manufacturerId:'',footprint,addIntoBom:true,layer:1,x:0,y:0,rotation:0,pads:Object.entries(pins).map(([pin,net],index)=>({padId:`pad-${ref}-${pin}`,number:String(pin),net:String(net),x:index*10,y:0,layer:1}))})
 }
 const nets=[...new Set(Object.values(netlist.components).flatMap(item=>Object.values(item.pinInfoMap).map(pin=>pin.net)))].map(name=>({name,length:0}))
 return {project:{uuid:`project-${projectName}`,name:projectName,path:''},boards:[{id:'board-1',name:'Board1',schematic:{id:'sch-1',name:'Schematic1',pages:[{id:'page-1',name:'P1',components,drc:[]}],netlist,netlistError:''},pcb:{id:'pcb-1',name:'PCB1',components:pcbComponents,nets,drc:{state:'passed',totalCount:0,violations:[]},drcError:''}}],schematicNetlist:null,schematicNetlistError:''}
}

test('official standard block registry exposes source, version, license, hash, params, ports and constraints',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-blocks-registry-'))
 try{
  const registry=new BlockRegistry({directory:join(root,'index'),now:()=>10})
  await registry.init()
  const list=await registry.list()
  assert.equal(list.length>=3,true)
  const led=await registry.get('easyeda-eprj3-skill.led-indicator')
  const rc=await registry.get('easyeda-eprj3-skill.rc-lowpass')
  const divider=await registry.get('easyeda-eprj3-skill.divider')
  assert.equal(led.name,'led-indicator')
  assert.equal(led.source.kind,'official-easyeda-recipe')
  assert.equal(led.source.skillVersion,'2.2.13')
  assert.equal(led.source.license,'MIT')
  assert.equal(led.source.sha256.length,64)
  assert.equal(led.parameters.some(item=>item.name==='rf'&&item.default==='330R'),true)
  assert.deepEqual(led.validationCases[0].expectedPorts,['GND','LED_CTRL'])
  assert.deepEqual(rc.validationCases[0].expectedPorts,['GND','SIG_IN','SIG_OUT'])
  assert.deepEqual(divider.validationCases[0].expectedPorts,['DIV_MID','GND','VIN'])
  assert.equal(rc.constraints.officialRecipeRequired,true)
  assert.equal(rc.constraints.instantiation,'schematic-only-candidate')
  assert.equal(existsSync(join(root,'index','index.json')),true)
  const toolsList=await execute({}, {name:'eda_list_blocks',arguments:'{}'},{blocks:registry})
  assert.equal(toolsList.blocks.length>=3,true)
  const toolInspect=await execute({}, {name:'eda_inspect_block',arguments:'{"id":"easyeda-eprj3-skill.rc-lowpass"}'},{blocks:registry})
  assert.equal(toolInspect.block.name,'rc-lowpass')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('BlockService composes official recipes into a candidate and validates renamed refs, ports and nets after readback',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-blocks-build-'))
 try{
  const registry=new BlockRegistry({directory:join(root,'library')})
  await registry.init()
  const service=new BlockService({
   registry,root:join(root,'workcopies'),nodeExecutable:process.execPath,
   inspector:async(candidatePath)=>{
    const transactionRoot=resolve(candidatePath,'..','..')
    const resolved=JSON.parse(readFileSync(join(transactionRoot,'work','module-2.json'),'utf8'))
    return rawGraphFromResolvedDesign(resolved,'Reusable Frontend')
   },
   now:()=>100,
  })
  const result=await service.instantiate({
   projectName:'Reusable Frontend',
   modules:[
    {blockId:'easyeda-eprj3-skill.rc-lowpass',params:{r:'2k2',c:'47nF'}},
    {blockId:'easyeda-eprj3-skill.divider',netRenames:{DIV_MID:'V_SENSE'}},
   ],
  })
  assert.equal(result.modules.length,2)
  assert.equal(result.modules[0].blockId,'easyeda-eprj3-skill.rc-lowpass')
  assert.equal(result.modules[0].blockSha256.length,64)
  assert.equal(result.modules[0].license,'MIT')
  assert.equal(result.modules[1].renames.R1,'R1_2')
  assert.equal(result.validation.status,'passed')
  assert.equal(result.validation.componentCount,7)
  assert.equal(result.validation.netCount>=5,true)
  assert.equal(result.validation.mismatches.length,0)
  assert.equal(result.validation.checkedPorts.some(item=>item.name==='V_SENSE'&&item.direction==='output'&&item.present),true)
  assert.equal(existsSync(result.candidatePath),true)
  assert.equal(result.candidateFingerprint.length,64)
  assert.equal(existsSync(join(root,'workcopies',result.id,'instance.json')),true)
  await assert.rejects(service.instantiate({projectName:'../bad',modules:[{blockId:'easyeda-eprj3-skill.led-indicator'}]}),/名称无效/)
  await assert.rejects(service.instantiate({projectName:'Bad Param',modules:[{blockId:'easyeda-eprj3-skill.led-indicator',params:{rf:'330R;run'}}]}),/参数.*无效/)
  await assert.rejects(service.instantiate({projectName:'Bad Net',modules:[{blockId:'easyeda-eprj3-skill.led-indicator',netRenames:{LED_CTRL:'../bad'}}]}),/重命名无效/)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('ngspice fixed benches verify divider DC, RC low-pass AC and transient against hand calculations',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-simulation-'))
 try{
  const engine=discoverNgspice()
  assert.equal(engine.available,true,'local ngspice 47 should be discovered')
  const service=new SimulationService({directory:join(root,'reports')})
  const capabilities=await service.capabilities()
  assert.equal(capabilities.local.available,true)
  assert.equal(capabilities.local.version,'47')
  const divider=await service.run({analysis:'divider-dc',vin:'10',r1:'10k',r2:'20k'})
  assert.equal(divider.status,'passed')
  assert.ok(Math.abs(divider.measured.vout-6.6666666667)<1e-5)
  assert.ok(Math.abs(divider.handCalculation.vout-6.6666666667)<1e-9)
  assert.equal(divider.verified,true)
  assert.equal(divider.engine.version,'47')
  assert.equal(divider.netlistSha256.length,64)
  const cutoff=1/(2*Math.PI*1e3*100e-9)
  const ac=await service.run({analysis:'rc-lowpass-ac',r:'1k',c:'100n',frequency:`${cutoff}Hz`})
  assert.equal(ac.status,'passed')
  assert.ok(Math.abs(ac.measured.magnitude-Math.SQRT1_2)<1e-5)
  assert.ok(Math.abs(ac.measured.phaseDegrees+45)<0.1)
  const transient=await service.run({analysis:'rc-lowpass-tran',r:'1k',c:'100n',vin:'5',time:'100us'})
  assert.equal(transient.status,'passed')
  assert.ok(Math.abs(transient.handCalculation.vout-(5*(1-Math.exp(-1))))<1e-9)
  assert.ok(Math.abs(transient.measured.vout-transient.handCalculation.vout)<0.01)
  await assert.rejects(service.run({analysis:'divider-dc',vin:'10',r1:'10k',r2:'10k',netlist:'* evil'}),/未允许参数/)
  await assert.rejects(service.run({analysis:'arbitrary-spice'}),/不支持/)
  await assert.rejects(service.run({analysis:'divider-dc',r1:'0'}),/超出允许范围/)
  const stored=await service.get(divider.id)
  assert.equal(stored.status,'passed')
  assert.equal((await service.list()).length,3)
  assert.equal(existsSync(join(root,'reports',`${divider.id}.json`)),true)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('SimulationService reports engine unavailable instead of producing a passing result',async()=>{
 const root=await mkdtemp(join(tmpdir(),'makermind-simulation-missing-'))
 try{
  const service=new SimulationService({directory:join(root,'reports'),engineResolver:()=>({available:false,path:'',source:'missing'})})
  const report=await service.run({analysis:'divider-dc'})
  assert.equal(report.status,'engine-unavailable')
  assert.equal(report.verified,false)
  assert.equal(report.measured,undefined)
  assert.equal(report.error.code,'NGSPICE_UNAVAILABLE')
  const capabilities=await service.capabilities()
  assert.equal(capabilities.local.status,'engine-unavailable')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('gateway lets the model propose a change but exposes no apply, save or rollback tool',async(t)=>{
 const request=global.fetch
 let proposed=0,secondRequest=''
 global.fetch=async(_,options)=>{
  const body=JSON.parse(options.body)
  if(body.tools){
   const names=body.tools.map(tool=>tool.function.name)
   assert.equal(names.includes('eda_propose_change'),true)
   assert.equal(names.some(name=>/apply|save|rollback|execute/.test(name)),false)
   return Response.json({choices:[{message:{tool_calls:[{function:{name:'eda_propose_change',arguments:'{"kind":"schematic.setComponentName","ref":"R1","expected":"10k","value":"20k"}'}}]}}]})
  }
  proposed++;secondRequest=JSON.stringify(body)
  return new Response('data: plan ready\n\n',{headers:{'content-type':'text/event-stream'}})
 }
 t.after(()=>{global.fetch=request})
 const cfg={name:'test',base:'https://example.org',key:'dummy',id:'x',model:'m'}
 const eda={status:()=>({path:'D:/fixture/Sample.eprj3'}),read:async()=>({uuid:'p',type:1,document:'d',components:[]})}
 const mutation={propose:async(input)=>({id:'plan-1',state:'proposed',projectName:'Sample',operation:input.operation,target:{documentName:'P1',documentType:'原理图',ref:'R1'},before:{name:'10k'},expectedAfter:{name:'20k'}})}
 const {conversations,message}=await boundChat(t)
 const g=await gateway(()=>[cfg],eda,()=>true,{mutation,conversations})
 t.after(()=>g.server.close())
 const response=await request(g.url+'/x/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+g.token},body:JSON.stringify({model:'m',stream:true,messages:[{role:'user',content:message('把 R1 从 10k 改成 20k')}]})})
 assert.match(await response.text(),/plan ready/)
 assert.equal(proposed,1)
 assert.match(secondRequest,/工程尚未修改/)
 assert.doesNotMatch(secondRequest,/D:\/fixture/)
})
test('reference resolution binds objects to the current document and produces a protected prompt context',()=>{
 const snapshot={
  project:{uuid:'p1',name:'Demo'},
  boards:[{id:'b1',name:'Board1',schematic:{id:'s1',name:'S1',pages:[{id:'page1',name:'P1'}]},pcb:{id:'pcb1',name:'PCB1'}}],
  currentDocument:{id:'page1',type:1,name:'P1'},
  components:[{primitiveId:'r1-id',ref:'R1',name:'10k',manufacturerId:'',footprint:'R0603'}],
  nets:[],
 }
 const refs=[
  {kind:'component',projectUuid:'p1',boardId:'b1',documentId:'page1',documentType:'schematic',primitiveId:'r1-id',ref:'R1',name:'old',footprint:'old'},
  {kind:'board',projectUuid:'p1',boardId:'b1',name:'Board1'},
 ]
 const resolved=resolveMakerMindReferences(refs,snapshot)
 assert.equal(resolved.valid,true)
 assert.equal(resolved.references[0].name,'10k')
 assert.match(resolved.context,/\[MakerMind 引用上下文\]/)
 assert.match(resolved.context,/R1：当前值=10k，封装=R0603/)
 const prompt=appendMakerMindReferenceContext('这个电阻有什么影响？',resolved.context)
 assert.equal(extractMakerMindReferenceContext(prompt),resolved.context)
 const switched=resolveMakerMindReferences(refs,{...snapshot,project:{uuid:'p2',name:'Other'}})
 assert.equal(switched.valid,false)
 assert.match(switched.references[0].invalidReason,/工程已切换/)
 const otherDocument=resolveMakerMindReferences(refs,{...snapshot,currentDocument:{id:'pcb1',type:3,name:'PCB1'}})
 assert.equal(otherDocument.valid,false)
 assert.match(otherDocument.references[0].invalidReason,/其他文档/)
 const deleted=resolveMakerMindReferences(refs,{...snapshot,components:[]})
 assert.equal(deleted.valid,false)
})
test('focus object validates official targets, selects and zooms a component, cross-probes nets and activates EDA',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'visible',status:'alive',headless:false,path:'D:/Tests/Live.eprj3',mode:'HALF_OFFLINE'}]
  if(args[0]==='activate')return {}
  if(args[0]==='invoke'){
   const code=args[args.indexOf('--code')+1]
   if(code.includes('doSelectPrimitives'))return {selected:true,zoomed:true,crossProbed:false,warning:'',documentId:'page1',tabId:'tab1',type:1}
   return null
  }
  if(args[0]==='open')return {sessionId:'visible'}
  return {uuid:'p1',project:'Live',document:'page1'}
 })
 await a.connect(true)
 a.select('visible')
 a.current={uuid:'p1',project:'Live',document:'page1'}
 a.currentPath='D:/Tests/Live.eprj3'
 const result=await a.focusObject({kind:'component',projectUuid:'p1',boardId:'b1',documentId:'page1',primitiveId:'r1-id',ref:'R1'})
 assert.equal(result.selected,true)
 assert.equal(result.activated,true)
 const invoke=calls.find(args=>args[0]==='invoke'&&String(args[args.indexOf('--code')+1]).includes('doSelectPrimitives'))
 assert.ok(invoke)
 assert.match(invoke[invoke.indexOf('--code')+1],/doSelectPrimitives\(\[target\.primitiveId\]\)/)
 assert.match(invoke[invoke.indexOf('--code')+1],/zoomToSelectedPrimitives/)
 await assert.rejects(a.focusObject({kind:'component',projectUuid:'p1',boardId:'b1',documentId:'page1',primitiveId:'../x'}),/图元标识无效/)
})
test('focus object opens a visible official editor when the selected local project session is hidden',async()=>{
 const calls=[]
 let visible=false
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'hidden',status:'alive',headless:true,path:'D:/Tests/Local.eprj3'}]
  if(args[0]==='open'){
   assert.deepEqual(args,['open','--no-headless','--mode','half_offline','--path','D:/Tests/Local.eprj3'])
   visible=true
   return {sessionId:'visible'}
  }
  if(args[0]==='activate')return {}
  if(args[0]==='invoke'){
   const code=args[args.indexOf('--code')+1]
   const session=args[args.indexOf('--session')+1]
   if(code.includes('doSelectPrimitives')){
    assert.equal(session,'visible')
    return {selected:true,zoomed:true,crossProbed:false,warning:'',documentId:'page1',tabId:'tab1',type:1}
   }
   return {uuid:'p1',project:'Local',document:'page1'}
  }
  throw Error('unexpected '+args.join(' '))
 })
 a.selected='hidden'
 a.windows=['hidden']
 a.current={uuid:'p1',project:'Local',document:'page1'}
 a.currentPath='D:/Tests/Local.eprj3'
 const result=await a.focusObject({kind:'component',projectUuid:'p1',boardId:'b1',documentId:'page1',primitiveId:'r1-id',ref:'R1'})
 assert.equal(visible,true)
 assert.equal(result.sessionId,'visible')
 assert.equal(result.activated,true)
 assert.equal(result.backgroundSessionId,'hidden')
 assert.equal(a.selected,'hidden')
 assert.ok(!calls.some(args=>args[0]==='open'&&args.includes('--headless')))
})
test('focus object reuses a matching visible local project session without opening another editor',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [
   {sessionId:'hidden',status:'alive',headless:true,path:'D:/Tests/Local.eprj3',mode:'HALF_OFFLINE'},
   {sessionId:'visible',status:'alive',headless:false,path:'D:\\Tests\\Local.eprj3',mode:'HALF_OFFLINE'},
  ]
  if(args[0]==='activate')return {}
  if(args[0]==='open')throw Error('must reuse the visible local session')
  if(args[0]==='invoke'){
   const code=args[args.indexOf('--code')+1]
   if(code.includes('doSelectPrimitives')){
    assert.equal(args[args.indexOf('--session')+1],'visible')
    return {selected:true,zoomed:true,crossProbed:false,warning:'',documentId:'page1',tabId:'tab1',type:1}
   }
  }
  throw Error('unexpected '+args.join(' '))
 })
 a.selected='hidden'
 a.windows=['hidden']
 a.current={uuid:'p1',project:'Local',document:'page1'}
 a.currentPath='D:/Tests/Local.eprj3'
 const result=await a.focusObject({kind:'component',projectUuid:'p1',boardId:'b1',documentId:'page1',primitiveId:'r1-id',ref:'R1'})
 assert.equal(result.sessionId,'visible')
 assert.equal(result.activated,true)
 assert.equal(result.backgroundSessionId,'hidden')
 assert.equal(a.selected,'hidden')
 assert.equal(a.current.uuid,'p1')
 assert.ok(!calls.some(args=>args[0]==='open'))
})
test('focus object selects online content in the background session then opens an exact visible editor mirror',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [
   {sessionId:'hidden-online',status:'alive',headless:true,path:null,mode:'ONLINE',origin:'cli'},
   {sessionId:'visible-online',status:'alive',headless:false,path:null,title:'嘉立创EDA',mode:'ONLINE',origin:'user'},
  ]
  if(args[0]==='activate')return {}
  if(args[0]==='open')throw Error('must not create another CLI online session')
  if(args[0]==='invoke'){
   const code=args[args.indexOf('--code')+1]
   const session=args[args.indexOf('--session')+1]
   if(code.includes('return {loggedIn:realAccount'))return {loggedIn:true,displayName:'Maker',avatar:''}
   if(code.includes('doSelectPrimitives')){
    assert.equal(session,'hidden-online')
    const cliArgs=JSON.parse(args[args.indexOf('--args')+1])
    return {selected:true,zoomed:true,crossProbed:false,warning:'',documentId:'page1',tabId:'tab1',type:1,windowOpened:cliArgs.openWindow===true}
   }
   if(code.includes('openWindowSelf')){
    assert.equal(session,'hidden-online')
    return {opened:true,href:'https://pro.lceda.cn/editor#id=cloud-1,tab=*page1@cloud-1'}
   }
  }
  throw Error('unexpected '+args.join(' '))
 })
 a.selected='hidden-online'
 a.windows=['hidden-online']
 a.current={uuid:'cloud-1',project:'Cloud project',document:'page1'}
 a.currentPath=''
 const result=await a.focusObject({kind:'component',projectUuid:'cloud-1',boardId:'b1',documentId:'page1',primitiveId:'r1-id',ref:'R1'})
 assert.equal(result.sessionId,'hidden-online')
 assert.equal(result.backgroundSessionId,'hidden-online')
 assert.equal(a.selected,'hidden-online')
 assert.equal(a.current.uuid,'cloud-1')
 assert.equal(result.windowOpened,true)
 assert.ok(!calls.some(args=>args[0]==='open'))
})
test('focus object opens one visible mirror per target and keeps the background project binding',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'hidden-online',status:'alive',headless:true,path:null,mode:'ONLINE',origin:'cli'}]
  if(args[0]==='open')throw Error('must not create another CLI visible session')
  if(args[0]==='activate')return {}
  if(args[0]==='invoke'){
   const code=args[args.indexOf('--code')+1]
   const session=args[args.indexOf('--session')+1]
   if(code.includes('return {loggedIn:realAccount'))return {loggedIn:true,displayName:'Maker',avatar:''}
   if(code.includes('doSelectPrimitives')){
    assert.equal(session,'hidden-online')
    const cliArgs=JSON.parse(args[args.indexOf('--args')+1])
    return {selected:true,zoomed:true,crossProbed:false,warning:'',documentId:'page1',tabId:'tab1',type:1,windowOpened:cliArgs.openWindow===true}
   }
   if(code.includes('openWindowSelf')){
    assert.equal(session,'hidden-online')
    return {opened:true,href:'https://pro.lceda.cn/editor#id=cloud-1,tab=*page1@cloud-1'}
   }
  }
  throw Error('unexpected '+args.join(' '))
 })
 a.selected='hidden-online'
 a.windows=['hidden-online']
 a.current={uuid:'cloud-1',project:'Cloud project',document:'page1'}
 a.currentPath=''
 const target={kind:'component',projectUuid:'cloud-1',boardId:'b1',documentId:'page1',primitiveId:'r1-id',ref:'R1'}
 const first=await a.focusObject(target)
 const second=await a.focusObject(target)
 assert.equal(first.sessionId,'hidden-online')
 assert.equal(second.sessionId,'hidden-online')
 assert.equal(second.backgroundSessionId,'hidden-online')
 assert.equal(a.selected,'hidden-online')
 assert.equal(a.current.uuid,'cloud-1')
 assert.equal(first.windowOpened,true)
 assert.equal(second.windowOpened,false)
 assert.ok(!calls.some(args=>args[0]==='open'))
})
test('focus object refuses an unlogged online target without opening a blank visible editor',async()=>{
 const calls=[]
 const a=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  calls.push(args)
  if(args[0]==='--help')return '4.1.140'
  if(args[0]==='session')return [{sessionId:'hidden-online',status:'alive',headless:true,path:null,mode:'ONLINE',origin:'cli'}]
  if(args[0]==='invoke'&&args[args.indexOf('--code')+1].includes('MM_LOGIN_REQUIRED'))throw Error('嘉立创 EDA 账号尚未登录，请在 MakerMind 左下角账号菜单登录后再定位在线工程')
  if(args[0]==='open')throw Error('must not open an unlogged visible editor')
  throw Error('unexpected '+args.join(' '))
 })
 a.selected='hidden-online'
 a.windows=['hidden-online']
 a.current={uuid:'cloud-1',project:'Cloud project',document:'page1'}
 a.currentPath=''
 a.accountReadyTimeout=0
 await assert.rejects(
  a.focusObject({kind:'component',projectUuid:'cloud-1',boardId:'b1',documentId:'page1',primitiveId:'r1-id',ref:'R1'}),
  /尚未登录/,
 )
 assert.ok(!calls.some(args=>args[0]==='open'))
})
test('gateway asks before sending MakerMind reference context to an external model and stops when rejected',async(t)=>{
 const request=global.fetch
 let fetchCalls=0,confirmDetail=''
 global.fetch=async()=>{fetchCalls++;return new Response('data: never\n\n')}
 t.after(()=>{global.fetch=request})
 const cfg={id:'external',name:'External',base:'https://example.org',model:'m',key:'k'}
 const g=await gateway(()=>[cfg],{status:()=>({})},async (_cfg,detail)=>{confirmDetail=detail;return false})
 t.after(()=>g.server.close())
 const prompt=appendMakerMindReferenceContext('这个电阻有什么影响？','[MakerMind 引用上下文]\n- 原理图 / R1：当前值=10k，封装=R0603\n[/MakerMind 引用上下文]')
 const response=await request(g.url+'/external/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+g.token},body:JSON.stringify({model:'m',stream:true,messages:[{role:'user',content:prompt}]})})
 assert.equal(response.status,400)
 assert.equal(fetchCalls,0)
 assert.match(confirmDetail,/R1：当前值=10k/)
})
test('wish generation builds an official recipe with canonical schematic fanout and geometry-grounded PCB routing',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mm-wish-'))
 try{
  const fixture=JSON.parse(readFileSync(join(process.cwd(),'resources','easyeda','skills','easyeda-eprj3-skill','test','fixtures','ai-resistor-link.json'),'utf8'))
  fixture.parts[0].value='10k';fixture.parts[1].value='20k'
  const opened=[],closed=[],events=[]
  let openedProject
  let currentPath='',modelCalls=0
  const service=new WishService({
   root:join(root,'wish-projects'),
   editor:{
    openProject:async path=>{currentPath=path;opened.push(path);return {project:'桌面测试板',path,uuid:opened.length===1?'draft':'generated'}},
    closeSession:async id=>{closed.push(id)},
    standardizeValues:async(_path,spec)=>{assert.equal(spec.schematicName,'Schematic1');assert.equal(spec.pageName,'P1');return {values:spec.updates.map(item=>({...item,primitiveId:'p-'+item.ref}))}},
    currentPath:()=>currentPath,
    sessionId:()=> 'draft-session',
    sessionIdsForPath:async()=> ['stale-session','draft-session'],
   },
   complete:async(_cfg,messages)=>{
    modelCalls++
    if(modelCalls===1)return 'not json yet'
    if(modelCalls===2){
     assert.match(messages.at(-1).content,/官方 recipe\.js/)
     assert.match(messages.at(-1).content,/不是可解析/)
     return '规划如下：\n```json\n'+JSON.stringify({
      recipe:'led-indicator',set:{rf:'1k'},net:{LED_CTRL:'+5V'},board:{width:900,height:500,layers:2},
      pcb:{place:{J1:[150,250,0],R1:[450,250,0],D1:[750,250,0]}}
     })+'\n```'
    }
    assert.match(messages[0].content,/Routing Geometry/)
    assert.match(messages[0].content,/420\.34/)
    assert.match(messages[0].content,/781\.1/)
    return '```json\n'+JSON.stringify({pcb:{
     tracks:[
      {net:'+5V',layer:1,width:12,points:[[100,250],[100,350],[420.34,350],[420.34,250]]},
      {net:'LED_A',layer:1,width:12,points:[[479.66,250],[479.66,150],[781.1,150],[781.1,250]]},
      {net:'GND',layer:1,width:16,points:[[200,250],[200,220]]},
      {net:'GND',layer:2,width:16,points:[[200,220],[718.9,220]]},
      {net:'GND',layer:1,width:16,points:[[718.9,220],[718.9,250]]},
     ],
     vias:[{net:'GND',at:[200,220],diameter:26,drill:12},{net:'GND',at:[718.9,220],diameter:26,drill:12}],
    }})+'\n```'
   },
   notify:payload=>events.push(payload),
   onProjectOpened:project=>{openedProject=project},
   now:()=>1234,
  })
  const draft=await service.createDraft('桌面测试板')
  assert.equal(draft.draft,true)
  assert.equal(draft.path,currentPath)
  assert.equal(existsSync(join(draft.path,'.makermind-wish.json')),true)
  const result=await service.generate({},'做一个 USB 供电的串联双电阻回路')
  assert.equal(result.status,'generated')
  assert.equal(result.summary.parts,3)
  assert.equal(result.summary.routed,true)
  assert.equal(result.summary.attempts,3)
  assert.equal(result.summary.planAttempts,2)
  assert.equal(result.summary.routeAttempts,1)
  assert.equal(result.summary.recipe,'led-indicator')
  assert.equal(result.summary.schematicStyle,'module-box-net-fanout')
  assert.equal(modelCalls,3)
  assert.equal(result.summary.schematic.segments,6)
  assert.equal(result.summary.schematic.flags,4)
  assert.equal(result.summary.schematic.ports,2)
  assert.equal(result.summary.tracks,9)
  assert.equal(result.summary.vias,2)
  assert.equal(result.summary.audit.lintScore,100)
  assert.ok(result.summary.audit.drcScore >= 90)
  assert.deepEqual(result.summary.valueReadback.map(item=>[item.ref,item.value]),[['R1','1k'],['D1','RED']])
  assert.equal(result.summary.components.find(item=>item.ref==='R1').value,'1k')
  assert.equal(result.summary.components.find(item=>item.ref==='D1').value,'RED')
  assert.deepEqual(result.summary.gates,{format:true,erc:true,intent:true,layout:true,drc:true,designAudit:true,schematicPcbNetlist:true})
  assert.deepEqual([...closed].sort(),['draft-session','stale-session'])
  const finalPath=currentPath
  assert.notEqual(finalPath,draft.path)
  assert.deepEqual(opened,[draft.path,finalPath])
  assert.equal(openedProject.path,finalPath)
  assert.equal(openedProject.previousPath,draft.path)
  assert.equal(existsSync(join(finalPath,'桌面测试板.eprj3')),true)
  assert.equal(JSON.parse(readFileSync(join(draft.path,'.makermind-wish.json'),'utf8')).state,'published')
  assert.equal(events.at(-1).stage,'generated')
  const again=await new WishService({
   root:join(root,'wish-projects'),
   editor:{openProject:async path=>{currentPath=path;opened.push(path);return {path}},closeSession:async id=>{closed.push(id)},currentPath:()=>currentPath,sessionId:()=> 'draft-session-2'},
   complete:async()=> 'not json',
   notify:payload=>events.push(payload),
  }).createDraft('失败保护')
  const second=new WishService({
   root:join(root,'wish-projects'),
   editor:{openProject:async path=>{currentPath=path;return {path}},closeSession:async id=>{closed.push(id)},currentPath:()=>currentPath,sessionId:()=> 'draft-session-2'},
   complete:async()=> 'not json',
   notify:payload=>events.push(payload),
  })
  const before=readFileSync(join(again.path,'.makermind-wish.json'),'utf8')
  await assert.rejects(()=>second.generate({},'做一个不存在的东西'),/不是可解析/)
  assert.equal(events.filter(event=>event.stage==='repairing').length,3)
  assert.equal(currentPath,again.path)
  assert.equal(readFileSync(join(again.path,'.makermind-wish.json'),'utf8'),before)
  assert.equal(closed.filter(id=>id==='draft-session-2').length,0)
  assert.equal(events.at(-1).stage,'failed')
 }finally{await rm(root,{recursive:true,force:true})}
})
test('wish inputs reject code, paths, schematic-only output and non-draft projects',()=>{
 const fixture=JSON.parse(readFileSync(join(process.cwd(),'resources','easyeda','skills','easyeda-eprj3-skill','test','fixtures','ai-resistor-link.json'),'utf8'))
 fixture.parts[0].value='10k';fixture.parts[1].value='20k'
 assert.equal(validateWishDesign(fixture,'改名后的工程').name,'改名后的工程')
 assert.throws(()=>validateWishDesign({...fixture,shell:'whoami'},'x'),/未允许字段/)
 assert.throws(()=>validateWishDesign({...fixture,pcb:false},'x'),/同时交付/)
 assert.throws(()=>validateWishDesign({...fixture,pcb:{...fixture.pcb,mode:'placed-only'}},'x'),/完成布线/)
 const expandedPreset=JSON.parse(JSON.stringify(fixture))
 expandedPreset.parts[0].symbol={name:'RES',pins:['1:P1','2:P2']}
 assert.throws(()=>validateWishDesign(expandedPreset,'x'),/直接写字符串.*RES/)
 const missingValue=JSON.parse(JSON.stringify(fixture));delete missingValue.parts[0].value
 assert.throws(()=>validateWishDesign(missingValue,'x'),/真实 value/)
 const copiedFootprint=JSON.parse(JSON.stringify(fixture));copiedFootprint.parts[0].value='R0603'
 assert.throws(()=>validateWishDesign(copiedFootprint,'x'),/不能留空或照抄/)
 const ledWithoutPolarity={...fixture,parts:[{id:'D1',symbol:'LED',footprint:'LED0603',value:'RED',pins:{'1':'LED_A','2':'GND'}}]}
 assert.throws(()=>validateWishDesign(ledWithoutPolarity,'x'),/polarity/)
 const service=new WishService({root:join(tmpdir(),'mm-wish-外部'),editor:{currentPath:()=>join(tmpdir(),'someone-else.eprj3')}})
 assert.throws(()=>service.draftForCurrentProject(),/只写入 MakerMind/)
 return assert.rejects(()=>service.createDraft('../越界工程'),/路径分隔符/).then(()=>{
 const tool=tools.find(item=>item.function.name==='wish_generate')
 assert.ok(tool)
 assert.deepEqual(tool.function.parameters.required,['wish'])
 return assert.rejects(()=>execute({}, {name:'wish_generate',arguments:'{"wish":"灯","path":"C:/secret"}'},{wish:{generate:async()=>({})}}),/工具参数无效/)
 })
})
test('wish project swap retries transient Windows directory locks after EasyEDA session close',async()=>{
 let calls=0
 const attempts=await renameDirectoryWithRetry('draft','backup',{
  attempts:5,
  delay:0,
  wait:async()=>{},
  rename:(source,target)=>{
   calls++
   assert.equal(source,'draft')
   assert.equal(target,'backup')
   if(calls<3){const error=Error('resource busy');error.code='EBUSY';throw error}
  },
 })
 assert.equal(attempts,3)
 await assert.rejects(()=>renameDirectoryWithRetry('draft','backup',{
  attempts:2,
  delay:0,
  wait:async()=>{},
  rename:()=>{const error=Error('resource busy');error.code='EBUSY';throw error},
 }),/resource busy/)
})
test('published drafts are cleaned on next startup and project library entries migrate to the promoted path',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mm-wish-swap-'))
 try{
  const draft=join(root,'draft.eprj3')
  mkdirSync(draft)
  writeFileSync(join(draft,'.makermind-wish.json'),JSON.stringify({version:1,state:'published',id:'id',name:'Published'}))
  assert.equal(existsSync(draft),true)
  new WishService({root})
  assert.equal(existsSync(draft),false)
  const migrated=rememberCurrentProject([
   {id:'local:old',source:'local',edaProjectUuid:'old',localPath:'D:/wish/draft.eprj3',name:'Draft',pinned:false},
  ],{uuid:'new',name:'Published',path:'D:/wish/final.eprj3',previousPath:'D:/wish/draft.eprj3'})
  assert.equal(migrated.changed,true)
  assert.equal(migrated.projects.length,1)
  assert.equal(migrated.projects[0].localPath,'D:/wish/final.eprj3')
  assert.equal(migrated.projects[0].edaProjectUuid,'new')
 }finally{await rm(root,{recursive:true,force:true})}
})
test('gateway rejects direct generation without manual confirmation',async(t)=>{
 const request=global.fetch
 let planCalls=0,finalBody=''
 global.fetch=async(_,options)=>{
  const body=JSON.parse(options.body)
  if(body.tools){
   planCalls++
   const names=body.tools.map(tool=>tool.function.name)
   assert.equal(names.includes('wish_generate'),false)
   assert.equal(names.some(name=>/execute|terminal|script/.test(name)),false)
   return Response.json({choices:[{message:{tool_calls:[{function:{name:'wish_generate',arguments:'{"wish":"做一个串联双电阻回路"}'}}]}}]})
  }
  finalBody=JSON.stringify(body)
  return new Response('data: generated\n\n',{headers:{'content-type':'text/event-stream'}})
 }
 t.after(()=>{global.fetch=request})
 const cfg={name:'test',base:'https://example.org',key:'dummy',id:'x',model:'m'}
 const eda={selected:'draft-session',current:{uuid:'draft-uuid',document:''},status:()=>({path:'D:/draft.eprj3'})}
 let generated=0
 const wish={generate:async(cfg,wish,{signal})=>{generated++;assert.ok(signal);eda.selected='generated-session';eda.current={uuid:'generated-uuid',document:''};return {status:'generated',projectName:'Demo',summary:{parts:2,gates:{drc:true}}}}}
 const {conversations,message}=await boundChat(t)
 const g=await gateway(()=>[cfg],eda,()=>true,{wish,conversations})
 t.after(()=>g.server.close())
 const response=await request(g.url+'/x/v1/chat/completions',{method:'POST',headers:{authorization:'Bearer '+g.token},body:JSON.stringify({model:'m',stream:true,messages:[{role:'user',content:message('我想做一个串联双电阻回路')}]})})
 assert.match(await response.text(),/需求卡/)
 assert.equal(planCalls,1)
 assert.equal(generated,0)
 assert.equal(finalBody,'')
})

function reviewFixture(){
 return {
  capturedAt:1700000000000,
  project:{uuid:'project-review',name:'Review Fixture',path:'D:/fixtures/review.eprj3'},
  boards:[{
   id:'board-1',name:'Board1',
   schematic:{
    pages:[{
     id:'page-1',name:'P1',
     components:[
      {ref:'R1',primitiveId:'rp1',uniqueId:'u1',name:'10k',footprint:'R0603',manufacturerId:'',addIntoBom:true,addIntoPcb:true,pins:[{number:'1',name:'1',type:'IN',noConnected:false},{number:'2',name:'2',type:'IN',noConnected:false}]},
      {ref:'U1',primitiveId:'up1',uniqueId:'u2',name:'MCU',footprint:'QFN-16',manufacturerId:'',addIntoBom:true,addIntoPcb:true,pins:[{number:'1',name:'VDD',type:'PWR',noConnected:false}]},
      {ref:'U1',primitiveId:'up2',uniqueId:'u3',name:'MCU duplicate',footprint:'QFN-16',manufacturerId:'',addIntoBom:true,addIntoPcb:true,pins:[{number:'1',name:'VDD',type:'PWR',noConnected:false}]},
     ],
     drc:[{ruleName:'Unconnected pin',severity:'error',explanation:'Official ERC detected an unconnected pin.'}],
    }],
    netlist:{
     version:'2',
     components:{
      u1:{props:{Designator:'R1',Name:'10k',DeviceName:'10k',FootprintName:'R0603','Add into BOM':'yes','Convert to PCB':'yes','Unique ID':'u1'},pinInfoMap:{'1':{number:'1',name:'1',net:'ONLY_ONE'},'2':{number:'2',name:'2',net:'SHARED'}}},
      u2:{props:{Designator:'U1',Name:'MCU',DeviceName:'MCU',FootprintName:'QFN-16','Add into BOM':'yes','Convert to PCB':'yes','Unique ID':'u2'},pinInfoMap:{'1':{number:'1',name:'VDD',net:'SHARED'}}},
     },
    },
    netlistError:'',
   },
   pcb:{
    id:'pcb-1',name:'PCB1',
    components:[
     {ref:'R1',primitiveId:'pcb-r1',uniqueId:'u1',name:'10k',footprint:'R0603',addIntoBom:true,layer:1,x:1,y:2,rotation:0,pads:[{padId:'p1',number:'1',net:'WRONG',x:1,y:1,layer:1},{padId:'p2',number:'2',net:'SHARED',x:2,y:1,layer:1}]},
     {ref:'C9',primitiveId:'pcb-c9',uniqueId:'u9',name:'100nF',footprint:'C0603',addIntoBom:true,layer:1,x:3,y:4,rotation:0,pads:[{padId:'p9',number:'1',net:'SHARED',x:3,y:4,layer:1}]},
     {ref:'R1',primitiveId:'pcb-r1b',uniqueId:'u10',name:'10k',footprint:'R0603',addIntoBom:true,layer:2,x:5,y:6,rotation:0,pads:[]},
    ],
    nets:[{name:'SHARED',length:12.5,color:null},{name:'WRONG',length:4,color:null}],
    drc:{state:'failed',totalCount:1,violations:[{ruleName:'Import Changes',errorType:'Netlist Error',explanation:'PCB and schematic netlist does not match.'}]},
    drcError:'',
   },
  }],
  schematicNetlist:null,
  schematicNetlistError:'',
 }
}

test('project graph normalization merges official netlist, canvas metadata, PCB pads and official checks',()=>{
 const graph=normalizeProjectGraph(reviewFixture())
 assert.equal(graph.schemaVersion,1)
 assert.equal(graph.project.name,'Review Fixture')
 assert.equal(graph.pages.length,1)
 assert.equal(graph.components.length,3)
 assert.equal(graph.components.find(item=>item.ref==='R1').pins.find(pin=>pin.number==='1').net,'ONLY_ONE')
 assert.equal(graph.pcbBoards[0].components.length,3)
 assert.equal(graph.pcbBoards[0].components[0].pads[0].net,'WRONG')
 assert.equal(graph.nets.find(net=>net.name==='SHARED').pinCount,2)
 assert.equal(graph.nets.find(net=>net.name==='ONLY_ONE').pinCount,1)
 assert.equal(graph.officialChecks.schematicDrc.length,1)
 assert.equal(graph.officialChecks.pcbDrc.length,1)
 assert.equal(graph.sources.schematicNetlist,'sch_Netlist.getNetlist:json-v2')
})

test('evidence-based review finds reference, connectivity, BOM, PCB consistency and official DRC evidence',()=>{
 const report=analyzeProjectGraph(normalizeProjectGraph(reviewFixture()))
 const rules=new Set(report.findings.map(item=>item.ruleId))
 for(const expected of [
  'MM-DUPLICATE-REF',
  'MM-SINGLE-PIN-NET',
  'MM-MISSING-MPN',
  'MM-PCB-DUPLICATE-REF',
  'MM-PCB-ONLY-COMPONENT',
  'MM-PAD-NET-MISMATCH',
  'OFFICIAL-SCH-DRC',
  'OFFICIAL-NETLIST-MISMATCH',
 ])assert.equal(rules.has(expected),true,`missing ${expected}`)
 assert.equal(report.summary.status,'failed')
 assert.ok(report.summary.errors>=3&&report.summary.warnings>=2)
 const duplicate=report.findings.find(item=>item.ruleId==='MM-DUPLICATE-REF')
 assert.equal(duplicate.confidence,'deterministic')
 assert.equal(duplicate.evidenceSource,'topology')
 assert.equal(duplicate.category,'annotation-and-bom')
 assert.ok(duplicate.recommendation)
 assert.ok(duplicate.objects.some(item=>item.ref==='U1'))
 assert.match(duplicate.id,/^MM-DUPLICATE-REF:/)
 const rerun=analyzeProjectGraph(normalizeProjectGraph(reviewFixture()))
 assert.deepEqual(rerun.findings.map(item=>item.id),report.findings.map(item=>item.id))
})

test('cross-page duplicate references are distinguished from legitimate multi-unit symbols',()=>{
 const raw={project:{uuid:'cross-page',name:'Cross page'},boards:[{id:'b1',name:'Board1',schematic:{pages:[
  {id:'p1',name:'P1',components:[{ref:'U1',uniqueId:'unit-a',primitiveId:'a',name:'MCU A',addIntoPcb:true,pins:[]}],drc:[]},
  {id:'p2',name:'P2',components:[{ref:'U1',uniqueId:'unit-b',primitiveId:'b',name:'MCU B',addIntoPcb:true,pins:[]}],drc:[]},
 ]}}],schematicNetlist:null,schematicNetlistError:'offline test'}
 const report=analyzeProjectGraph(normalizeProjectGraph(raw))
 const cross=report.findings.find(item=>item.ruleId==='MM-CROSS-PAGE-DUPLICATE-REF')
 assert.ok(cross)
 assert.equal(cross.evidence.crossPage,true)
 assert.deepEqual(cross.evidence.pages,['P1','P2'])
 assert.equal(report.findings.some(item=>item.ruleId==='MM-DUPLICATE-REF'),false)

 const multiUnit=JSON.parse(JSON.stringify(raw))
 multiUnit.boards[0].schematic.pages[1].components[0].uniqueId='unit-a'
 const clean=analyzeProjectGraph(normalizeProjectGraph(multiUnit))
 assert.equal(clean.findings.some(item=>item.ruleId.includes('DUPLICATE-REF')),false)
})

test('missing official schematic and PCB checks stay unverified instead of becoming a pass',()=>{
 const raw={
  project:{uuid:'unknown-checks',name:'Unknown checks'},
  boards:[{
   id:'b1',name:'Board1',
   schematic:{pages:[{id:'p1',name:'P1',components:[]}],netlist:{components:{}}},
   pcb:{id:'pcb1',name:'PCB1',components:[],nets:[]},
  }],
 }
 const graph=normalizeProjectGraph(raw)
 const report=analyzeProjectGraph(graph)
 const rules=new Set(report.findings.map(item=>item.ruleId))
 assert.equal(rules.has('OFFICIAL-SCH-DRC-UNAVAILABLE'),true)
 assert.equal(rules.has('OFFICIAL-PCB-DRC-UNAVAILABLE'),true)
 assert.equal(report.summary.status,'passed_with_warnings')
 assert.equal(report.summary.passed,false)
})

test('review service persists an atomic report without retaining the full graph and reloads it',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mm-review-'))
 try{
  const service=new ReviewService({directory:join(root,'reviews')})
  await service.init()
  assert.equal(service.get(),null)
  const report=service.run(reviewFixture(),{trigger:'user'})
  assert.equal(report.trigger,'user')
  assert.equal(report.persistenceError,undefined)
  assert.equal(Object.hasOwn(report,'graph'),false)
  const file=join(root,'reviews','latest.json')
  assert.equal(existsSync(file),true)
  assert.equal(existsSync(file+'.tmp'),false)
  const persisted=JSON.parse(readFileSync(file,'utf8'))
  assert.equal(persisted.id,report.id)
  assert.equal(Object.hasOwn(persisted,'graph'),false)
  const restored=new ReviewService({directory:join(root,'reviews')})
  await restored.init()
  assert.equal(restored.get().id,report.id)
  assert.equal(restored.get().project.uuid,'project-review')
 }finally{await rm(root,{recursive:true,force:true})}
})

test('review service reports persistence failures instead of claiming the report was saved',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mm-review-fail-'))
 try{
  const blocked=join(root,'not-a-directory')
  writeFileSync(blocked,'occupied')
  const service=new ReviewService({directory:blocked})
  const report=service.run(reviewFixture())
  assert.ok(report.persistenceError)
  assert.equal(service.get().id,report.id)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('review tools are fixed read-only operations and the adapter uses the official invoke allowlist',async()=>{
 const names=tools.map(item=>item.function.name)
 assert.equal(names.includes('eda_run_review'),true)
 assert.equal(names.includes('eda_get_review'),true)
 assert.equal(names.some(name=>/execute|terminal|script/.test(name)),false)
 let code=''
 const adapter=new EasyEdaCliAdapter(process.execPath,async (_,args)=>{
  assert.equal(args[0],'invoke')
  assert.equal(args.includes('--session'),true)
  code=args[args.indexOf('--code')+1]
  return reviewFixture()
 })
 adapter.version='4.1.140';adapter.selected='review-session';adapter.current={uuid:'project-review'};adapter.currentPath='D:/fixtures/review.eprj3'
 const root=await mkdtemp(join(tmpdir(),'mm-review-tool-'))
 try{
  const reviews=new ReviewService({directory:join(root,'reviews')})
  const result=await execute(adapter,{name:'eda_run_review',arguments:'{}'},{review:reviews})
  assert.equal(result.report.project.name,'Review Fixture')
  assert.equal(result.report.findings.every(item=>item.ruleId),true)
  assert.equal(code.includes('sch_PrimitiveComponent.getAll'),true)
  assert.equal(code.includes('pcb_Drc.checkDetailed'),true)
  assert.equal(code.includes('sch_Netlist.getNetlist'),true)
  await assert.rejects(()=>execute(adapter,{name:'eda_run_review',arguments:'{"path":"C:/secret"}'},{review:reviews}),/工具参数无效/)
  const cached=await execute(adapter,{name:'eda_get_review',arguments:'{}'},{review:reviews})
  assert.equal(cached.report.id,result.report.id)
 }finally{await rm(root,{recursive:true,force:true})}
})

function crossDomainFixture(){
 const pageComponents=[
  {ref:'U1',primitiveId:'u1p',uniqueId:'u1',name:'ESP32-WROOM-32',footprint:'ESP32_WROOM_32_SUBSET',addIntoBom:true,addIntoPcb:true,pins:[]},
  {ref:'U2',primitiveId:'u2p',uniqueId:'u2',name:'SHT30-DIS',footprint:'DFN_8_SHT3X_SUBSET',addIntoBom:true,addIntoPcb:true,pins:[]},
  {ref:'SW1',primitiveId:'swp',uniqueId:'sw',name:'PUSH_BUTTON',footprint:'SW_4P',addIntoBom:true,addIntoPcb:true,pins:[]},
  {ref:'MH1',primitiveId:'mh1p',uniqueId:'mh1',name:'MOUNTING HOLE',footprint:'MH_M3',addIntoBom:false,addIntoPcb:true,pins:[]},
  {ref:'MH2',primitiveId:'mh2p',uniqueId:'mh2',name:'MOUNTING HOLE',footprint:'MH_M3',addIntoBom:false,addIntoPcb:true,pins:[]},
 ]
 const net=(ref,id,pins)=>({
  props:{Designator:ref,Name:id,DeviceName:id,FootprintName:'', 'Add into BOM':'yes','Convert to PCB':'yes','Unique ID':id},
  pinInfoMap:Object.fromEntries(Object.entries(pins).map(([number,value])=>[number,{number,name:number,net:value}])),
 })
 const pcb=[
  ['U1',1700,1200,'ESP32-WROOM-32','ESP32_WROOM_32_SUBSET'],
  ['U2',850,900,'SHT30-DIS','DFN_8_SHT3X_SUBSET'],
  ['SW1',2750,1200,'PUSH_BUTTON','SW_4P'],
  ['MH1',230,230,'MOUNTING HOLE','MH_M3'],
  ['MH2',2970,230,'MOUNTING HOLE','MH_M3'],
 ].map(([ref,x,y,name,footprint])=>({ref,primitiveId:'pcb-'+ref,uniqueId:'pcb-'+ref,name,footprint,x,y,rotation:0,layer:1,pads:[]}))
 return {
  capturedAt:1700000000000,
  project:{uuid:'project-cross',name:'Cross Fixture',path:'D:/fixtures/cross.eprj3'},
  boards:[{
   id:'board-cross',name:'Board1',
   schematic:{
    pages:[{id:'page-cross',name:'P1',components:pageComponents,drc:[]}],
    netlist:{version:'2',components:{
     u1:net('U1','u1',{1:'GND',2:'3V3',26:'BTN_SW1',33:'I2C_SDA',36:'I2C_SCL',38:'GND'}),
     u2:net('U2','u2',{1:'I2C_SDA',2:'GND',3:'NC',4:'I2C_SCL',5:'3V3',6:'3V3',7:'NC',8:'GND'}),
     sw:net('SW1','sw',{1:'GND',2:'GND',3:'BTN_SW1',4:'BTN_SW1'}),
     mh1:net('MH1','mh1',{1:'NC'}),
     mh2:net('MH2','mh2',{1:'NC'}),
    }},
    netlistError:'',
   },
   pcb:{
    id:'pcb-cross',name:'PCB1',outline:[[[0,0],[3200,0],[3200,2400],[0,2400]]],
    components:pcb,
    nets:['GND','3V3','BTN_SW1','I2C_SDA','I2C_SCL'].map(name=>({name,length:0,color:null})),
    drc:{state:'passed',violations:[],totalCount:0},drcError:'',
   },
  }],
  schematicNetlist:null,schematicNetlistError:'',
 }
}

function crossDomainConfig(){
 return {
  enclosure:{
   marginMm:4,wallMm:2.4,baseThicknessMm:2,lidThicknessMm:2.4,pcbThicknessMm:1.6,
   standoffHeightMm:3,topClearanceMm:6,standoffOuterDiameterMm:6,standoffHoleDiameterMm:3.2,
   cutoutEdgeClearanceMm:0.8,
   cutouts:[{id:'sw1-button',targetRef:'SW1',diameterMm:6.5}],
  },
  firmware:{
   board:'esp32dev',framework:'arduino',environment:'esp32dev',platform:'espressif32',platformVersion:'6.13.0',
   pinMap:[
    {mcuRef:'U1',pin:'26',gpio:4},
    {mcuRef:'U1',pin:'33',gpio:21},
    {mcuRef:'U1',pin:'36',gpio:22},
   ],
   pins:[
    {id:'sw1-unit-toggle',signal:'unit-toggle',mcuRef:'U1',mcuPin:'26',gpio:4,net:'BTN_SW1',targetRef:'SW1',targetPin:'3'},
    {id:'sht30-sda',signal:'i2c-sda',mcuRef:'U1',mcuPin:'33',gpio:21,net:'I2C_SDA',targetRef:'U2',targetPin:'1'},
    {id:'sht30-scl',signal:'i2c-scl',mcuRef:'U1',mcuPin:'36',gpio:22,net:'I2C_SCL',targetRef:'U2',targetPin:'4'},
   ],
  },
  locks:[
   {kind:'pcb-component',ref:'U1',fields:['x','y','footprint']},
   {kind:'pcb-component',ref:'MH1',fields:['x','y']},
  ],
 }
}

test('ProjectGraph preserves PCB outline bounds and converts locked geometry to millimetres',()=>{
 const graph=normalizeProjectGraph(crossDomainFixture())
 assert.deepEqual(graph.pcbBoards[0].bounds,{minX:0,minY:0,maxX:3200,maxY:2400})
 assert.equal(graph.pcbBoards[0].units,'mil')
 const geometry=extractBoardGeometry(graph)
 assert.equal(geometry.widthMm.toFixed(2),'81.28')
 assert.equal(geometry.depthMm.toFixed(2),'60.96')
 assert.equal(geometry.component('SW1').xMm.toFixed(3),'69.850')
})

test('CrossDomainService generates and reads back STEP, detects interference and lock violations, fixes a candidate and rolls back',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mm-cross-domain-'))
 try{
  const audit=new AuditLog({directory:join(root,'audit')})
  const service=new CrossDomainService({
   directory:join(root,'cross-domain'),cadWorker:fileURLToPath(new URL('./cad-worker.mjs',import.meta.url)),audit,
   platformioResolver:()=>({available:false,path:'',source:'test'}),
  })
  await service.init()
  const raw=crossDomainFixture()
  const base=await service.createVersion({label:'v01',graph:raw,config:crossDomainConfig()})
  assert.equal(base.report.status,'passed')
  assert.equal(base.report.verified,true)
  assert.equal(base.report.enclosure.result.passed,true)
  assert.equal(base.report.enclosure.result.openings[0].matched,true)
  assert.equal(base.report.enclosure.artifacts.length,5)
  assert.equal(existsSync(base.report.enclosure.result.files.assemblyStep),true)
  assert.match(base.report.firmware.project.manifestSha256,/^[a-f0-9]{64}$/)
  assert.equal(base.report.firmware.onDevice,'not-run')

  const moved=JSON.parse(JSON.stringify(raw))
  const sw=moved.boards[0].pcb.components.find(item=>item.ref==='SW1')
  sw.x=2900;sw.y=330
  const conflict=await service.createVersion({label:'v02-conflict',graph:moved,parentId:base.version.id})
  assert.equal(conflict.report.status,'failed')
  const interference=conflict.report.findings.find(item=>item.code==='CUTOUT_STANDOFF_INTERFERENCE')
  assert.ok(interference)
  assert.match(interference.message,/3\.950mm/)

  const fixed=await service.autoFix(conflict.version.id)
  assert.equal(fixed.applied,true)
  assert.equal(fixed.report.status,'passed')
  assert.equal(fixed.report.findings.length,0)
  assert.equal(fixed.report.enclosure.result.openings[0].matched,true)
  assert.equal(fixed.fixedVersion.parentId,base.version.id)

  const locked=JSON.parse(JSON.stringify(raw))
  const u1=locked.boards[0].pcb.components.find(item=>item.ref==='U1')
  u1.x=1800
  const violation=await service.createVersion({label:'v03-locked',graph:locked,parentId:base.version.id})
  assert.equal(violation.report.status,'failed')
  assert.equal(violation.report.findings.some(item=>item.code==='LOCK_VIOLATION'&&item.evidence.ref==='U1'),true)

  const autoLocked=await service.autoFix(violation.version.id)
  assert.equal(autoLocked.applied,false)
  const rolled=await service.rollback(conflict.version.id,base.version.id)
  assert.equal(rolled.activeVersionId,base.version.id)
  assert.equal(rolled.version.label,'v01')
  assert.equal(rolled.originalProjectChanged,false)

  const bad=JSON.parse(JSON.stringify(crossDomainConfig()))
  bad.firmware.pinMap[0].gpio=99
  const badVersion=await service.createVersion({label:'v04-bad-pin',graph:raw,config:bad})
  assert.equal(badVersion.report.status,'failed')
  assert.equal(badVersion.report.findings.some(item=>item.code==='FIRMWARE_MCU_PIN_MISMATCH'||item.code==='FIRMWARE_PIN_MAP_MISMATCH'),true)

  const compiled=await service.compileFirmware(base.version.id)
  assert.equal(compiled.status,'tool-unavailable')
  const gate=await service.productionEligibility(base.version.id)
  assert.equal(gate.eligible,false)
  assert.equal(gate.productionReady,false)
  assert.equal(gate.reasons.some(item=>item.code==='OFFICIAL_MANUFACTURING_EXPORT_UNVERIFIED'),true)
  const tool=await execute({}, {name:'eda_cross_domain_status',arguments:'{}'},{crossDomain:service})
  assert.equal(tool.activeVersionId,base.version.id)
  assert.equal(tool.report.version.label,'v01')
  await assert.rejects(()=>execute({}, {name:'eda_cross_domain_status',arguments:'{"path":"C:/secret"}'},{crossDomain:service}),/工具参数无效/)
  const names=tools.map(item=>item.function.name)
  assert.equal(names.includes('eda_cross_domain_status'),true)
  assert.equal(names.some(name=>/execute|terminal|script/.test(name)),false)
  assert.equal((await audit.list({limit:50})).some(item=>item.type==='cross_domain.version.created'),true)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('platformio discovery scans explicit env and standard user home without hardcoded drive paths',async()=>{
 const root=join(tmpdir(),'mm-pio-discovery-'+Date.now())
 mkdirSync(root,{recursive:true})
 try{
  const executable=join(root,'platformio.exe')
  writeFileSync(executable,'')
  const found=discoverPlatformio({env:{MAKERMIND_PLATFORMIO:executable},home:root,exists:path=>path===resolve(executable)})
  assert.equal(found.available,true)
  assert.equal(found.path,resolve(executable))
  const home=join(root,'home')
  const standard=join(home,'.platformio','penv','Scripts','platformio.exe')
  mkdirSync(join(home,'.platformio','penv','Scripts'),{recursive:true})
  writeFileSync(standard,'')
  const discovered=discoverPlatformio({env:{},home,exists:p=>p===standard})
  assert.equal(discovered.available,true)
  assert.equal(discovered.path,standard)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('candidate decisions survive restart, isolate accepted files and reject stale copies',async t=>{
 const root=await mkdtemp(join(tmpdir(),'mm-decision-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const source=await mutationFixture(root)
 const open=()=>new MutationService({root:join(root,'workcopies'),adapter:new MockMutationAdapter(source)})
 const service=open()
 const original=await manifestDirectory(source)
 let selected=source
 const activate=async path=>{selected=path;return {path}}
 const current=()=>selected
 const create=async()=>service.apply((await service.propose({sourcePath:source,operation:{kind:'schematic.setComponentName',ref:'R1',value:'20k'}})).id)
 const stale=await create()
 writeFileSync(join(stale.candidatePath,'index.eprj3'),'tampered')
 await assert.rejects(service.decide(stale.id,'accept',current,activate),/候选内容已变化/)
 const discard=await service.decide(stale.id,'discard',current,activate)
 assert.equal(discard.path,source)
 assert.equal((await open().get(stale.id)).decision,'discard')
 await assert.rejects(service.decide(stale.id,'accept',current,activate),/已处理/)
 const v=await create()
 const expected=await manifestDirectory(v.candidatePath)
 await assert.rejects(service.decide(v.id,'accept',()=>join(root,'other'),activate),/切回/)
 const accepted=await service.decide(v.id,'accept',current,activate)
 assert.notEqual(accepted.path,v.candidatePath)
 assert.equal((await open().get(v.id)).acceptedPath,selected)
 await service.restoreCheckpoint(v.checkpoint.id)
 assert.deepEqual(await manifestDirectory(accepted.path),expected)
 assert.deepEqual(await manifestDirectory(source),original)
})

test('requirements locks are reread at execution and roll back unexpected changes with audit',async t=>{
 const root=await mkdtemp(join(tmpdir(),'mm-locks-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const source=await mutationFixture(root)
 const adapter=new MockMutationAdapter(source)
 const service=new MutationService({root:join(root,'workcopies'),adapter})
 service.audit=new AuditLog({directory:join(root,'audit')})
 let locks=[]
 service.requirements=()=>({items:locks})
 const lock=(kind,target)=>({confirmed:true,lock:{kind,target}})
 const move=()=>service.propose({sourcePath:source,operation:{kind:'pcb.moveComponentBy',ref:'R1',dx:10,dy:10}})
 const allowed=await move()
 locks=[lock('position','R1')]
 await assert.rejects(move(),/锁定对象 R1/)
 await assert.rejects(service.apply(allowed.id),/锁定对象 R1/)
 assert.equal(adapter.appliedCount,0)
 locks=[lock('model','R2')]
 const change=await service.propose({sourcePath:source,operation:{kind:'schematic.setComponentName',ref:'R1',value:'20k'}})
 adapter.unexpected=true
 await assert.rejects(service.apply(change.id),/锁定对象 R2/)
 const result=await service.get(change.id)
 assert.equal(result.state,'rolledBack')
 assert.deepEqual(await manifestDirectory(result.candidatePath),await manifestDirectory(source))
 assert.equal((await service.audit.list()).at(-1).state,'rolledBack')
 locks=[lock('interface','USB')]
 await assert.rejects(move(),/无法唯一识别/)
})
test('online creation reuses automatic boards and refuses uncertain writes',async()=>{
 const board={name:'Board1',schematic:{name:'SCH'},pcb:{name:'PCB'}}
 for(const initial of [[board],[],null,[{name:'partial'}],'switched']){
  let writes=0,uuid='new'
  const eda={
   dmt_Project:{createProject:async()=>uuid,waitForReady:async()=>true,openProject:async()=>true,getCurrentProjectInfo:async()=>({uuid})},
   dmt_Board:{
    getAllBoardsInfo:async()=>{
     if(initial==='switched'){uuid='other';return []}
     return writes?[board]:initial
    },
    createBoard:async()=>{writes++;return board}
   }
  }
  const adapter=new EasyEdaCliAdapter('unused',async(_,args)=>{
   if(args[0]==='open')return {sessionId:'isolated'}
   return new (async()=>{}).constructor('eda',args[args.indexOf('--code')+1])(eda)
  })
  const result=adapter.createCloudProject('RC')
  if(initial===null)await assert.rejects(result,/MM_BOARD_LIST_UNAVAILABLE/)
  else if(initial==='switched')await assert.rejects(result,/MM_PROJECT_NOT_READY/)
  else if(initial[0]?.name==='partial')await assert.rejects(result,/缺少原理图或 PCB/)
  else assert.equal((await result).boards.length,1)
  assert.equal(writes,Array.isArray(initial)&&!initial.length?1:0)
 }
})
