import test from 'node:test'
import assert from 'node:assert/strict'
import {execute} from './tools.mjs'
import {libraryRequest} from './device-search.mjs'
test('全库查询隔离来源和工程',async()=>{
 const calls=[]
 const api={
 sys_Environment:{getUserInfo:()=>({uuid:'me'})},
 dmt_Project:{getCurrentProjectInfo:()=>({uuid:'other'})},
 lib_LibrariesList:{getFavoriteLibraryUuid:()=> 'fav',getAllLibrariesList:()=>[{uuid:'team',name:'团队'}]},
 lib_Device:{batchSearchDevices:({uid})=>{calls.push(uid);if(uid==='mine')throw Error();return [{total:1,devices:[{title:'part'}]}]},search:(k,id)=>{calls.push(id);return []}}
 }
 const adapter={selected:'on',current:{uuid:'p'},listSessions:()=>[{mode:'ONLINE',sessionId:'on',headless:true}],readRun:args=>{
 const run=Object.getPrototypeOf(async()=>{}).constructor
 return new run('eda','__CLI__',args.at(-1))(api,{args:JSON.parse(args[args.indexOf('--args')+1])})
 }}
 const r=await execute(adapter,libraryRequest('搜索所有器件库 SHT30'))
 assert.deepEqual(calls,['lcsc','user','mine','fav','team'])
 assert.equal(r.errors.length,2)
 assert.equal(r.results[1].items[0].name,'part')
 api.dmt_Project.getCurrentProjectInfo=()=>({uuid:'p'})
 api.lib_LibrariesList.getProjectLibraryUuid=()=> 'project'
 await execute(adapter,libraryRequest('查库：OLED'))
 assert.ok(calls.includes('project'))
})
test('拒绝非法参数和半离线回退',async()=>{
 assert.equal(libraryRequest('解释器件库'),null)
 for(const args of [{keyword:' '},{keyword:'x',offset:1},{keyword:'x',uid:'other'}])await assert.rejects(execute({},{name:'eda_search_devices',arguments:JSON.stringify(args)}),/参数/)
 await assert.rejects(execute({listSessions:()=>[{mode:'HALF_OFFLINE',sessionId:'x'}],onlineSession:()=> 'x'},libraryRequest('查库 OLED')),/全在线/)
})
test('商城完整编号排除近似命中',async()=>{
 const api={sys_Environment:{},lib_LibrariesList:{getAllLibrariesList:()=>[]},lib_Device:{
 getByLcscIds:()=>[{otherProperty:{'Supplier Part':'C1523'}},{supplierId:'C15234'}],
 batchSearchDevices:()=>[{devices:[{attributes:{'Supplier Part':'C152385'}}]}]}}
 const adapter={listSessions:()=>[{mode:'ONLINE',sessionId:'on',headless:true}],readRun:args=>new (Object.getPrototypeOf(async()=>{}).constructor)('eda','__CLI__',args.at(-1))(api,{args:JSON.parse(args[args.indexOf('--args')+1])})}
 const r=await execute(adapter,libraryRequest('查库 c1523'))
 assert.deepEqual(r.results.flatMap(x=>x.items.map(d=>d.supplierPart)),['C1523'])
})
test('首页商城自然语言识别唯一料号，不猜多个料号或工程位号',()=>{
 assert.equal(JSON.parse(libraryRequest('请帮我查立创商城 C1523 是什么型号？').arguments).keyword,'C1523')
 assert.equal(libraryRequest('请帮我查立创商城 C1523 和 C17168'),null)
 assert.equal(libraryRequest('帮我查 C1523 的网络'),null)
})
