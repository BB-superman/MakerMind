import {readTestPoint} from './online-testpoint.mjs'
function specification(part) {
  const {symbol,footprint,value,pins}=part
  if(symbol==='TEST_POINT'&&footprint==='TP0.5'&&Object.keys(pins||{}).length===1&&pins[1])
    return {testPoint:true}
  const two=Object.keys(pins||{}).length===2 && pins[1] && pins[2]
  if(two && symbol==='RES' && footprint==='R0603' && /^\d+(?:\.\d+)?[kM]?Ω?$/.test(value)){
    const expected=value.replace(/Ω$/,'')+'Ω'
    return {keyword:expected+' 0603',expected,packageName:footprint}
  }
  if(two && symbol==='CAP' && ['C0402','C0603'].includes(footprint) && /^\d+(?:\.\d+)?[pnuμ]F$/.test(value))
    return {keyword:value+' '+footprint.slice(1),expected:value,packageName:footprint}
  if(two && /^HDR_2P_(IN|OUT)$/.test(symbol?.name) && ['HDR_2P','HDR_2P_OUT'].includes(footprint?.name))
    return {keyword:'HDR-M_2.54_1x2P',packageName:'HDR-TH_2P-P2.54-V-M-1'}
  return null
}

// Runs inside the EDA host. Only public library reads, no project or document mutations.
export async function queryCandidates(eda,keywords){
  const groups=await eda.lib_Device.batchSearchDevices({uid:'lcsc',queries:keywords.map(wd=>({wd,limit:5,offset:0}))})
  const rows=groups.map(g=>g.devices.map(d=>({
    code:d.attributes?.['Supplier Part'],title:d.displayTitle,packageName:d.footprint?.displayTitle
  })).filter(d=>/^C\d+$/.test(d.code)))
  const batches=[]
  for(const group of rows){
    const ids=[...new Set(group.map(d=>d.code))]
    batches.push(ids.length?await eda.lib_Device.getByLcscIds(ids):[])
  }
  return rows.map((group,i)=>group.flatMap(row=>{
    const details=batches[i]
    const matches=details.filter(d=>d.otherProperty?.['Supplier Part']===row.code)
    if(matches.length!==1)return []
    const d=matches[0],a=d.otherProperty
    if(!d.uuid||!a.Symbol||!a.Footprint)return []
    return [{...row,uuid:d.uuid,symbol:a.Symbol,footprint:a.Footprint,name:d.name,
      description:a['LCSC Part Name'],supplierPackage:a['Supplier Footprint']}]
  }))
}

export async function previewOnlineParts(parts,invoke,signal){
  signal?.throwIfAborted()
  if(!Array.isArray(parts)||!parts.length)throw Error('缺少配方器件')
  const specs=parts.map(specification)
  const keywords=[...new Set(specs.filter(s=>s?.keyword).map(s=>s.keyword))]
  const groups=keywords.length?await invoke('return await ('+queryCandidates.toString()+')(eda,__CLI__.args.keywords)',{keywords}):[]
  signal?.throwIfAborted()
  if(!Array.isArray(groups)||groups.length!==keywords.length)throw Error('在线库回读不完整')
  let point
  if(specs.some(s=>s?.testPoint)){
    point=await invoke('return (await ('+readTestPoint.toString()+')(eda)).candidate',{})
    signal?.throwIfAborted()
  }
  const items=parts.map((part,i)=>{
    const spec=specs[i]
    if(spec?.testPoint)return {id:part.id,candidates:[point]}
    if(!spec)return {id:part.id,reason:'缺少封装或引脚核对规则 '+(part.footprint?.name||part.footprint)}
    const candidates=groups[keywords.indexOf(spec.keyword)].filter(d=>{
      if(d.packageName!==spec.packageName)return false
      if(!spec.expected)return d.title===spec.keyword && (d.name===spec.keyword || /^1x2P\s+间距:2\.54mm\s/.test(d.description))
      return d.supplierPackage===spec.packageName.slice(1) && String(d.description).split(/\s+/).includes(spec.expected)
    })
    return candidates.length?{id:part.id,candidates}:{id:part.id,reason:'未核实规格 '+spec.keyword}
  })
  return {items,unresolved:items.filter(x=>x.reason).map(x=>x.id)}
}

export async function lookupOnlineParts(eda,code,args) {
  const id = await eda.onlineSession();
  const rows = await eda.listSessions();
  if (!rows.some(row => row.sessionId === id && row.status === "alive" && row.mode === "ONLINE"))
    throw Error("全在线会话不可用，请重新连接嘉立创 EDA");
  if (!(await eda.waitForOnlineAccount(id)).loggedIn) throw Error("请登录嘉立创 EDA 后重新预检");
  return eda.run(eda.exe,["invoke","--session",id,"--timeout","90000","--args",JSON.stringify(args),"--code",code],100000);
}
