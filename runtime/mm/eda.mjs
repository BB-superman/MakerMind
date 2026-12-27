import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync} from 'node:fs'
import {basename} from 'node:path'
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
export async function invoke(exe,args){
 let stdout
 try{({stdout}=await promisify(execFile)(exe,args,{windowsHide:true,timeout:20000,maxBuffer:8*1024*1024}))}
 catch(e){stdout=e.stdout;if(!stdout)throw Error(e.killed?'CLI 超时':'无法执行 CLI')}
 if(args[0]==='--help')return stdout.match(/JLCEDA Pro (\d+\.\d+\.\d+)/)?.[1]
 let r;try{r=JSON.parse(stdout)}catch{throw Error('CLI 返回格式异常')}
 if(!r.ok){
 for(const [k,v] of Object.entries({MM_NO_PROJECT:'请打开工程并激活原理图或 PCB',MM_PAGE:'请打开原理图页或 PCB',MM_PCB:'请打开 PCB',MM_CHANGED:'工程已切换'}))if(JSON.stringify(r.error).includes(k))throw Error(v)
 throw Error('CLI '+String(r.error?.code||'调用失败').slice(0,60))}
 return r.value
}
export class EasyEdaCliAdapter{
 constructor(exe,run=invoke){this.exe=exe;this.run=run;this.windows=[];this.selected='';this.labels={};this.fault='';this.epoch=0}
 async launch(open){await this.detect();const msg=await open(this.exe);if(msg)throw Error(msg)}
 async detect(){
 if(!this.exe||!existsSync(this.exe))throw Error('未检测到嘉立创 EDA')
 const version=this.version ||= await this.run(this.exe,['--help'])
 const [a,b,c]=(version||'').split('.').map(Number)
 if(!(a>4||a===4&&(b>1||b===1&&c>=70)))throw Error('需要专业版 4.1.70 或以上的 CLI')
 return version}
 async listSessions(){return (await this.run(this.exe,['session','list'])).filter(x=>x.status==='alive')}
 async connect(running=true){
 if(this.pending)return this.pending
 this.pending=this.refresh(running).finally(()=>{this.pending=null})
 return this.pending}
 async refresh(running){
 try{
 await this.detect()
 let rows
 try{rows=running?await this.listSessions():[]}catch(e){this.disconnect();throw e}
 this.windows=rows.map(x=>x.sessionId)
 this.labels=Object.fromEntries(rows.map(x=>[x.sessionId,(x.path?basename(x.path):x.title)+' · '+x.sessionId.slice(0,6)]))
 if(!this.windows.includes(this.selected)){
 const lost=!!this.selected
 this.select(!lost&&this.windows.length===1?this.windows[0]:'')
 }
 this.fault=running&&!rows.length?'等待编辑器窗口':this.selected&&!this.current?'正在核对工程':''
 if(this.selected){
 const id=this.selected
 const p=await this.read('project')
 if(id===this.selected){this.current=p;this.fault='';if(!p.document)this.fault='已连接，未打开文档'}
 }
 }catch(e){this.fault=e.message;this.current=null;if(!this.windows.includes(this.selected))this.disconnect()}
 }
 selectSession(id){return this.select(id)}
 select(id){if(id&&!this.windows.includes(id))throw Error('窗口已失效');this.selected=id;this.current=null;this.epoch++}
 status(){return {windows:this.windows,selected:this.selected,labels:this.labels,version:this.version,fault:this.fault,project:this.current?.project}}
 disconnect(){this.select('');this.windows=[]}
 close(){this.disconnect()}
 async read(which){
 if(!Object.hasOwn(reads,which))throw Error('禁止调用')
 const id=this.selected,epoch=this.epoch
 if(!id)throw Error('请连接 EDA 并选择窗口')
 const data=await this.run(this.exe,['invoke','--session',id,'--timeout','14000','--code',reads[which]])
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
