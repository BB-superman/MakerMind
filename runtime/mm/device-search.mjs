export function libraryRequest(message){
 if(typeof message!=='string')return null
 const codes=message.match(/\bC\d{3,12}\b/gi)
 if(codes?.length===1&&/立创商城|器件库|元件库|查库|搜库/.test(message)&&/查询|查|搜|找|型号|封装|什么/.test(message))
  return {name:'eda_search_devices',arguments:JSON.stringify({keyword:codes[0].toUpperCase()})}
 const m=typeof message==='string'&&message.trim().match(/^(?:请)?(?:搜索|查询|查找|搜|查)(?:一下)?(?:所有|全部|在线|全)?(?:器件库|元件库|库)[：:\s]+(.{1,80})$/u)
 return m?{name:'eda_search_devices',arguments:JSON.stringify({keyword:m[1].trim()})}:null
}

async function query(eda,{keyword,offset,project}){
 const list=eda.lib_LibrariesList
 const results=[]
 const errors=[]
 const user=eda.sys_Environment.getUserInfo?.()
 const loggedIn=!!(user?.uuid||user?.username)&&!(user.username==='LCSC'&&!user.customerCode)
 async function run(source,fn){
  try{results.push({source,...await fn()})}
  catch{errors.push(source+' 查询失败')}
 }
 const short=s=>String(s||'').slice(0,100)
 const exact=/^C[0-9]+$/i.test(keyword)?keyword.toUpperCase():''
 function item(d){
  const a=d.otherProperty||{}
  return {id:d.uuid,name:short(d.name),mpn:short(d.manufacturerId||a['Manufacturer Part']),supplierPart:short(d.supplierId||a['Supplier Part']),symbol:short(d.symbolName||a.Symbol),footprint:short(d.footprintName||a.Footprint)}
 }
 if(exact)await run('立创商城料号核对',async()=>{
  const rows=await eda.lib_Device.getByLcscIds([exact])
  return {items:rows.map(item).filter(d=>d.supplierPart===exact)}
 })
 for(const [uid,source] of [['lcsc','系统'],['user','所有非系统库（聚合）'],['mine','个人']]){
  if(exact&&uid==='lcsc')continue
  if(uid==='mine'&&!loggedIn){errors.push('个人库未登录');continue}
  await run(source,async()=>{
   const [g]=await eda.lib_Device.batchSearchDevices({uid,queries:[{wd:keyword,limit:5,offset}]})
   return {fuzzyTotal:g.total,items:g.devices.map(d=>({id:d.uuid,name:short(d.displayTitle||d.title),mpn:short(d.attributes?.['Manufacturer Part']),supplierPart:short(d.attributes?.['Supplier Part']),symbol:short(d.symbol?.displayTitle),footprint:short(d.footprint?.displayTitle)})).filter(d=>!exact||d.supplierPart===exact)}
  })
 }
 const seen=new Set()
 async function search(source,id){
  if(!id){errors.push(source+' 未提供库标识');return}
  if(seen.has(id))return
  seen.add(id)
  await run(source,async()=>{
   const rows=await eda.lib_Device.search(keyword,id,undefined,undefined,5,offset/5+1)
   return {items:rows.map(item).filter(d=>!exact||d.supplierPart===exact)}
  })
 }
 if(loggedIn){
  try{await search('收藏',await list.getFavoriteLibraryUuid())}catch{errors.push('收藏库不可用')}
 }else errors.push('未登录，非系统库结果可能不完整')
 try{
  if(project&&(await eda.dmt_Project.getCurrentProjectInfo())?.uuid===project)await search('当前工程',await list.getProjectLibraryUuid())
  else errors.push('未绑定匹配的在线工程，跳过工程库')
 }catch{errors.push('工程库不可用')}
 try{
  for(const lib of await list.getAllLibrariesList())await search(short(lib.name),lib.uuid)
 }catch{errors.push('无法枚举其他库')}
 return {keyword,offset,loggedIn,results,errors,note:'每个来源最多展示5项，来源可能重叠。模糊命中不证明型号、商城库存、封装或电气兼容性。'}
}

export async function searchDevices(eda,args,includeProject=true){
 const keyword=args?.keyword
 const offset=args?.offset??0
 if(typeof keyword!=='string'||!keyword.trim()||keyword.length>80||/[\x00-\x1f]/.test(keyword)||Object.keys(args).some(k=>!['keyword','offset'].includes(k))||!Number.isInteger(offset)||offset<0||offset>1000||offset%5)throw Error('器件检索参数无效')
 const selected=eda.selected
 const uuid=eda.current?.uuid
 const rows=await eda.listSessions()
 const online=rows.filter(x=>x.mode==='ONLINE')
 const id=online.find(x=>x.sessionId===selected&&x.headless)?.sessionId||online.find(x=>x.headless)?.sessionId||await eda.onlineSession()
 if(!(await eda.listSessions()).some(x=>x.mode==='ONLINE'&&x.sessionId===id))throw Error('全在线会话不可用')
 const project=includeProject&&id===selected?uuid||'':''
 return eda.readRun(['invoke','--session',id,'--timeout','60000','--args',JSON.stringify({keyword:keyword.trim(),offset,project}),'--code','return await ('+query.toString()+')(eda,__CLI__.args)'],70000)
}
