import {createHash} from 'node:crypto'
import {cp, mkdtemp, mkdir, readdir, readFile, writeFile} from 'node:fs/promises'
import {join, relative} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {backgroundDocument, EasyEdaCliAdapter, invoke} from './eda.mjs'

const hash = data => createHash('sha256').update(data).digest('hex')

// Enhanced drawing batches use the bound SDK session, including legacy {code} payloads.
export function runDrawing(host,payload,page){
 const code=typeof payload==='string'?payload:payload?.code
 if(typeof code!=='string'||!code.trim())throw Error('绘图指令为空')
 const recoverSnapshot=payload?.recoverSnapshot===true
 return backgroundDocument(host,code,{kind:'schematic',page,recoverSnapshot,write:!recoverSnapshot && typeof payload==='object'})
}

const identityCode = `
 if(target.kind==='pcb'){
   const parts=await eda.pcb_PrimitiveComponent.getAll()
   const nets=await eda.pcb_Net.getAllNetName()
   return {parts:parts.map(p=>[p.getState_PrimitiveId(),p.getState_Designator(),p.getState_UniqueId()]),nets}
 }
 const raw=await eda.sch_Netlist.getNetlist()
 const data=typeof raw==='string'?JSON.parse(raw):raw
 if(data.projectId!==target.uuid)throw Error('网表工程不匹配')
 return {parts:Object.values(data.components).map(({props,pinInfoMap})=>[
   props.Designator,props.Device,props.Value,props.Footprint,
   Object.values(pinInfoMap).map(pin=>[pin.number,pin.net]).sort()
 ])}
`

export async function documentIdentity(host,kind='schematic',page=''){
 const {project,page:id,result}=await backgroundDocument(host,identityCode,{kind,page})
 const parts=result.parts.sort((a,b)=>String(a[0]).localeCompare(String(b[0])))
 const keys=new Set(parts.map(part=>part[0]))
 if(keys.size!==parts.length || parts.some(part=>!part[0]))throw Error('器件标识缺失或重复')
 const pins=kind==='pcb'?[]:parts.flatMap(part=>part[4])
 const nets=kind==='pcb'?result.nets:[...new Set(pins.map(pin=>pin[1]).filter(Boolean))]
 if(!Array.isArray(nets)||new Set(nets).size!==nets.length)throw Error('网络清单异常')
 return {project,page:id,kind,components:parts.length,pins:pins.length,nets:nets.length,
   digest:hash(JSON.stringify([kind,id,parts,nets.sort()]))}
}

export async function saveAndReopen(host,kind,page){
 const before=await documentIdentity(host,kind,page)
 await backgroundDocument(host,`
   const editor=eda.dmt_EditorControl
   const doc=await eda.dmt_SelectControl.getCurrentDocumentInfo()
   await guard()
   const saved=target.kind==='pcb'?await eda.pcb_Document.save():await eda.sch_Document.save()
   if(!saved)throw Error('保存失败')
   await guard()
   if(!await editor.closeDocument(doc.tabId))throw Error('关闭图纸失败')
   const tab=await editor.openDocument(pageId)
   await editor.activateDocument(tab)
   if(!await editor.waitForDocumentReady(tab,20000))throw Error('重开图纸失败')
 `,{kind,page:before.page,write:true})
 const after=await documentIdentity(host,kind,before.page)
 if(before.digest!==after.digest)throw Error('保存后器件或网络发生变化')
 return after
}

async function manifest(root){
 const files=await readdir(root,{recursive:true,withFileTypes:true})
 const rows=[]
 for(const entry of files){
   if(entry.isSymbolicLink())throw Error('工程包含外部链接，请先检查')
   if(entry.isFile()){
     const path=join(entry.parentPath,entry.name)
     rows.push([relative(root,path),hash(await readFile(path))])
   }
 }
 return JSON.stringify(rows.sort())
}

// Compare only known native display defaults. Preserve the complete strict report.
function nativeDefault(issue,row){
 const {type,field,code,id}=issue
 if(code==='SCHEMA_REQUIRED'){
   if(type==='ATTR')return row.key==='NO_CONNECT' && row.value==='yes' &&
     ['keyVisible','valueVisible','rotation','color','fillColor','fontFamily','fontSize','underline','italic','fontWeight','align'].includes(field)
   if(type==='TEXT')return field==='strikeout'
   if(type==='RECT')return field==='text/value' && row.text?.x===0 && row.text?.y===0
   if(type==='PRIMITIVE')return field==='display' && typeof row.color==='string' && /^\["PRIMITIVE","(DRC|PROHIBITEDREGION|BOARDSHAPE|PARTITION)",0\]$/.test(id)
   if(type==='PREFERENCE')return field==='preferenceConfig' && typeof row.snap==='boolean' && typeof row.routingMode==='string'
 }
 if(code!=='SCHEMA_TYPE')return false
 if(type==='PRIMITIVE')return field==='color' && row.color===null && typeof row.display==='boolean' && id.startsWith('["PRIMITIVE","ALL",')
 if(type==='RULE')return field==='ruleState' && row.ruleState===0 && !!row.ruleContext
 if(type==='PREFERENCE')return field==='preferenceConfig' && row.preferenceConfig===null && typeof row.snap==='boolean'
 return type==='RECT' && ['text/locked','text/groupId'].includes(field) && !row.text?.value && row.text?.[field.slice(5)]===null
}

async function diagnose(node,validator,path){
 let output
 try {
   output=await promisify(execFile)(node,[validator,'--json',path],{windowsHide:true,timeout:30000,maxBuffer:16*1024*1024})
 } catch(error){
   if(error.code!==1 || !error.stdout)throw error
   output=error
 }
 const report=JSON.parse(output.stdout)
 const lines=(await readFile(path,'utf8')).split(/\r?\n/)
 for(const issue of report.problems){
   if(!issue.code.startsWith('SCHEMA_'))continue
   const line=lines[issue.fileLine-1]||''
   const body=line.slice(line.indexOf('||')+2).replace(/\|$/,'')
   try { issue.nativeDefault=nativeDefault(issue,JSON.parse(body)) } catch { issue.nativeDefault=false }
 }
 return report
}

export async function verifyProjectCopy(host,root,node,validator){
 if(!host.path)throw Error('请先将在线工程导出为本地副本')
 const source=await documentIdentity(host,'schematic',host.page)
 await mkdir(root,{recursive:true})
 const revision=await mkdtemp(join(root,'verify-'))
 const snapshot=join(revision,'original.eprj3')
 const path=join(revision,'working.eprj3')
 const initial=await manifest(host.path)
 await cp(host.path,snapshot,{recursive:true})
 if(await manifest(snapshot)!==initial)throw Error('复制期间文件有变化，请重新核对')
 await cp(snapshot,path,{recursive:true})
 const documents=[]
 const formats=[]
 async function withCopy(task){
   const adapter=new EasyEdaCliAdapter(host.exe)
   try {
     await adapter.openProjectPath(path)
     const copy=adapter.schematicHost()
     if(!copy.uuid || copy.uuid===host.uuid || copy.session===host.session)throw Error('工程副本未隔离')
     return await task(copy,adapter)
   } finally {
     const session=adapter.selected
     if(session && session!==host.session){
       const rows=await invoke(host.exe,['session','list'])
       if(rows.some(r=>r.headless && r.sessionId===session && r.path===path)){
         await invoke(host.exe,['session','close','--session',session,'--destroy'])
       }
     }
   }
 }
 try {
   await withCopy(async copy=>{
     const {result}=await backgroundDocument(copy,`return boards.flatMap(b=>[
       ...(b.schematic?.page||[]).map(p=>['schematic',p.uuid]),...(b.pcb?[['pcb',b.pcb.uuid]]:[])
     ])`,{page:source.page})
     for(const [kind,page] of result){
       const original=page===source.page?source:await documentIdentity(host,kind,page)
       const saved=await saveAndReopen(copy,kind,page)
       if(saved.digest!==original.digest)throw Error('副本与现场器件或网络不一致')
       documents.push(saved)
     }
   })
   await withCopy(async (copy,adapter)=>{
     for(const doc of documents){
       const reopened=await documentIdentity(copy,doc.kind,doc.page)
       if(doc.kind==='schematic'){
         await adapter.openDocument(doc.page)
         const view=await adapter.highQualityPreview('2d',{fresh:true})
         if(view?.projectUuid===copy.uuid && view.documentId===doc.page && view.preview?.mime==='image/png'){
           await writeFile(join(revision,'sheet-'+documents.indexOf(doc)+'.png'),Buffer.from(view.preview.base64,'base64'))
         }
       }
       if(reopened.digest!==doc.digest || reopened.project!==doc.project)throw Error('工程重开后身份或连接变化')
     }
   })
   for(const file of await readdir(path,{recursive:true})){
     if(!/\.e(sch|pcb)2$/i.test(file))continue
     const report=await diagnose(node,validator,join(path,file))
     await writeFile(join(revision,'format-'+formats.length+'.json'),JSON.stringify(report,null,2))
     const errors=report.problems.filter(p=>p.severity==='error')
     formats.push({file,strict:errors.length,review:errors.filter(p=>!p.nativeDefault).length,warnings:report.summary.warning})
   }
   if(formats.length<documents.length || await manifest(host.path)!==initial)throw Error('文件清单已变化或缺少图纸')
   const result={revision,documents,formats}
   await writeFile(join(revision,'result.json'),JSON.stringify(result,null,2))
   return result
 } catch(error){
   throw Error(error.message+'。恢复目录 '+revision)
 } finally {
   await documentIdentity(host,'schematic',source.page)
 }
}
