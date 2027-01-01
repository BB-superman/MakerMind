import {execFile} from 'node:child_process'
import {connect,createServer} from 'node:net'
import {promisify} from 'node:util'
import {existsSync} from 'node:fs'
import {basename} from 'node:path'
function normalizeSessionPath(value){
 return String(value||'').replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()
}
function sameNormalizedPath(left,right){
 const normalize=(value)=>String(value||'').replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()
 const a=normalize(left)
 return Boolean(a)&&a===normalize(right)
}
const base=`
const doc=await eda.dmt_SelectControl.getCurrentDocumentInfo()
const p=doc?.parentProjectUuid?await eda.dmt_Project.getProjectInfo(doc.parentProjectUuid):await Promise.race([eda.dmt_Project.getCurrentProjectInfo(),new Promise(r=>setTimeout(()=>r(null),2000))])
if(!p?.uuid)throw Error('MM_NO_PROJECT')
if(doc?.parentProjectUuid && doc.parentProjectUuid!==p.uuid)throw Error('MM_CHANGED')
const docs=doc?.documentType===1?await eda.dmt_Schematic.getAllSchematicPagesInfo():doc?.documentType===3?await eda.dmt_Pcb.getAllPcbsInfo():[]
const data={project:p.friendlyName||p.name,uuid:p.uuid,document:doc?.uuid,title:docs.find(d=>d.uuid===doc?.uuid)?.name,type:doc?.documentType}
`
const reads={
project:base+'return data',
components:base+`
if(![1,3].includes(data.type))throw Error('MM_PAGE')
const items=await (data.type===1?eda.sch_PrimitiveComponent:eda.pcb_PrimitiveComponent).getAll()
data.components=items.map(x=>({ref:x.getState_Designator(),name:x.getState_Name?.(),model:x.getState_ManufacturerId?.(),footprint:x.getState_Footprint?.()?.name})).filter(x=>x.ref)
return data`,
nets:base+`
if(data.type!==3)throw Error('MM_PCB')
data.nets=await eda.pcb_Net.getAllNetName()
return data`}
const workspaceProjects=`
const user=eda.sys_Environment.getUserInfo?.()||{}
const realAccount=Boolean(user.uuid||user.username)&&!(user.username==='LCSC'&&!user.customerCode)
const account={loggedIn:realAccount,displayName:realAccount?(user.nickname||user.username||''):'',avatar:realAccount?(user.avatar||''):''}
if(!realAccount&&__CLI__.args?.allowLoggedOut===true)return {account,workspace:null,teams:0,projects:[],loggedIn:false}
const current=await eda.dmt_Workspace.getCurrentWorkspaceInfo()
const tree=await eda.dmt_Workspace.getWorkspaceTree()
if(!tree)throw Error('MM_WORKSPACE_UNAVAILABLE')
const projects=[]
const walk=(node,team,path)=>{
 for(const project of node.projects||[])projects.push({
  uuid:project.uuid,
  name:project.friendlyName||project.name||'',
  teamUuid:team.uuid||'',
  teamName:team.name||'',
  folderPath:path.join(' / '),
  lastModifiedAt:String(project.lastModifiedAt||''),
 })
 for(const folder of node.folders||[])walk(folder,team,[...path,folder.name||''])
}
for(const team of tree.teams||[])walk(team,team,[])
projects.sort((a,b)=>String(b.lastModifiedAt).localeCompare(String(a.lastModifiedAt))||a.name.localeCompare(b.name))
return {
 account,
 workspace:{uuid:current?.uuid||tree.uuid||'',name:current?.name||tree.name||''},
 teams:(tree.teams||[]).length,
 projects,
 loggedIn:true,
}`
const desktopLogin=`
const readUser=()=>eda.sys_Environment.getUserInfo?.()||{}
const isReal=(value)=>Boolean(value.uuid||value.username)&&!(value.username==='LCSC'&&!value.customerCode)
let user=readUser()
if(isReal(user))return {alreadyLoggedIn:true,loggedIn:true,displayName:user.nickname||user.username||'',avatar:user.avatar||''}
const api=globalThis.window?.electronAPI
if(!api?.isElectron||typeof api.openWindowSelf!=='function')throw Error('MM_LOGIN_UNAVAILABLE')
const loginUrl=globalThis.location.origin+'/login?from=editor&agreementSwitch=true'
api.openWindowSelf(loginUrl)
const waitMs=Math.max(0,Math.min(120000,Number(__CLI__.args?.waitMs)||0))
const deadline=Date.now()+waitMs
while(Date.now()<deadline){
 await new Promise(resolve=>setTimeout(resolve,1000))
 user=readUser()
 if(isReal(user))return {opened:true,loggedIn:true,alreadyLoggedIn:false,displayName:user.nickname||user.username||'',avatar:user.avatar||''}
}
return {opened:true,loggedIn:false,loginUrl,desktop:true}
`
const waitForLoginCode=`
const readUser=()=>eda.sys_Environment.getUserInfo?.()||{}
const isReal=(value)=>Boolean(value.uuid||value.username)&&!(value.username==='LCSC'&&!value.customerCode)
const waitMs=Math.max(0,Math.min(120000,Number(__CLI__.args?.waitMs)||0))
const deadline=Date.now()+waitMs
let user=readUser()
while(!isReal(user)&&Date.now()<deadline){
 await new Promise(resolve=>setTimeout(resolve,1000))
 user=readUser()
}
const loggedIn=isReal(user)
return {loggedIn,displayName:loggedIn?(user.nickname||user.username||''):'',avatar:loggedIn?(user.avatar||''):''}
`
const accountInfo=`
const user=eda.sys_Environment.getUserInfo?.()||{}
const realAccount=Boolean(user.uuid||user.username)&&!(user.username==='LCSC'&&!user.customerCode)
return {loggedIn:realAccount,displayName:realAccount?(user.nickname||user.username||''):'',avatar:realAccount?(user.avatar||''):''}
`
const openOnlineProjectCode=`
let user=eda.sys_Environment.getUserInfo?.()||{}
let realAccount=Boolean(user.uuid||user.username)&&!(user.username==='LCSC'&&!user.customerCode)
const accountDeadline=Date.now()+8000
while(!realAccount&&Date.now()<accountDeadline){
 await new Promise(resolve=>setTimeout(resolve,500))
 user=eda.sys_Environment.getUserInfo?.()||{}
 realAccount=Boolean(user.uuid||user.username)&&!(user.username==='LCSC'&&!user.customerCode)
}
if(!realAccount)throw Error('MM_LOGIN_REQUIRED')
const uuid=__CLI__.args.uuid
const before=await eda.dmt_Project.getProjectInfo(uuid)
if(!before)throw Error('MM_PROJECT_NOT_FOUND')
if(!(await eda.dmt_Project.openProject(uuid)))throw Error('MM_OPEN_FAILED')
if(!(await eda.dmt_Project.waitForReady(uuid,60000)))throw Error('MM_PROJECT_NOT_READY')
const project=await eda.dmt_Project.getCurrentProjectInfo()
if(project?.uuid!==uuid)throw Error("MM_PROJECT_NOT_READY")
const boards=await eda.dmt_Board.getAllBoardsInfo()
const target=boards[0]?.schematic?.page?.[0]?.uuid||boards[0]?.pcb?.uuid||''
if(target){const tab=await eda.dmt_EditorControl.openDocument(target);if(!tab)throw Error('MM_OPEN_FAILED');await eda.dmt_EditorControl.activateDocument(tab);if(!(await eda.dmt_EditorControl.waitForDocumentReady(tab,30000)))throw Error('MM_PROJECT_NOT_READY')}
if((await eda.dmt_Project.getCurrentProjectInfo())?.uuid!==uuid)throw Error("MM_PROJECT_NOT_READY")
return {uuid:project.uuid,name:project?.friendlyName||before.friendlyName||project?.name||before.name||'',document:target}
`
const activateDocument=`
const deadline=Date.now()+60000
while(Date.now()<deadline){
 const boards=await eda.dmt_Board.getAllBoardsInfo()
 const target=boards?.[0]?.schematic?.page?.[0]?.uuid||boards?.[0]?.pcb?.uuid||""
 if(target){
 const tab=await eda.dmt_EditorControl.openDocument(target)
 if(tab)await eda.dmt_EditorControl.activateDocument(tab)
 const ok=Boolean(tab)&&await eda.dmt_EditorControl.waitForDocumentReady(tab,30000)
  const doc=await eda.dmt_SelectControl.getCurrentDocumentInfo()
  if(ok&&doc?.uuid)return {opened:true,target:doc.uuid,type:doc.documentType}
 }
 await new Promise(resolve=>setTimeout(resolve,500))
}
return {opened:false}
`
const structureBase=`
const cliArgs=__CLI__.args||{}
const waitProjectMs=Math.max(0,Math.min(90000,Number(cliArgs.waitProjectMs||0)))
const waitDeadline=Date.now()+waitProjectMs
let project=null
while(true){
 project=await eda.dmt_Project.getCurrentProjectInfo().catch(()=>null)
 if(project?.uuid)break
 if(Date.now()>=waitDeadline)return {project:null,boards:[],currentDocument:null}
 await new Promise(resolve=>setTimeout(resolve,350))
}
let items=(await eda.dmt_Board.getAllBoardsInfo().catch(()=>[]))||[]
let current=await eda.dmt_SelectControl.getCurrentDocumentInfo().catch(()=>null)
const forcedDocument=String(cliArgs.openDocumentId||"")
if(forcedDocument){
 const allowed=(items||[]).flatMap((board)=>[board.schematic?.uuid,...(board.schematic?.page||[]).map((page)=>page.uuid),board.pcb?.uuid]).filter(Boolean).map(String)
 if(!allowed.includes(forcedDocument))throw Error('MM_DOCUMENT_NOT_FOUND')
 const tab=await eda.dmt_EditorControl.openDocument(forcedDocument)
 if(!tab)throw Error('MM_DOCUMENT_NOT_READY')
 await eda.dmt_EditorControl.activateDocument(tab)
 if(!(await eda.dmt_EditorControl.waitForDocumentReady(tab,30000)))throw Error('MM_DOCUMENT_NOT_READY')
 current=await eda.dmt_SelectControl.getCurrentDocumentInfo().catch(()=>null)
 if(!current?.uuid)throw Error('MM_DOCUMENT_NOT_READY')
}else if(waitProjectMs>0&&(!current?.uuid||![1,3].includes(Number(current.documentType)))){
 while(Date.now()<waitDeadline){
  try{
   items=(await eda.dmt_Board.getAllBoardsInfo())||[]
   const target=items[0]?.schematic?.page?.[0]?.uuid||items[0]?.pcb?.uuid||""
   if(target){
    const tab=await eda.dmt_EditorControl.openDocument(target)
    if(tab){
     await eda.dmt_EditorControl.activateDocument(tab)
     const remaining=Math.max(1000,Math.min(20000,waitDeadline-Date.now()))
     await eda.dmt_EditorControl.waitForDocumentReady(tab,remaining)
    }
   }
   current=await eda.dmt_SelectControl.getCurrentDocumentInfo()
   if(current?.uuid&&[1,3].includes(Number(current.documentType)))break
  }catch{}
  if(Date.now()>=waitDeadline)break
  await new Promise(resolve=>setTimeout(resolve,500))
 }
}
if(current?.uuid&&![1,3].includes(Number(current.documentType))){
 const target=items[0]?.schematic?.page?.[0]?.uuid||items[0]?.pcb?.uuid||""
 if(target){
  try{
   const tab=await eda.dmt_EditorControl.openDocument(target)
   if(tab){
    await eda.dmt_EditorControl.activateDocument(tab)
    await eda.dmt_EditorControl.waitForDocumentReady(tab,15000)
    current=await eda.dmt_SelectControl.getCurrentDocumentInfo()
   }
  }catch{}
 }
}
const boards=(items||[]).map((board)=>({
 id:String(board.uuid||""),
 name:String(board.name||"Board"),
 schematic:board.schematic?{
  id:String(board.schematic.uuid||""),
  name:String(board.schematic.name||"Schematic"),
  pages:(board.schematic.page||[]).map((page)=>({id:String(page.uuid||""),name:String(page.name||"Page")})),
 }:null,
 pcb:board.pcb?{id:String(board.pcb.uuid||""),name:String(board.pcb.name||"PCB")}:null,
}))
const currentDocument=current?.uuid?{
 id:String(current.uuid),
 tabId:String(current.tabId||current.uuid),
 type:Number(current.documentType||0),
 name:(()=>{
  if(current.documentType===1)return boards.flatMap((board)=>board.schematic?.pages||[]).find((page)=>page.id===current.uuid)?.name||"原理图"
  if(current.documentType===3)return boards.find((board)=>board.pcb?.id===current.uuid)?.pcb?.name||"PCB"
  return "文档"
 })(),
}:null
const projectView={uuid:String(project.uuid),name:String(project.friendlyName||project.name||"")}
`
const projectStructureCode=structureBase+`
return {project:projectView,boards,currentDocument}
`
const liveDesignCode=structureBase+`
let components=[]
let nets=[]
let pcbLayers=[]
let selection={documentId:"",primitiveIds:[],componentRefs:[],updatedAt:Date.now()}
if(currentDocument) {
 if(currentDocument.type===1) {
  const items=await eda.sch_PrimitiveComponent.getAll()
  components=(items||[]).map((item)=>({
   primitiveId:String(item.getState_PrimitiveId?.()||""),
   ref:String(item.getState_Designator?.()||""),
   name:String(item.getState_Name?.()??""),
   manufacturerId:String(item.getState_ManufacturerId?.()??""),
   footprint:String(item.getState_Footprint?.()?.name??""),
  })).filter((item)=>item.ref)
 } else if(currentDocument.type===3) {
  const items=await eda.pcb_PrimitiveComponent.getAll()
  components=(items||[]).map((item)=>({
   primitiveId:String(item.getState_PrimitiveId?.()||""),
   ref:String(item.getState_Designator?.()||""),
   name:String(item.getState_Name?.()??""),
   manufacturerId:String(item.getState_ManufacturerId?.()??""),
   footprint:String(item.getState_Footprint?.()?.name??""),
   x:Number(item.getState_X?.()),
   y:Number(item.getState_Y?.()),
   rotation:Number(item.getState_Rotation?.())||0,
   layer:Number(item.getState_Layer?.())||0,
  })).filter((item)=>item.ref)
  nets=(await eda.pcb_Net.getAllNetName()||[]).map(String)
  try{pcbLayers=(await eda.pcb_Layer.getAllLayers()||[]).filter(layer=>layer.layerStatus!==0).map(layer=>({id:Number(layer.id),name:String(layer.name||""),color:String(layer.color||""),type:String(layer.type||""),layerStatus:Number(layer.layerStatus||0)}))}catch{}
 }
 try{
  const selected=currentDocument.type===1
   ? await eda.sch_SelectControl.getAllSelectedPrimitives_PrimitiveId()
   : currentDocument.type===3
    ? await eda.pcb_SelectControl.getAllSelectedPrimitives_PrimitiveId()
    : []
  const primitiveIds=(selected||[]).map(String)
  const byId=new Map(components.map((component)=>[component.primitiveId,component.ref]))
  selection={
   documentId:currentDocument.id,
   primitiveIds,
   componentRefs:primitiveIds.map((id)=>byId.get(id)).filter(Boolean),
   updatedAt:Date.now(),
  }
 }catch{}
}
let preview=null
if(currentDocument) {
 let bytes=null
 let mime="image/png"
 let blob=null
 const highQuality=cliArgs.previewQuality==="high"
 if(highQuality&&currentDocument.type===1){
  try{
   const file=await eda.sch_ManufactureData.getPngFile("makermind-preview",{width:2400})
   if(file&&typeof file.arrayBuffer==="function"&&file.size<=6000000){
    const candidate=new Uint8Array(await file.arrayBuffer())
    if(candidate.length>24&&candidate[0]===137&&candidate[1]===80&&candidate[2]===78&&candidate[3]===71){
     bytes=candidate
     mime=file.type||"image/png"
    }
   }
  }catch{}
 }
 if(highQuality&&currentDocument.type===3){
  try{await eda.dmt_EditorControl.zoomToAllPrimitives(currentDocument.tabId)}catch{}
 }
 if(!bytes){
  if(!blob)try{blob=await eda.dmt_EditorControl.getCurrentRenderedAreaImage(currentDocument.tabId)}catch{}
  if(blob&&typeof blob.arrayBuffer==="function"&&blob.size<=6000000){
   bytes=new Uint8Array(await blob.arrayBuffer())
   mime=blob.type||"image/png"
  }
 }
 if(bytes&&bytes.length<=6000000){
  let binary=""
  for(let index=0;index<bytes.length;index+=32768){
   binary+=String.fromCharCode(...bytes.subarray(index,index+32768))
  }
  preview={mime,base64:btoa(binary),bytes:bytes.length}
 }
}
return {project:projectView,boards,currentDocument,components,nets,pcbLayers,selection,preview}
`
const previewCode=structureBase+`
const previewMode=__CLI__.args?.mode==="3d"?"3d":"2d"
let preview=null
if(currentDocument) {
 let bytes=null
 let mime="image/png"
 let blob=null
 if(currentDocument.type===3&&previewMode==="3d"){
  let previewTab=""
  try{
   previewTab=await eda.dmt_EditorControl.openPcb3DPreview(currentDocument.tabId)
   if(previewTab)await eda.dmt_EditorControl.activateDocument(previewTab)
   if(previewTab&&await eda.dmt_EditorControl.waitForDocumentReady(previewTab,20000)){
    blob=await eda.dmt_EditorControl.getCurrentRenderedAreaImage(previewTab)
   }
  }catch{}
  try{if(previewTab)await eda.dmt_EditorControl.activateDocument(currentDocument.tabId)}catch{}
 }
 if(!bytes&&!blob&&currentDocument.type===1){
  try{
   const file=await eda.sch_ManufactureData.getPngFile("makermind-preview",{width:2400})
   if(file&&typeof file.arrayBuffer==="function"&&file.size<=6000000){
    const candidate=new Uint8Array(await file.arrayBuffer())
    if(candidate.length>24&&candidate[0]===137&&candidate[1]===80&&candidate[2]===78&&candidate[3]===71){
     bytes=candidate
     mime=file.type||"image/png"
    }
   }
  }catch{}
 }
 if(!bytes&&!blob&&currentDocument.type===3&&previewMode==="2d"){
  try{await eda.dmt_EditorControl.zoomToAllPrimitives(currentDocument.tabId)}catch{}
 }
 if(!bytes){
  if(!blob){
   try{blob=await eda.dmt_EditorControl.getCurrentRenderedAreaImage(currentDocument.tabId)}catch{}
  }
  if(blob&&typeof blob.arrayBuffer==="function"&&blob.size<=6000000){
   bytes=new Uint8Array(await blob.arrayBuffer())
   mime=blob.type||"image/png"
  }
 }
 if(bytes&&bytes.length<=6000000){
  let binary=""
  for(let index=0;index<bytes.length;index+=32768){
   binary+=String.fromCharCode(...bytes.subarray(index,index+32768))
  }
  preview={mime,base64:btoa(binary),bytes:bytes.length}
 }
}
return {projectUuid:projectView.uuid,documentId:currentDocument?.id||"",preview,mode:previewMode}
`
const projectGraphCode=`
const original=await eda.dmt_SelectControl.getCurrentDocumentInfo().catch(()=>null)
const project=await eda.dmt_Project.getCurrentProjectInfo()
if(!project?.uuid)return {error:"MM_NO_PROJECT"}
const safe=(fn,fallback=undefined)=>{try{const value=fn();return value===undefined?fallback:value}catch{return fallback}}
const boardsRaw=await eda.dmt_Board.getAllBoardsInfo()||[]
const boards=[]
let schematicNetlist=null
let schematicNetlistError=""
for(const board of boardsRaw){
 const boardOut={id:String(board.uuid||""),name:String(board.name||"Board"),schematic:{id:String(board.schematic?.uuid||""),name:String(board.schematic?.name||"Schematic"),pages:[],netlist:null,netlistError:""},pcb:null}
 for(const page of board.schematic?.page||[]){
  const pageOut={id:String(page.uuid||""),name:String(page.name||"Page"),components:[],drc:null,drcError:""}
  try{
   const tab=await eda.dmt_EditorControl.openDocument(page.uuid)
   if(!tab)throw Error("MM_DOCUMENT_NOT_READY")
   await eda.dmt_EditorControl.activateDocument(tab)
   if(!(await eda.dmt_EditorControl.waitForDocumentReady(tab,20000)))throw Error("MM_DOCUMENT_NOT_READY")
   const components=await eda.sch_PrimitiveComponent.getAll()||[]
   for(const component of components){
    const ref=String(safe(()=>component.getState_Designator(),"")||"")
    if(!ref)continue
    let rawPins=[]
    try{rawPins=await (component.getAllPins?.()??[])}catch{}
    pageOut.components.push({
     ref,
     primitiveId:String(safe(()=>component.getState_PrimitiveId(),"")||""),
     uniqueId:String(safe(()=>component.getState_UniqueId(),"")||""),
     name:String(safe(()=>component.getState_Name(),"")||""),
     manufacturer:String(safe(()=>component.getState_Manufacturer(),"")||""),
     manufacturerId:String(safe(()=>component.getState_ManufacturerId(),"")||""),
     supplier:String(safe(()=>component.getState_Supplier(),"")||""),
     supplierId:String(safe(()=>component.getState_SupplierId(),"")||""),
     footprint:String(safe(()=>component.getState_Footprint?.()?.name,"")||""),
     footprintTitle:String(safe(()=>component.getState_Footprint?.()?.title,"")||""),
     addIntoBom:safe(()=>component.getState_AddIntoBom(),true)!==false,
     addIntoPcb:safe(()=>component.getState_AddIntoPcb(),true)!==false,
     x:Number(safe(()=>component.getState_X(),0))||0,
     y:Number(safe(()=>component.getState_Y(),0))||0,
     rotation:Number(safe(()=>component.getState_Rotation(),0))||0,
     otherProperty:safe(()=>component.getState_OtherProperty(),{})||{},
     pins:rawPins.map(pin=>({pinId:String(safe(()=>pin.getState_PrimitiveId(),"")||""),number:String(safe(()=>pin.getState_PinNumber(),"")||""),name:String(safe(()=>pin.getState_PinName(),"")||""),type:String(safe(()=>pin.getState_pinType(),"")||""),noConnected:Boolean(safe(()=>pin.getState_NoConnected(),false))}))
    })
   }
   try{
    const drc=await eda.sch_Drc.check(true,false,true)
    pageOut.drc=Array.isArray(drc)?drc:[drc]
   }catch(e){pageOut.drcError=String(e?.message||e)}
   if(!boardOut.schematic.netlist&&!boardOut.schematic.netlistError){
    try{
     const raw=await eda.sch_Netlist.getNetlist()
     const parsed=typeof raw==="string"?JSON.parse(raw):raw
     boardOut.schematic.netlist=parsed
     if(!schematicNetlist)schematicNetlist=parsed
    }catch(e){
     boardOut.schematic.netlistError=String(e?.message||e)
     if(!schematicNetlistError)schematicNetlistError=boardOut.schematic.netlistError
    }
   }
  }catch(e){pageOut.error=String(e?.message||e)}
  boardOut.schematic.pages.push(pageOut)
 }
 if(board.pcb?.uuid){
  const pcbOut={id:String(board.pcb.uuid),name:String(board.pcb.name||"PCB"),components:[],nets:[],outline:[],drc:null,drcError:""}
  try{
   const tab=await eda.dmt_EditorControl.openDocument(board.pcb.uuid)
   if(!tab)throw Error("MM_DOCUMENT_NOT_READY")
   await eda.dmt_EditorControl.activateDocument(tab)
   if(!(await eda.dmt_EditorControl.waitForDocumentReady(tab,20000)))throw Error("MM_DOCUMENT_NOT_READY")
   const components=await eda.pcb_PrimitiveComponent.getAll()||[]
   for(const component of components){
    const ref=String(safe(()=>component.getState_Designator(),"")||"")
    if(!ref)continue
    let pads=[]
    try{pads=await (component.getAllPins?.()??[])}catch{}
    pcbOut.components.push({
     ref,
     primitiveId:String(safe(()=>component.getState_PrimitiveId(),"")||""),
     uniqueId:String(safe(()=>component.getState_UniqueId(),"")||""),
     name:String(safe(()=>component.getState_Name(),"")||""),
     manufacturerId:String(safe(()=>component.getState_ManufacturerId(),"")||""),
     supplierId:String(safe(()=>component.getState_SupplierId(),"")||""),
     footprint:String(safe(()=>component.getState_Footprint?.()?.name,"")||schematicNetlist?.components?.[ref]?.props?.FootprintName||""),
     addIntoBom:safe(()=>component.getState_AddIntoBom(),true)!==false,
     layer:Number(safe(()=>component.getState_Layer(),0))||0,
     x:Number(safe(()=>component.getState_X(),0))||0,
     y:Number(safe(()=>component.getState_Y(),0))||0,
     rotation:Number(safe(()=>component.getState_Rotation(),0))||0,
     pads:pads.map(pad=>({padId:String(safe(()=>pad.getState_PrimitiveId(),"")||""),number:String(safe(()=>pad.getState_PadNumber(),"")||""),net:String(safe(()=>pad.getState_Net(),"")||""),x:Number(safe(()=>pad.getState_X(),0))||0,y:Number(safe(()=>pad.getState_Y(),0))||0,layer:Number(safe(()=>pad.getState_Layer(),0))||0}))
    })
   }
   pcbOut.nets=(await eda.pcb_Net.getAllNets()||[]).map(net=>({name:String(net?.net||""),length:Number(net?.length||0),color:net?.color||null}))
   try{
    const lines=(await eda.pcb_PrimitivePolyline.getAll()||[]).filter(line=>Number(safe(()=>line.getState_Layer?.(),0))===11)
    pcbOut.outline=lines.map(line=>{
     const raw=safe(()=>line.getState_Polygon?.()?.getSource?.(),[])||[]
     if(Array.isArray(raw)&&raw[0]==="R"&&raw.length>=5&&raw.slice(1,5).every(value=>Number.isFinite(Number(value)))){
      const [x,y,width,height]=raw.slice(1,5).map(Number)
      return [[x,y],[x+width,y],[x+width,y-height],[x,y-height]]
     }
     const numbers=[]
     for(const value of Array.isArray(raw)?raw:[]){
      if(typeof value==="number"&&Number.isFinite(value))numbers.push(value)
      else if(value&&typeof value==="object"){
       if(Number.isFinite(Number(value.x)))numbers.push(Number(value.x))
       if(Number.isFinite(Number(value.y)))numbers.push(Number(value.y))
      }
     }
     const points=[]
     for(let index=0;index+1<numbers.length;index+=2)points.push([numbers[index],numbers[index+1]])
     return points
    }).filter(points=>points.length>=2)
   }catch{}
   try{
    if(typeof eda.pcb_Drc.checkDetailed==="function")pcbOut.drc=await eda.pcb_Drc.checkDetailed()
    else pcbOut.drc={state:"unknown",violations:await eda.pcb_Drc.check(true,false,true)}
   }catch(e){
    try{pcbOut.drc={state:"failed",violations:await eda.pcb_Drc.check(true,false,true),error:null}}catch(error){pcbOut.drcError=String(error?.message||error)}
   }
  }catch(e){pcbOut.error=String(e?.message||e)}
  boardOut.pcb=pcbOut
 }
 boards.push(boardOut)
}
try{
 if(original?.uuid){
  const tab=await eda.dmt_EditorControl.openDocument(original.uuid)
  if(tab)await eda.dmt_EditorControl.activateDocument(tab)
 }
}catch{}
return {project:{uuid:String(project.uuid),name:String(project.friendlyName||project.name||"")},boards,schematicNetlist,schematicNetlistError,capturedAt:Date.now()}
`
const layerViewCode=`
const ids=Array.isArray(__CLI__.args?.layers)?__CLI__.args.layers:[]
const ok=await eda.pcb_Layer.setLayerVisible(ids,true)
return {ok:Boolean(ok),layers:ids.map(Number)}
`
const netHighlightCode=`
const name=String(__CLI__.args?.name||"")
await eda.pcb_Net.unhighlightAllNets?.()
const ok=await eda.pcb_Net.highlightNet(name)
return {ok:Boolean(ok),name}
`
const focusObjectCode=`
const cliArgs=__CLI__.args||{}
const target=cliArgs.target||{}
const online=cliArgs.online===true
const openWindow=cliArgs.openWindow===true
if(online){
 const user=eda.sys_Environment.getUserInfo?.()||{}
 const realAccount=Boolean(user.uuid||user.username)&&!(user.username==='LCSC'&&!user.customerCode)
 if(!realAccount)throw Error('MM_LOGIN_REQUIRED')
}
const project=await eda.dmt_Project.getCurrentProjectInfo()
if(!project?.uuid||String(project.uuid)!==String(target.projectUuid))throw Error('MM_TARGET_PROJECT')
const boards=await eda.dmt_Board.getAllBoardsInfo()
const board=(boards||[]).find((item)=>String(item.uuid)===String(target.boardId))
if(!board)throw Error('MM_TARGET_BOARD')
const allowed=(board.schematic?.page||[]).map((page)=>String(page.uuid)).concat(board.pcb?.uuid?[String(board.pcb.uuid)]:[])
if(!allowed.includes(String(target.documentId)))throw Error('MM_TARGET_DOCUMENT')
const tab=await eda.dmt_EditorControl.openDocument(target.documentId)
if(!tab)throw Error('MM_TARGET_DOCUMENT')
await eda.dmt_EditorControl.activateDocument(tab)
if(!(await eda.dmt_EditorControl.waitForDocumentReady(tab,30000)))throw Error('MM_TARGET_DOCUMENT')
const current=await eda.dmt_SelectControl.getCurrentDocumentInfo()
const result={selected:false,zoomed:false,crossProbed:false,warning:""}
if(target.kind==="component"){
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(String(target.primitiveId||"")))throw Error('MM_TARGET_PRIMITIVE')
 const items=current.documentType===1?await eda.sch_PrimitiveComponent.getAll():await eda.pcb_PrimitiveComponent.getAll()
 const item=(items||[]).find((candidate)=>String(candidate.getState_PrimitiveId?.()||"")===String(target.primitiveId))
 if(!item)throw Error('MM_TARGET_PRIMITIVE')
 if(target.ref&&String(item.getState_Designator?.()||"").toUpperCase()!==String(target.ref).toUpperCase())throw Error('MM_TARGET_PRIMITIVE')
 const selected=current.documentType===1
  ? await eda.sch_SelectControl.doSelectPrimitives([target.primitiveId])
  : await eda.pcb_SelectControl.doSelectPrimitives([target.primitiveId])
 result.selected=Boolean(selected)
 const bounds=await eda.dmt_EditorControl.zoomToSelectedPrimitives(tab)
 result.zoomed=Boolean(bounds)
} else if(target.kind==="net"){
 if(typeof target.name!=="string"||!target.name.trim()||target.name.length>200)throw Error('MM_TARGET_NET')
 const control=current.documentType===1?eda.sch_SelectControl:eda.pcb_SelectControl
 if(typeof control?.doCrossProbeSelect!=="function")throw Error('MM_CROSS_PROBE_UNSUPPORTED')
 result.crossProbed=Boolean(await control.doCrossProbeSelect(undefined,undefined,[target.name],true,true))
 if(!result.crossProbed)result.warning="当前嘉立创客户端未确认网络交叉探测结果"
} else if(target.kind!=="document"&&target.kind!=="board")throw Error('MM_TARGET_KIND')
let windowOpened=false
if(openWindow){
 const api=globalThis.window?.electronAPI
 if(!api?.isElectron||typeof api.openWindowSelf!=='function')throw Error('MM_VISIBLE_WINDOW_UNAVAILABLE')
 const href=globalThis.location?.href||''
 if(!href.includes('/editor'))throw Error('MM_VISIBLE_WINDOW_UNAVAILABLE')
 api.openWindowSelf(href)
 windowOpened=true
}
return {...result,documentId:String(current.uuid||target.documentId),tabId:String(tab),type:Number(current.documentType||0),windowOpened}
`
const highlightComponentsCode=`
const targets=Array.isArray(__CLI__.args?.targets)?__CLI__.args.targets:[]
if(!targets.length||targets.length>64)throw Error('MM_TARGET_LIST')
const first=targets[0]
const project=await eda.dmt_Project.getCurrentProjectInfo()
if(!project?.uuid||String(project.uuid)!==String(first.projectUuid))throw Error('MM_TARGET_PROJECT')
const boards=await eda.dmt_Board.getAllBoardsInfo()
const board=(boards||[]).find((item)=>String(item.uuid)===String(first.boardId))
if(!board)throw Error('MM_TARGET_BOARD')
const allowed=(board.schematic?.page||[]).map((page)=>String(page.uuid)).concat(board.pcb?.uuid?[String(board.pcb.uuid)]:[])
if(!allowed.includes(String(first.documentId)))throw Error('MM_TARGET_DOCUMENT')
const tab=await eda.dmt_EditorControl.openDocument(first.documentId)
if(!tab)throw Error('MM_TARGET_DOCUMENT')
await eda.dmt_EditorControl.activateDocument(tab)
if(!(await eda.dmt_EditorControl.waitForDocumentReady(tab,30000)))throw Error('MM_TARGET_DOCUMENT')
const current=await eda.dmt_SelectControl.getCurrentDocumentInfo()
const items=Number(current.documentType)===1?await eda.sch_PrimitiveComponent.getAll():await eda.pcb_PrimitiveComponent.getAll()
const byRef=new Map()
for(const item of items||[]){
 const ref=String(item.getState_Designator?.()||'').toUpperCase()
 const id=String(item.getState_PrimitiveId?.()||'')
 if(!ref||!id)continue
 const list=byRef.get(ref)||[];list.push(id);byRef.set(ref,list)
}
const selectedRefs=[];const selectedIds=[];const skippedRefs=[]
for(const target of targets){
 const ref=String(target.ref||'').toUpperCase()
 if(String(target.documentId)!==String(first.documentId)){skippedRefs.push(ref);continue}
 const ids=byRef.get(ref)||[]
 if(ids.length!==1){skippedRefs.push(ref);continue}
 selectedRefs.push(ref);selectedIds.push(ids[0])
}
if(!selectedIds.length)throw Error('MM_TARGET_NOT_FOUND')
const selected=Number(current.documentType)===1
 ? await eda.sch_SelectControl.doSelectPrimitives(selectedIds)
 : await eda.pcb_SelectControl.doSelectPrimitives(selectedIds)
const zoomed=Boolean(await eda.dmt_EditorControl.zoomToSelectedPrimitives(tab))
return {selected:Boolean(selected),selectedRefs,selectedPrimitiveIds:selectedIds,skippedRefs,documentId:String(current.uuid||first.documentId),type:Number(current.documentType||0),tabId:String(tab),zoomed}
`
const simulationNetlistCode=`
try{
 if(typeof eda.sch_ManufactureData?.getSimulationNetlistFile!=='function')return {supported:false,available:false,error:'当前客户端没有官方仿真网表接口'}
 const file=await eda.sch_ManufactureData.getSimulationNetlistFile('MakerMind_simulation','Ngspice')
 if(!file)return {supported:true,available:false,error:'官方接口未返回可运行的 Ngspice 网表文件'}
 let text=''
 try{text=await file.text()}catch(e){return {supported:true,available:false,error:'官方网表文件无法读取：'+String(e?.message||e)}}
 if(!text.trim())return {supported:true,available:false,error:'官方仿真网表为空'}
 return {supported:true,available:true,name:String(file.name||''),size:Number(file.size)||text.length,text:String(text).slice(0,500000),truncated:String(text).length>500000}
}catch(e){return {supported:true,available:false,error:String(e?.message||e)}}
`
export function cliErrorFromEnvelope(r){
 if(!r||r.ok!==false)return null
 for(const [k,v] of Object.entries({MM_NO_PROJECT:'请打开工程并激活原理图或 PCB',MM_PAGE:'请打开原理图页或 PCB',MM_PCB:'请打开 PCB',MM_CHANGED:'工程已切换',MM_CREATE_FAILED:'嘉立创未能创建工程，请确认客户端账号已登录且有创建权限',MM_PROJECT_NOT_READY:'工程已创建，但客户端工程树未能就绪，请在嘉立创 EDA 中检查',MM_OPEN_FAILED:'工程已创建，但未能在嘉立创 EDA 中打开',MM_BOARD_FAILED:'工程已创建，但板、原理图或 PCB 未能初始化，请在嘉立创 EDA 中检查',MM_PROJECT_NOT_FOUND:'嘉立创 EDA 中找不到该工程，请刷新工程列表后重试',MM_WORKSPACE_UNAVAILABLE:'当前嘉立创 EDA 工作区不可用，请确认客户端已就绪并登录',MM_LOGIN_UNAVAILABLE:'当前嘉立创 EDA 客户端不支持官方桌面登录窗口',MM_LOGIN_REQUIRED:'嘉立创 EDA 账号尚未登录，请在 MakerMind 左下角账号菜单登录后再定位在线工程',MM_VISIBLE_WINDOW_UNAVAILABLE:'当前嘉立创 EDA 客户端不支持打开可见编辑器窗口'}))if(JSON.stringify(r.error).includes(k))return Error(v)
 const code=String(r.error?.code||'调用失败').slice(0,60)
 const message=String(r.error?.message||'').replace(/\s+/g,' ').trim().slice(0,300)
 return Error('CLI '+code+(message?'：'+message:''))
}
export async function invoke(exe,args,timeout=45000){
 let stdout
 try{({stdout}=await promisify(execFile)(exe,args,{windowsHide:true,timeout,maxBuffer:8*1024*1024}))}
 catch(e){
  if(e.killed||e.code==='ETIMEDOUT')throw Error('CLI 超时')
  stdout=e.stdout;if(!stdout)throw Error('无法执行 CLI')
 }
 if(args[0]==='--help')return stdout.match(/JLCEDA Pro (\d+\.\d+\.\d+)/)?.[1]
 const text=String(stdout||'').trim()
 let r
 try{r=JSON.parse(text)}
 catch{
  const start=text.indexOf('{'),end=text.lastIndexOf('}')
  if(start>=0&&end>start){try{r=JSON.parse(text.slice(start,end+1))}catch{}}
  if(!r)throw Error('CLI 返回格式异常')
 }
 if(!r.ok)throw cliErrorFromEnvelope(r)
 return r.value
}
function emptyLiveDesign(){return {project:null,boards:[],currentDocument:null,components:[],nets:[],pcbLayers:[],selection:{documentId:'',primitiveIds:[],componentRefs:[],updatedAt:Date.now()},preview:null,updatedAt:Date.now()}}
export function backgroundSheet(host,code,page=''){
 return backgroundDocument(host,code,{page})
}
// Agent scripts run in a separate Node process. Hold the editor queue until
// their SDK call returns, including any page activation and final guard.
export function serveDrawingQueue(pipe,adapter){
 const server=createServer(socket=>{
  socket.on('error',()=>socket.destroy())
  const closed=new Promise(resolve=>socket.once('close',resolve))
  adapter.exclusive(async()=>{
   if(socket.destroyed)return
   socket.setTimeout(135000,()=>socket.destroy())
   socket.write('1')
   const request=await Promise.race([closed,new Promise(resolve=>socket.once('data',resolve))])
   if(!request)return
   const {uuid,session}=JSON.parse(request.toString())
   const path=adapter.currentPath
   if(!path || !uuid || adapter.current?.uuid!==uuid || adapter.selected!==session)
     throw Error('工程已切换')
   const rows=await adapter.run(adapter.exe,['session','list'])
   if(rows.some(row=>row.sessionId===session || sameNormalizedPath(row.path,path)))
     throw Error('工程会话状态待核对')
   if(adapter.current?.uuid!==uuid || adapter.selected!==session || adapter.currentPath!==path)
     throw Error('工程已切换')
   socket.setTimeout(270000)
   adapter.pathSessions.delete(normalizeSessionPath(path))
   await adapter._openProjectPath(path)
   if(adapter.current?.uuid!==uuid)throw Error('恢复工程身份异常')
   socket.write('1')
   await closed
  }).catch(()=>socket.destroy())
 })
 server.on('error',error=>console.warn('绘图队列启动失败',error.message))
 return server.listen(pipe)
}

export async function backgroundDocument(host,code,options={}){
 if(!host.queuePipe)return invokeDocument(host,code,options)
 const socket=connect(host.queuePipe)
 try{
  await new Promise((resolve,reject)=>{
   socket.once('data',resolve)
   socket.once('error',reject)
   socket.once('close',()=>reject(Error('绘图队列已关闭，请刷新工程绑定')))
   socket.setTimeout(150000,()=>socket.destroy(Error('等待绘图队列超时')))
  })
  socket.setTimeout(0)
  const reopen=()=>new Promise((resolve,reject)=>{
   socket.once('data',resolve)
   socket.once('close',()=>reject(Error('原工程会话无法恢复，请重新打开工程')))
   socket.setTimeout(240000,()=>socket.destroy())
   socket.write(JSON.stringify({uuid:host.uuid,session:host.session}))
  })
  return await invokeDocument(host,code,options,reopen)
 } finally {
  socket.destroy()
 }
}

async function invokeDocument(host,code,{page='',kind='schematic',write=false,recoverSnapshot=false}={},reopen){
 const {exe,uuid,path,changePipe}=host
 let session=host.session
 if(!['schematic','pcb'].includes(kind))throw Error('未知图纸类型')
 let rows=await invoke(exe,['session','list'])
 if(recoverSnapshot){
  if(host.queueRecovery && reopen && path && uuid && !write && kind==='schematic' && page &&
     !rows.some(row=>row.sessionId===session || sameNormalizedPath(row.path,path))){
   await reopen()
   rows=await invoke(exe,['session','list'])
  }
  const matches=rows.filter(row=>row.status==='alive' && row.headless===true &&
    row.mode==='HALF_OFFLINE' && sameNormalizedPath(row.path,path))
  if(write || kind!=='schematic' || !page || matches.length!==1)throw Error('无法唯一定位原图页，请重新选择工程')
  session=matches[0].sessionId
 }
 const active=rows.find(row=>row.sessionId===session&&row.status==='alive'&&row.headless===true)
 if(!active||!uuid||(path?!sameNormalizedPath(active.path,path):active.mode!=='ONLINE'))throw Error('后台工程已变化，请重新选择工程')
 const guarded=`
 const target=__CLI__.args
 const projectInfo=await eda.dmt_Project.getCurrentProjectInfo()
 if(projectInfo?.uuid!==target.uuid)throw Error('工程已切换')
 const boards=await eda.dmt_Board.getAllBoardsInfo()
 const pages=boards.flatMap(b=>target.kind==='pcb'?(b.pcb?[b.pcb]:[]):b.schematic?.page||[])
 const currentPage=await eda.dmt_SelectControl.getCurrentDocumentInfo()
 const pageId=target.page||(pages.length===1?pages[0].uuid:currentPage?.uuid)
 if(!pageId||pages.filter(p=>p.uuid===pageId).length!==1)throw Error('请指定唯一的目标图页')
 if(currentPage?.uuid!==pageId){
   const tab=await eda.dmt_EditorControl.openDocument(pageId)
   await eda.dmt_EditorControl.activateDocument(tab)
   if(!await eda.dmt_EditorControl.waitForDocumentReady(tab,20000))throw Error('图页尚未就绪')
 }
 async function guard(){
   const doc=await eda.dmt_SelectControl.getCurrentDocumentInfo()
   if(doc?.parentProjectUuid!==target.uuid||doc.uuid!==pageId||doc.documentType!==(target.kind==='pcb'?3:1))throw Error('目标图纸已切换')
 }
 await guard()
 const result=await (async()=>{${code}
 })()
 await guard()
 return {project:target.uuid,page:pageId,result}
 `
 try {
  const response=await invoke(exe,['invoke','--session',session,'--timeout','60000','--args',JSON.stringify({uuid,page,kind}),'--code',guarded],75000)
  if(recoverSnapshot){
   const data=JSON.parse(Buffer.from(response.result,'base64').toString('utf8'))
   if(data.draft || data.doc?.uuid!==page || data.doc.parentProjectUuid!==uuid || data.errors?.length)
    throw Error('恢复图页快照不完整')
   host.session=session
  }
  return response
 } finally {
  // A failed batch may already have changed the sheet.
  if(changePipe && (write || /\.\s*(?:create\w*|modify\w*|delete\w*|save|setState_\w+|done|undo|redo)\s*\(/.test(code))){
   const socket=connect(changePipe)
   socket.on('error',()=>socket.destroy())
   socket.setTimeout(1500,()=>socket.destroy())
   socket.once('connect',()=>socket.end(JSON.stringify({uuid,session,kind,page})))
  }
 }
}

export class EasyEdaCliAdapter{
 schematicHost(){
  return {exe:this.exe,session:this.selected,uuid:this.current?.uuid,path:this.currentPath}
 }
 verifySchematic(uuid){
  return this.exclusive(async()=>{
   const host=this.schematicHost()
   if(host.uuid!==uuid)throw Error('当前工程已切换')
   const epoch=this.epoch
   const {project,page,result}=await backgroundSheet(host,`
    const errors=await eda.sch_Drc.check(true,false,true)
    if(!Array.isArray(errors)||errors.length)throw Error('原理图 DRC 未通过')
    const raw=await eda.sch_Netlist.getNetlist()
    const rows=Object.values((typeof raw==='string'?JSON.parse(raw):raw).components)
    const pins=rows.flatMap(r=>Object.values(r.pinInfoMap)).filter(p=>p.net)
    const nets=new Set(pins.map(p=>p.net))
    if(rows.length<2||!nets.size||!(await eda.sch_PrimitiveWire.getAll()).length)throw Error('原理图连接尚未完成')
    return {components:rows.length,nets:nets.size,connections:pins.length}
   `)
   if(epoch!==this.epoch||host.session!==this.selected)throw Error('后台会话已变化')
   this.resetReadCache()
   return {project,page,...result,checkedAt:Date.now()}
  })
 }
 constructor(exe,run=invoke,options={}){this.exe=exe;this.run=run;this.windows=[];this.selected='';this.labels={};this.currentPath='';this.fault='';this.epoch=0;this.editorMirrors=new Set();this.accountReadyTimeout=options.accountReadyTimeout??8000;this.lastStructure=null;this.lastLive=null;this.lastSnapshotAt=0;this.lastSnapshotEpoch=-1;this.previewCache=new Map();this.warmSnapshots=new Map();this.pathSessions=new Map();this.onlineSessionId='';this.accountInfo=null;this.sessionRecords=new Map();this.knownProjectPaths=new Set((options.knownProjectPaths||[]).map(normalizeSessionPath).filter(Boolean));this.maxLocalSessions=options.maxLocalSessions??2;this.onSessionStateChange=options.onSessionStateChange||(()=>{});this.lastSessionRows=[];this._sessionStateRestored=false;for(const record of options.sessionState?.ownedSessions||[]){if(record?.sessionId){this.sessionRecords.set(record.sessionId,{sessionId:String(record.sessionId),path:String(record.path||''),mode:String(record.mode||''),kind:record.kind==='online'?'online':'local',lastUsedAt:Number(record.lastUsedAt)||0})}}if(options.sessionState?.onlineSessionId)this.onlineSessionId=String(options.sessionState.onlineSessionId)}
 async launch(open){await this.detect();const msg=await open(this.exe);if(msg)throw Error(msg)}
 readRun(args,timeout){return this.run(this.exe,args,timeout,{retry:'safe-read'})}
 setKnownProjectPaths(paths){this.knownProjectPaths=new Set((Array.isArray(paths)?paths:[]).map(normalizeSessionPath).filter(Boolean))}
 exportSessionState(){
  return {version:1,onlineSessionId:this.onlineSessionId||'',ownedSessions:[...this.sessionRecords.values()].filter(record=>record.kind==='local').map(record=>({sessionId:record.sessionId,path:record.path,mode:record.mode,kind:'local',lastUsedAt:record.lastUsedAt}))}
 }
 emitSessionState(){try{this.onSessionStateChange(this.exportSessionState())}catch{}}
 async recordOwnedSession(sessionId,path,mode,kind='local'){
  const id=String(sessionId||'');if(!id)return
  if(kind==='online'){
   for(const [otherId,record] of [...this.sessionRecords])if(record.kind==='online'&&otherId!==id)this.sessionRecords.delete(otherId)
   this.onlineSessionId=id
  }
  const previous=this.sessionRecords.get(id)||{}
  this.sessionRecords.set(id,{sessionId:id,path:String(path||previous.path||''),mode:String(mode||previous.mode||''),kind,lastUsedAt:Date.now()})
  this.emitSessionState()
 }
 touchSession(sessionId){
  const record=this.sessionRecords.get(sessionId)
  if(!record)return
  record.lastUsedAt=Date.now();this.emitSessionState()
 }
 async closeOwnedSession(sessionId){
  if(!sessionId)return
  try{await this.run(this.exe,['session','close','--session',String(sessionId),'--destroy'],30000)}catch{}
  this.sessionRecords.delete(sessionId)
  if(this.onlineSessionId===sessionId)this.onlineSessionId=''
  this.windows=this.windows.filter(id=>id!==sessionId)
  if(this.selected===sessionId){this.selected='';this.current=null;this.epoch++;this.resetReadCache()}
  this.emitSessionState()
 }
 async trimLocalSessions(keepSessionId=''){
  const locals=[...this.sessionRecords.values()].filter(record=>record.kind==='local').sort((a,b)=>b.lastUsedAt-a.lastUsedAt)
  const keep=new Set(locals.slice(0,Math.max(1,this.maxLocalSessions)).map(record=>record.sessionId))
  if(keepSessionId&&this.sessionRecords.has(keepSessionId))keep.add(keepSessionId)
  for(const record of locals)if(!keep.has(record.sessionId))await this.closeOwnedSession(record.sessionId)
 }
 async prewarmRecentSession(){
  const recent=[...this.sessionRecords.values()].filter(record=>record.kind==='local'&&record.path).sort((a,b)=>b.lastUsedAt-a.lastUsedAt)[0]
  if(!recent)return null
  const data=await this.run(this.exe,['invoke','--session',recent.sessionId,'--timeout','12000','--args',JSON.stringify({waitProjectMs:0,previewQuality:'fast'}),'--code',liveDesignCode],15000)
  if(data?.project?.uuid){
   this.warmSnapshots.set(normalizeSessionPath(recent.path),{data,path:recent.path,at:Date.now()})
   return data.project.uuid
  }
  return null
 }
 async initializeSessionState(){
  if(this._sessionStateRestored)return {adopted:[...this.pathSessions.values()]}
  const rows=await this.listSessions().catch(()=>[])
  this.lastSessionRows=rows
  const alive=new Map(rows.map(row=>[row.sessionId,row]))
  for(const [id,record] of [...this.sessionRecords]){
   const row=alive.get(id)
   if(!row||row.headless!==true){this.sessionRecords.delete(id);continue}
   if(record.kind==='online'){
    if(row.mode&&row.mode!=='ONLINE'){this.sessionRecords.delete(id);if(this.onlineSessionId===id)this.onlineSessionId=''}
   }else{
    if(!record.path||normalizeSessionPath(row.path)!==normalizeSessionPath(record.path)){this.sessionRecords.delete(id);continue}
    this.pathSessions.set(normalizeSessionPath(record.path),id)
   }
  }
  if(this.onlineSessionId){
   const row=alive.get(this.onlineSessionId)
   if(!row||row.headless!==true||(row.mode&&row.mode!=='ONLINE'))this.onlineSessionId=''
  }
  const knownGroups=new Map()
  for(const row of rows){
   const key=normalizeSessionPath(row.path)
   if(!key||!this.knownProjectPaths.has(key)||row.headless!==true)continue
   if(row.mode&&row.mode!=='HALF_OFFLINE')continue
   if(row.origin&&row.origin!=='cli')continue
   const list=knownGroups.get(key)||[];list.push(row);knownGroups.set(key,list)
  }
  for(const [key,list] of knownGroups){
   list.sort((a,b)=>(Number(b.renderId)||0)-(Number(a.renderId)||0))
   let chosenId=this.pathSessions.get(key)
   let chosen=list.find(row=>row.sessionId===chosenId)
   if(!chosen){
    chosen=list[0];chosenId=chosen.sessionId
    this.pathSessions.set(key,chosenId)
    await this.recordOwnedSession(chosenId,chosen.path||key,'HALF_OFFLINE','local')
   }
   for(const row of list){
    if(row.sessionId===chosenId)continue
    if(row.origin==='cli'||this.sessionRecords.has(row.sessionId))await this.closeOwnedSession(row.sessionId)
   }
  }
  await this.trimLocalSessions()
  this._sessionStateRestored=true
  this.emitSessionState()
  return {rows,adopted:[...this.pathSessions.values()]}
 }
 async detect(){
 if(!this.exe||!existsSync(this.exe))throw Error('未检测到嘉立创 EDA')
 const version=this.version ||= await this.run(this.exe,['--help'])
 const [a,b,c]=(version||'').split('.').map(Number)
 if(!(a>4||a===4&&(b>1||b===1&&c>=70)))throw Error('需要专业版 4.1.70 或以上的 CLI')
 return version}
 async listSessions(){return (await this.run(this.exe,['session','list'])).filter(x=>x.status==='alive')}
 async openProjectPath(path,options={}){
 if(options?.__insideExclusive===true)return this._openProjectPath(path,options)
 return this.exclusive(()=>this._openProjectPath(path,options))
 }
 normalizeBootstrapLive(data,path){
 if(data?.project?.uuid)return this.cacheLive({...data,project:{...data.project,...(path?{path}:{})}})
 const uuid=String(data?.uuid||'')
 const name=String(data?.project||data?.name||'')
 const document=String(data?.document||data?.currentDocument?.id||'')
 if(!uuid&&!name)return null
 return this.cacheLive({...emptyLiveDesign(),project:{uuid,name,...(path?{path}:{})},boards:Array.isArray(data?.boards)?data.boards:[],currentDocument:data?.currentDocument||(document?{id:document,tabId:String(data?.tabId||document),type:Number(data?.type||0),name:String(data?.title||'')}:null),components:Array.isArray(data?.components)?data.components:[],nets:Array.isArray(data?.nets)?data.nets:[],preview:data?.preview||null,previewQuality:data?.previewQuality||'fast'})
 }
 cachePreview(key,value){
  this.previewCache.delete(key)
  this.previewCache.set(key,value)
  let totalBytes=0
  for(const item of this.previewCache.values())totalBytes+=Number(item?.preview?.bytes||0)
  while(this.previewCache.size>80||totalBytes>128*1024*1024){
   const oldest=this.previewCache.keys().next().value
   if(oldest===undefined||oldest===key)break
   const removed=this.previewCache.get(oldest)
   this.previewCache.delete(oldest)
   totalBytes-=Number(removed?.preview?.bytes||0)
  }
 }
 getPreview(projectUuid,documentId,mode='2d',quality='high'){
  const key=projectUuid+'|'+documentId+'|'+mode+'|'+quality
  const hit=this.previewCache.get(key)
  if(!hit)return null
  this.previewCache.delete(key)
  this.previewCache.set(key,hit)
  return hit
 }
 cacheLive(data){
 const updatedAt=Date.now()
 const result={...data,updatedAt}
 if(!result.project?.uuid)return result
 this.lastLive=result
 this.lastStructure={project:result.project,boards:Array.isArray(result.boards)?result.boards:[],currentDocument:result.currentDocument||null}
 this.lastSnapshotAt=updatedAt
 this.lastSnapshotEpoch=this.epoch
 if(result.preview){
  const documentId=result.currentDocument?.id||''
  const quality=result.previewQuality||'fast'
  this.cachePreview(result.project.uuid+'|'+documentId+'|2d|'+quality,{projectUuid:result.project.uuid,documentId,preview:result.preview,mode:'2d',previewQuality:quality,updatedAt})
 }
 return result
 }
 async _readLiveInExclusive({waitProjectMs=0,previewQuality='fast',openDocumentId=''}={}){
 await this.detect()
 const id=this.selected,epoch=this.epoch
 if(!id||!this.current)return {...emptyLiveDesign(),updatedAt:Date.now()}
 const args={previewQuality,waitProjectMs,...(openDocumentId?{openDocumentId}:{})}
 const cliTimeout=waitProjectMs>0?'75000':'45000'
 const outerTimeout=waitProjectMs>0?100000:65000
 const data=await this.readRun(['invoke','--session',id,'--timeout',cliTimeout,'--args',JSON.stringify(args),'--code',liveDesignCode],outerTimeout)
 if(id!==this.selected||epoch!==this.epoch)throw Error('窗口或工程已变化')
 if(!data?.project)return {...emptyLiveDesign(),updatedAt:Date.now()}
 this.current={...this.current,project:data.project.name||this.current?.project||'',uuid:data.project.uuid||this.current?.uuid||'',...(data.currentDocument?.id?{document:data.currentDocument.id}:{})}
 const normalized={...data,previewQuality,project:{...data.project,...(this.currentPath?{path:this.currentPath}:{})}}
 return this.cacheLive(normalized)
 }
 async _openProjectPath(path,options={}){
 if(typeof path!=='string'||!path.trim())throw Error('请选择嘉立创工程路径')
 // Project selection stays inside MakerMind. A visible client is opened only
 // when the user explicitly asks to edit an object in EasyEDA.
 const visible=options?.visible===true
 const keepSelection=options?.keepSelection===true
 const report=(progress,message)=>{try{options?.onProgress?.(progress,message)}catch{}}
 const sessionKey=String(path).replaceAll('\\','/').replace(/\/+$/,'').toLowerCase()
 const cachedSession=!visible&&!keepSelection?this.pathSessions.get(sessionKey):''
 if(cachedSession){
  report(20,'正在恢复已打开的工程会话…')
  if(!this.windows.includes(cachedSession))this.windows=[...this.windows,cachedSession]
  this.select(cachedSession)
  try{
   const warm=this.warmSnapshots.get(sessionKey)
   if(warm&&Date.now()-warm.at<60000){
    this.warmSnapshots.delete(sessionKey)
    const warmData={...warm.data,previewQuality:'fast'}
    const ready=this.normalizeBootstrapLive(warmData,path)
    if(ready?.project?.uuid){
     const document=ready.currentDocument?.id||warmData?.document||''
     this.current={project:ready.project.name||ready.project.friendlyName||'',uuid:ready.project.uuid,...(document?{document}:{})}
     this.currentPath=path
     this.fault=''
     this.lastSnapshotEpoch=this.epoch
     await this.recordOwnedSession(cachedSession,path,'HALF_OFFLINE','local')
     await this.trimLocalSessions(cachedSession)
     report(90,'已从热会话恢复工程')
     return this.status()
    }
   }
   report(45,'正在读取图纸与快速预览…')
   const data=await this.run(this.exe,['invoke','--session',cachedSession,'--timeout','12000','--args',JSON.stringify({waitProjectMs:0,previewQuality:'fast'}),'--code',liveDesignCode],15000)
   const ready=this.normalizeBootstrapLive(data,path)
   if(ready?.project?.uuid){
    const document=ready.currentDocument?.id||data?.document||''
    this.current={project:ready.project.name||ready.project.friendlyName||'',uuid:ready.project.uuid,...(document?{document}:{})}
    this.currentPath=path
    this.fault=''
    this.lastSnapshotEpoch=this.epoch
    await this.recordOwnedSession(cachedSession,path,'HALF_OFFLINE','local')
    await this.trimLocalSessions(cachedSession)
    report(90,'正在同步工程结构…')
    return this.status()
   }
  }catch{}
  this.pathSessions.delete(sessionKey)
  void this.closeOwnedSession(cachedSession).catch(()=>{})
 }
 const args=visible?['open','--no-headless','--mode','half_offline','--path',path]:['open','--headless','true','--mode','half_offline','--path',path]
 report(12,'正在启动嘉立创后台工程会话…')
 const result=await this.run(this.exe,args,90000)
 if(!result?.sessionId)throw Error('CLI 未返回工程会话')
 const sessionId=result.sessionId
 this.windows=[...new Set([...this.windows,result.sessionId])]
 this.labels={...this.labels,[result.sessionId]:basename(path)+' · '+result.sessionId.slice(0,6)}
 if(!keepSelection)this.select(sessionId)
 if(!keepSelection)this.pathSessions.set(sessionKey,sessionId)
 if(!keepSelection&&!visible)await this.recordOwnedSession(sessionId,path,'HALF_OFFLINE','local')
 await new Promise(resolve=>setTimeout(resolve,650))
 report(35,'工程会话已创建，正在等待图纸加载…')
 let lastError
 for(let attempt=0;attempt<2;attempt++){
  try{
   if(attempt===0)report(50,'正在读取图纸与快速预览…')
   const data=await this.readRun(['invoke','--session',sessionId,'--timeout','40000','--args',JSON.stringify({waitProjectMs:35000,previewQuality:'fast'}),'--code',liveDesignCode],55000)
   const ready=this.normalizeBootstrapLive(data,path)
   if(!ready?.project?.uuid){
    lastError=Error('工程窗口已打开，但尚未读到有效工程')
    break
   }
   const projectName=ready.project.name||ready.project.friendlyName||''
   const uuid=ready.project.uuid||''
   const document=ready.currentDocument?.id||data?.document||''
   if(keepSelection)return {selected:sessionId,project:projectName,uuid,path,fault:''}
   this.current={project:projectName,uuid,...(document?{document}: {})}
   this.currentPath=path
   this.fault=''
   this.lastSnapshotEpoch=this.epoch
    await this.trimLocalSessions(sessionId)
   report(90,'正在同步工程结构…')
   return this.status()
  }catch(e){lastError=e}
  if(attempt===0)await new Promise(resolve=>setTimeout(resolve,1000))
 }
 this.fault='工程窗口已打开，但读取工程信息超时。请确认登录状态、工程文件格式和窗口加载情况，再点“刷新连接状态”重试。'
 throw Error(lastError?.message?`${this.fault}（${lastError.message}）`:this.fault)
 }
 async createCloudProject(name){
 if(typeof name!=='string'||!name.trim())throw Error('请输入工程名称')
 const friendlyName=name.trim()
 if(friendlyName.length>100)throw Error('工程名称不能超过 100 个字符')
 const session=await this.run(this.exe,['open','--no-headless','--mode','online'],90000)
 if(!session?.sessionId)throw Error('CLI 未返回新建窗口会话')
 const id=session.sessionId
 this.windows=[...new Set([...this.windows,id])]
 this.labels={...this.labels,[id]:'新建嘉立创工程 · '+id.slice(0,6)}
 const code=`
 if(eda.sys_Environment){
   const deadline=Date.now()+15000
   while(true){
     const user=await eda.sys_Environment.getUserInfo()
     if((user?.uuid||user?.username)&&!(user.username==='LCSC'&&!user.customerCode))break
     if(Date.now()>=deadline)throw Error('请先在嘉立创在线窗口登录账号')
     await new Promise(resolve=>setTimeout(resolve,500))
   }
 }
 const uuid=await eda.dmt_Project.createProject(${JSON.stringify(friendlyName)});if(!uuid)throw Error('MM_CREATE_FAILED');if(!(await eda.dmt_Project.openProject(uuid)))throw Error('工程已创建，请刷新工作区核对，避免重复创建');if(!(await eda.dmt_Project.waitForReady(uuid,60000)))throw Error('MM_PROJECT_NOT_READY');if((await eda.dmt_Project.getCurrentProjectInfo())?.uuid!==uuid)throw Error('MM_PROJECT_NOT_READY');
 // Project readiness can precede publication of the default board.
 const deadline=Date.now()+8000
 let initialBoards
 do {
   if((await eda.dmt_Project.getCurrentProjectInfo())?.uuid!==uuid)throw Error('MM_PROJECT_NOT_READY')
   initialBoards=await eda.dmt_Board.getAllBoardsInfo()
   if(!Array.isArray(initialBoards))throw Error('MM_BOARD_LIST_UNAVAILABLE')
   if(initialBoards.some(board=>board.schematic&&board.pcb))break
   await new Promise(resolve=>setTimeout(resolve,400))
 } while(Date.now()<deadline)
 if(initialBoards.length===0){
   if((await eda.dmt_Project.getCurrentProjectInfo())?.uuid!==uuid)throw Error('MM_PROJECT_NOT_READY');
   const board=await eda.dmt_Board.createBoard();
   if(!board)throw Error('MM_BOARD_FAILED');
 }
 if(!(await eda.dmt_Project.waitForReady(uuid,60000)))throw Error('MM_PROJECT_NOT_READY');const p=await eda.dmt_Project.getCurrentProjectInfo();if(p?.uuid!==uuid)throw Error('MM_PROJECT_NOT_READY');const boards=await eda.dmt_Board.getAllBoardsInfo();return {uuid,name:p?.friendlyName||p?.name||${JSON.stringify(friendlyName)},boards:boards.map(x=>({name:x.name,schematic:x.schematic?.name,pcb:x.pcb?.name}))}`
 const project=await this.run(this.exe,['invoke','--session',id,'--timeout','210000','--code',code],225000)
 if(!project?.uuid)throw Error('未能回读新建工程')
 if(!project.boards?.some(board=>board.schematic&&board.pcb))throw Error('新建工程缺少原理图或 PCB，请在工作区核对，避免重复创建')
 this.select(id)
 this.current={project:project.name,uuid:project.uuid};this.resetReadCache()
 this.currentPath=''
 this.fault='已连接'
 return project
 }
 async connect(running=true){
 if(this.pending)return this.pending
 this.pending=this.refresh(running).finally(()=>{this.pending=null})
 return this.pending}
 async exclusive(task){
 const operation=Promise.resolve(this.pending).catch(()=>{}).then(task)
 this.pending=operation
 try{return await operation}finally{if(this.pending===operation)this.pending=null}
 }
 async tryExclusive(task){
 if(this.pending)return undefined
 const operation=Promise.resolve().then(task)
 this.pending=operation
 try{return await operation}finally{if(this.pending===operation)this.pending=null}
 }
 async refresh(running){
 try{
 await this.detect()
 this.resetReadCache()
 let rows
 try{rows=running?await this.listSessions():[]}catch(e){this.disconnect();throw e}
 this.lastSessionRows=rows
 const headlessOnline=rows.find(row=>row.status==='alive'&&row.headless===true&&(!row.mode||row.mode==='ONLINE'))
 if(headlessOnline)this.onlineSessionId=headlessOnline.sessionId
 else if(this.onlineSessionId&&!rows.some(row=>row.sessionId===this.onlineSessionId&&row.status==='alive'))this.onlineSessionId=''
 for(const [key,id] of this.pathSessions.entries())if(!rows.some(row=>row.sessionId===id&&row.status==='alive'))this.pathSessions.delete(key)
 let recordsChanged=false
 for(const [id,record] of [...this.sessionRecords]){
  if(rows.some(row=>row.sessionId===id&&row.status==='alive'))continue
  this.sessionRecords.delete(id);recordsChanged=true
  if(record.kind==='online'&&this.onlineSessionId===id)this.onlineSessionId=''
 }
 if(recordsChanged)this.emitSessionState()
 const selectable=rows.map(x=>x.sessionId)
 this.windows=selectable
 this.labels=Object.fromEntries(rows.map(x=>[x.sessionId,(x.path?basename(x.path):x.title||'嘉立创 EDA')+' · '+x.sessionId.slice(0,6)]))
 const projectSessions=rows.filter(x=>x.path && !(x.headless===true && x.mode==='HALF_OFFLINE')).map(x=>x.sessionId)
 if(this.selected)this.currentPath=rows.find(x=>x.sessionId===this.selected)?.path||this.currentPath
 if(!selectable.includes(this.selected)){
 const lost=!!this.selected
 this.select(!this.projectDetached&&!lost&&projectSessions.length===1?projectSessions[0]:'')
 }
 const shown=rows.filter(x=>!x.headless||x.sessionId===this.selected)
 this.windows=shown.map(x=>x.sessionId)
 this.labels=Object.fromEntries(shown.map(x=>[x.sessionId,(x.path?basename(x.path):x.title||'嘉立创 EDA')+' · '+x.sessionId.slice(0,6)]))
 const hiddenOnly=rows.length>0&&rows.every(x=>x.headless)
 this.fault=running&&!rows.length?'等待编辑器窗口':running&&!rows.some(x=>x.path)?(hiddenOnly?'嘉立创 EDA 已在后台运行，等待登录或打开工程':'客户端已运行，尚未打开工程'):this.selected&&!this.current?'正在核对工程':''
 if(this.selected){
 const id=this.selected
 const p=await this.read('project')
 if(id===this.selected){this.current=p;this.fault='';if(!p.document)this.fault='已连接，未打开文档'}
 }
 }catch(e){this.fault=e.message;this.current=null;if(!this.windows.includes(this.selected))this.disconnect()}
 }
 selectSession(id){return this.select(id)}
 resetReadCache(){this.lastStructure=null;this.lastLive=null;this.lastSnapshotAt=0;this.lastSnapshotEpoch=-1}
 leaveProject(){
   this.projectDetached=true
   this.select('')
   this.currentPath=''
   this.fault=''
 }
 select(id){if(id&&!this.windows.includes(id))throw Error('窗口已失效');if(id)this.projectDetached=false;this.selected=id;this.current=null;this.epoch++;this.resetReadCache();if(id)this.touchSession(id)}
 status(){return {windows:this.windows,selected:this.selected,labels:this.labels,version:this.version,fault:this.fault,project:this.current?.project,uuid:this.current?.uuid||'',path:this.currentPath}}
 disconnect(){this.select('');this.windows=[];this.currentPath='';this.onlineSessionId=''}
 close(){this.disconnect()}
 async onlineSession(){
 if(this.onlineSessionId)return this.onlineSessionId
 const rows=await this.listSessions()
 const online=rows.filter(row=>row.status==='alive'&&(!row.mode||row.mode==='ONLINE'))
 let id=online.some(row=>row.sessionId===this.selected)
  ?this.selected
  :(online.find(row=>row.path)?.sessionId||online[0]?.sessionId)
 if(!id){
  const session=await this.run(this.exe,['open','--headless','--mode','online'],90000)
  id=String(session?.sessionId||'')
 }
 if(!id)throw Error('嘉立创 EDA 静默启动失败')
 const row=online.find(item=>item.sessionId===id)||rows.find(item=>item.sessionId===id)
 if(row?.headless===true&&(!row.mode||row.mode==='ONLINE')){
  this.onlineSessionId=id
  await this.recordOwnedSession(id,'',row.mode||'ONLINE','online')
 }
 return id
 }
 async waitForOnlineAccount(sessionId,timeoutMs=this.accountReadyTimeout){
 const deadline=Date.now()+Math.max(0,timeoutMs)
 let last={loggedIn:false}
 while(Date.now()<deadline){
  try{
   last=await this.readRun(['invoke','--session',sessionId,'--timeout','15000','--code',accountInfo],25000)
   if(last?.loggedIn)return last
  }catch{}
  if(timeoutMs<=0)break
  await new Promise(resolve=>setTimeout(resolve,500))
 }
 return last
 }
 async projectStructure(options={}){
 const fresh=options?.fresh===true
 if(!fresh&&this.lastStructure&&this.lastSnapshotEpoch===this.epoch&&Date.now()-this.lastSnapshotAt<8000)return this.lastStructure
 await this.liveDesign({fresh})
 return this.lastStructure||{project:null,boards:[],currentDocument:null}
 }
 async liveDesign(options={}){
 const fresh=options?.fresh===true
  const previewQuality=options?.quality==='high'?'high':'fast'
 const cached=this.lastLive&&this.lastSnapshotEpoch===this.epoch&&Date.now()-this.lastSnapshotAt<8000?this.lastLive:null
 if(!fresh&&cached)return cached
 return this.exclusive(async()=>{
  if(!fresh&&this.lastLive&&this.lastSnapshotEpoch===this.epoch&&Date.now()-this.lastSnapshotAt<8000)return this.lastLive
   return this._readLiveInExclusive({previewQuality,waitProjectMs:0})
 })
 }
 async highQualityPreview(mode="2d",options={}){
 const previewMode=mode==="3d"?"3d":"2d"
  const projectUuid=this.current?.uuid||'',documentId=this.current?.document||''
  if(!options?.fresh){
   const hit=this.getPreview(projectUuid,documentId,previewMode,'high')
   if(hit)return hit
  }
  const run=async()=>{
  await this.detect()
   const id=this.selected,epoch=this.epoch,projectId=this.current?.uuid||'',document=this.current?.document||''
   if(!id||!this.current)return null
   const data=await this.readRun(['invoke','--session',id,'--timeout','35000','--args',JSON.stringify({mode:previewMode,quality:'high'}),'--code',previewCode],50000)
   if(id!==this.selected||epoch!==this.epoch||this.current?.uuid!==projectId||this.current?.document!==document)throw Error('窗口或工程已变化')
  if(!data?.projectUuid||!data?.preview)return null
   const result={...data,previewQuality:'high',updatedAt:Date.now()}
   this.cachePreview(result.projectUuid+'|'+result.documentId+'|'+previewMode+'|high',result)
  return result
  }
  const fresh=options?.background===true?await run().catch(()=>null):await this.exclusive(run)
  return fresh||{projectUuid,documentId,preview:null,mode:previewMode,previewQuality:'high',updatedAt:Date.now()}
 }
 async layerView(layers){
 if(!Array.isArray(layers)||!layers.every(id=>Number.isInteger(Number(id))))throw Error('图层选择无效')
 // Copper presets must include plated pads and drill holes when hiding other layers.
 const ids=[...new Set(layers.map(Number))]
 if(ids.includes(1)||ids.includes(2)){
  for(const layer of [12,47])if(!ids.includes(layer))ids.push(layer)
 }
 return this.exclusive(async()=>{
  await this.detect()
  const id=this.selected
  if(!id||!this.current||!this.currentPath&&!this.current.uuid)throw Error('请先打开 PCB')
  const applied=await this.run(this.exe,['invoke','--session',id,'--timeout','20000','--args',JSON.stringify({layers:ids}),'--code',layerViewCode],30000)
  if(!applied?.ok)throw Error('嘉立创未能切换 PCB 图层')
  this.resetReadCache()
  const data=await this.readRun(['invoke','--session',id,'--timeout','35000','--args',JSON.stringify({mode:'2d'}),'--code',previewCode],50000)
  if(!data?.preview)throw Error('嘉立创未返回图层预览')
   const result={...data,projectUuid:data.projectUuid||this.current.uuid,documentId:data.documentId||this.current.document,preview:data.preview,mode:'2d',previewQuality:'high',updatedAt:Date.now(),layerIds:ids}
   this.previewCache.delete(result.projectUuid+'|'+result.documentId+'|2d|fast')
   this.cachePreview(result.projectUuid+'|'+result.documentId+'|2d|high',result)
  return result
 })
 }
 async highlightNet(name){
 if(typeof name!=='string'||!name.trim())throw Error('网络名称无效')
 return this.exclusive(async()=>{
  await this.detect()
  const id=this.selected
  if(!id||!this.current)throw Error('请先打开 PCB')
  await this.run(this.exe,['invoke','--session',id,'--timeout','20000','--args',JSON.stringify({name}),'--code',netHighlightCode],30000)
  const data=await this.readRun(['invoke','--session',id,'--timeout','35000','--args',JSON.stringify({mode:'2d'}),'--code',previewCode],50000)
  if(!data?.preview)throw Error('嘉立创未返回网络高亮画面')
  return {...data,projectUuid:data.projectUuid||this.current.uuid,documentId:data.documentId||this.current.document,mode:'2d',updatedAt:Date.now()}
 })
 }
 async openDocument(uuid){
 if(typeof uuid!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(uuid))throw Error('文档标识无效')
 if(this.current?.document===uuid)return {uuid,tabId:String(uuid),unchanged:true}
 return this.exclusive(async()=>{
  await this.detect()
  const id=this.selected
  if(!id)throw Error('请先打开嘉立创工程')
  const epoch=this.epoch
  const data=await this.run(this.exe,['invoke','--session',id,'--timeout','50000','--args',JSON.stringify({openDocumentId:uuid,previewQuality:'fast'}),'--code',liveDesignCode],70000)
  if(id!==this.selected||epoch!==this.epoch)throw Error('窗口或工程已变化')
  if(data?.project?.uuid){
   const result=this.cacheLive({...data,project:{...data.project,...(this.currentPath?{path:this.currentPath}:{})}})
   this.current={...this.current,project:data.project.name||this.current?.project||'',uuid:data.project.uuid,document:result.currentDocument?.id||uuid}
   return {uuid:result.currentDocument?.id||uuid,tabId:result.currentDocument?.tabId||String(uuid)}
  }
  if(data?.uuid){
   this.current={...this.current,project:this.current?.project||'',uuid:this.current?.uuid||'',document:data.uuid}
   this.resetReadCache()
   return {uuid:data.uuid,tabId:data.tabId||String(data.uuid)}
  }
  throw Error('嘉立创 EDA 未返回切换后的文档')
 })
 }
 async focusObject(target){
 if(!target||typeof target!=='object'||Array.isArray(target))throw Error('定位目标无效')
 if(!['document','component','net'].includes(target.kind))throw Error('不支持的定位类型')
 if(typeof target.projectUuid!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(target.projectUuid))throw Error('工程标识无效')
 if(typeof target.boardId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(target.boardId))throw Error('板标识无效')
 if(typeof target.documentId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(target.documentId))throw Error('文档标识无效')
 if(target.kind==='component'&&(typeof target.primitiveId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(target.primitiveId)))throw Error('图元标识无效')
 if(target.kind==='net'&&(typeof target.name!=='string'||!target.name.trim()||target.name.length>200||/[\x00-\x1f\x7f]/.test(target.name)))throw Error('网络名称无效')
 return this.exclusive(async()=>{
  await this.detect()
  if(!this.current?.uuid)throw Error('请先打开嘉立创工程')
  if(String(this.current.uuid)!==target.projectUuid)throw Error('当前工程已切换，请重新选择对象')
  let id=''
  let label=''
  const rows=await this.listSessions()
  if(this.currentPath){
   const reusable=rows.find(row=>row.status==='alive'&&row.headless===false&&row.mode&&row.mode!=='ONLINE'&&sameNormalizedPath(row.path,this.currentPath))
   if(reusable){
    id=reusable.sessionId
    label=(reusable.path?basename(reusable.path):reusable.title||'嘉立创 EDA')+' · '+id.slice(0,6)
   }else{
    const opened=await this.openProjectPath(this.currentPath,{visible:true,keepSelection:true,__insideExclusive:true})
    id=opened.selected
    label=basename(this.currentPath)+' · '+id.slice(0,6)
   }
  }else{
   id=await this.onlineSession()
   const row=rows.find(item=>item.sessionId===id)
   label=(row?.title||'嘉立创 EDA')+' · '+id.slice(0,6)
  }
  const onlineMode=!this.currentPath
  const mirrorKey=id+'|'+target.projectUuid+'|'+target.documentId
  const openWindow=onlineMode&&!this.editorMirrors.has(mirrorKey)
  const result=await this.run(this.exe,['invoke','--session',id,'--timeout','60000','--args',JSON.stringify({target,online:onlineMode,openWindow}),'--code',focusObjectCode],80000)
  let activated=true
  if(openWindow){
   this.editorMirrors.add(mirrorKey)
   activated=result.windowOpened===true
  }else{
   try{await this.run(this.exe,['activate'],15000)}catch{activated=false}
  }
  this.windows=[...new Set([...this.windows,id])]
  if(!this.labels[id]&&label)this.labels={...this.labels,[id]:label}
  return {...result,sessionId:id,projectUuid:target.projectUuid,activated,backgroundSessionId:this.selected}
 })
 }
 async highlightComponents(targets){
  if(!Array.isArray(targets)||targets.length<1||targets.length>64)throw Error('BOM 高亮目标无效')
  const pattern=/^[A-Za-z0-9_-]{1,100}$/
  const refPattern=/^[A-Za-z][A-Za-z0-9_.-]{0,39}$/
  for(const target of targets){
   if(!target||typeof target!=='object'||Array.isArray(target))throw Error('BOM 高亮目标无效')
   if(!pattern.test(String(target.projectUuid||''))||!pattern.test(String(target.boardId||''))||!pattern.test(String(target.documentId||'')))throw Error('BOM 高亮目标无效')
   if(!refPattern.test(String(target.ref||'')))throw Error('BOM 高亮位号无效')
   if(!['schematic','pcb'].includes(target.documentType))throw Error('BOM 高亮文档类型无效')
  }
  return this.exclusive(async()=>{
   await this.detect()
   if(!this.current?.uuid)throw Error('请先打开嘉立创工程')
   if(String(this.current.uuid)!==String(targets[0].projectUuid))throw Error('当前工程已切换，请重新读取 BOM')
   const id=this.selected,epoch=this.epoch
   if(!id)throw Error('没有可用的嘉立创 EDA 工程会话')
   const result=await this.readRun(['invoke','--session',id,'--timeout','60000','--args',JSON.stringify({targets}),'--code',highlightComponentsCode],80000)
   if(id!==this.selected||epoch!==this.epoch)throw Error('窗口或工程已变化')
   this.resetReadCache()
   return result
  })
 }
 async simulationNetlist(){
  return this.exclusive(async()=>{
   await this.detect()
   if(!this.current?.uuid||!this.selected)throw Error('请先打开嘉立创工程')
   const id=this.selected,epoch=this.epoch
   const result=await this.readRun(['invoke','--session',id,'--timeout','60000','--code',simulationNetlistCode],80000)
   if(id!==this.selected||epoch!==this.epoch)throw Error('窗口或工程已变化')
   return {projectUuid:String(this.current.uuid),...result,status:result?.available?'available':result?.supported?'unverified':'api-limited'}
  })
 }
 async startHeadless(){
 return this.exclusive(async()=>{
  await this.detect()
  if(this.onlineSessionId){
   const adopted=this.lastSessionRows.find(row=>row.sessionId===this.onlineSessionId&&row.status==='alive'&&row.headless===true&&(!row.mode||row.mode==='ONLINE'))
   if(adopted){await this.recordOwnedSession(adopted.sessionId,'',adopted.mode||'ONLINE','online');return adopted}
  }
  let rows=[]
  try{rows=await this.listSessions()}catch{}
  const existing=rows.find(row=>row.status==='alive'&&row.headless===true&&(!row.mode||row.mode==='ONLINE'))
  if(existing){
   this.onlineSessionId=existing.sessionId
   this.lastSessionRows=rows
   await this.recordOwnedSession(existing.sessionId,'',existing.mode||'ONLINE','online')
   return existing
  }
  const session=await this.run(this.exe,['open','--headless','--mode','online'],90000)
  if(!session?.sessionId)throw Error('嘉立创 EDA 静默启动失败')
  this.onlineSessionId=session.sessionId
  this.lastSessionRows=[...rows,{...session,status:'alive',headless:true,mode:'ONLINE'}]
  await this.recordOwnedSession(session.sessionId,'','ONLINE','online')
  return session
 })
 }
 async openDesktopLogin(options={}){
 return this.exclusive(async()=>{
  await this.detect()
  let sessionId=this.onlineSessionId
  if(!sessionId){
   let rows=[]
   try{rows=await this.listSessions()}catch{}
   const online=rows.filter(row=>row.status==='alive'&&(!row.mode||row.mode==='ONLINE'))
   sessionId=online.find(row=>row.headless)?.sessionId||online[0]?.sessionId
   if(!sessionId){
    const session=await this.run(this.exe,['open','--headless','--mode','online'],90000)
    sessionId=session?.sessionId
   }
   if(sessionId)this.onlineSessionId=sessionId
  }
  if(!sessionId)throw Error('嘉立创 EDA 静默启动失败')
  await this.recordOwnedSession(sessionId,'','ONLINE','online')
  const waitMs=Math.max(0,Math.min(120000,Number(options?.waitMs)||0))
  const args=waitMs>0?['--args',JSON.stringify({waitMs})]:[]
  const result=await this.run(this.exe,['invoke','--session',sessionId,'--timeout',String(waitMs>0?Math.max(20000,waitMs+5000):20000),...args,'--code',desktopLogin],waitMs>0?waitMs+30000:30000)
  if(!result?.opened&&!result?.alreadyLoggedIn)throw Error('嘉立创桌面登录窗口未能打开')
  if(result?.loggedIn||result?.alreadyLoggedIn)this.accountInfo=result
  return result
 })
 }
 async waitForLogin(timeoutMs=30000){
  return this.exclusive(async()=>{
   await this.detect()
   const sessionId=await this.onlineSession()
   const waitMs=Math.max(0,Math.min(120000,Number(timeoutMs)||0))
   const result=await this.run(this.exe,['invoke','--session',sessionId,'--timeout',String(Math.max(15000,waitMs+5000)),'--args',JSON.stringify({waitMs}),'--code',waitForLoginCode],waitMs+20000)
   if(result?.loggedIn)this.accountInfo=result
   return result
  })
 }
 async getAccountInfo(options={}){
 if(this.accountInfo&&options?.fresh!==true)return this.accountInfo
 return this.exclusive(async()=>{
  await this.detect()
  const sessionId=await this.onlineSession()
  const result=await this.readRun(['invoke','--session',sessionId,'--timeout','15000','--code',accountInfo],25000)
  this.accountInfo=result
  return result
 })
 }
 async listWorkspaceProjects(options={}){
 return this.exclusive(async()=>{
  await this.detect()
  const sessionId=await this.onlineSession()
  const cliArgs=options?.allowLoggedOut===true?['--args',JSON.stringify({allowLoggedOut:true})]:[]
  const data=await this.readRun(['invoke','--session',sessionId,'--timeout','30000',...cliArgs,'--code',workspaceProjects],60000)
  if(!data||!Array.isArray(data.projects))throw Error('嘉立创 EDA 未能返回工程列表')
  if(data.account)this.accountInfo=data.account
  return data
 })
 }
 async openWorkspaceProject(projectUuid,options={}){
 if(typeof projectUuid!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(projectUuid))throw Error('工程标识无效')
 const report=(progress,message)=>{try{options?.onProgress?.(progress,message)}catch{}}
 return this.exclusive(async()=>{
  await this.detect()
  report(15,'正在连接嘉立创工作区…')
  let sessionId=this.onlineSessionId
  if(!sessionId){
   const rows=await this.listSessions()
   const online=rows.filter(row=>row.status==='alive'&&(!row.mode||row.mode==='ONLINE'))
   sessionId=online.find(row=>row.headless===true)?.sessionId
  }
  if(!sessionId){
   const opened=await this.run(this.exe,['open','--headless','--mode','online'],90000)
   sessionId=String(opened?.sessionId||'')
   if(!sessionId)throw Error('嘉立创 EDA 静默启动失败')
  }
  this.onlineSessionId=sessionId
  report(35,'正在打开在线工程并等待图纸就绪…')
  const project=await this.run(this.exe,['invoke','--session',sessionId,'--timeout','70000','--args',JSON.stringify({uuid:projectUuid}),'--code',openOnlineProjectCode],90000)
  if(project?.uuid!==projectUuid)throw Error('在线工程回读标识不匹配，已停止绑定')
  this.windows=[...new Set([...this.windows,sessionId])]
  this.select(sessionId)
  await this.recordOwnedSession(sessionId,'','ONLINE','online')
  this.current={project:project.name,uuid:project.uuid,...(project.document?{document:project.document}:{})}
  this.currentPath=''
  this.fault=''
  report(65,'正在读取图纸与生成预览…')
  await this._readLiveInExclusive({previewQuality:'fast',waitProjectMs:0}).catch(()=>null)
  report(90,'正在同步工程结构…')
  return project
 })
 }
 async projectGraph(){
  return this.exclusive(async()=>{
   await this.detect()
   const id=this.selected,epoch=this.epoch
   if(!id||!this.current)throw Error('请先打开嘉立创工程')
   const data=await this.readRun(['invoke','--session',id,'--timeout','110000','--code',projectGraphCode],150000)
   if(id!==this.selected||epoch!==this.epoch)throw Error('窗口或工程已变化')
   if(!data||data.error)throw Error(data?.error||'嘉立创 EDA 未返回工程图数据')
   if(data.project)data.project.path=this.currentPath||''
   return data
  })
 }
 async read(which){
 if(!Object.hasOwn(reads,which))throw Error('禁止调用')
 const id=this.selected,epoch=this.epoch
 if(!id)throw Error('请连接 EDA 并选择窗口')
 const data=await this.readRun(['invoke','--session',id,'--timeout','30000','--code',reads[which]],60000)
 if(!data?.uuid||epoch!==this.epoch)throw Error('窗口或工程已变化')
 if(which!=='project'){
 const after=await this.read('project')
 if(epoch!==this.epoch||after.uuid!==data.uuid||after.document!==data.document)throw Error('文档已切换')
 }
 if(data.components)data.components=[...new Map(data.components.map(x=>[x.ref,x])).values()]
 return data}
 getCurrentProject(){return this.read('project')}
 getCurrentDocument(){return this.read('project')}
 getComponents(){return this.read('components')}
 getNets(){return this.read('nets')}
}
