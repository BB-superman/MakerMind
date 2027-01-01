import {snapshotCode} from './capture.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'

export async function capture(call,page,{draft=false,edit}={}){
  const read=snapshotCode(draft)
  if(edit!==undefined && (!page || typeof edit!=='string' || !edit.trim()))throw Error('请指定图页和修改内容')
  const payload=edit ? {code:`await guard(); await (async()=>{${edit}\n})(); await guard();\n${read}`} : read
  const {project,page:id,result}=await call(payload,page)
  const data=JSON.parse(Buffer.from(result,'base64').toString('utf8'))
  if(!project || data.doc.uuid!==id || data.doc.parentProjectUuid!==project)throw Error('快照图纸已切换')
  return {project,page:id,result:data}
}

export async function checkSheet(snapshot,dir,node,baseline){
  if(snapshot.result.draft)throw Error("请先采集完整快照再送审")
  await mkdir(dir,{recursive:true})
  const folder=await mkdtemp(join(dir,'review-'))
  const file=join(folder,'sheet.json')
  await writeFile(file,JSON.stringify(snapshot))
  const {result}=snapshot
  if(result.svg)await writeFile(join(folder,'sheet.svg'),result.svg)
  if(result.errors.length)throw Error('图纸采集不完整 '+JSON.stringify(result.errors))
  const checks={}
  await Promise.all(['geometry-check','layout-check','connectivity-diff'].map(async name=>{
    if(name==='connectivity-diff' && !baseline)return
    const script=fileURLToPath(new URL('./'+name+'.mjs',import.meta.url))
    const args=name==='connectivity-diff'?[script,baseline,file]:[script,file]
    try {
      const {stdout}=await promisify(execFile)(node,args,{windowsHide:true,timeout:30000})
      checks[name]=JSON.parse(stdout)
    } catch(error){
      const detail=error.stdout || error.stderr || error.message
      await writeFile(join(folder,name+'.log'),detail)
      throw Error('原理图检查未通过 '+name+' '+detail.slice(0,300))
    }
  }))
  const summary={file,checks,nc:Object.values(result.pins).flat().filter(p=>p.noConnected).length}
  await writeFile(join(folder,'checks.json'),JSON.stringify(summary,null,2))
  return summary
}

// Only rotate a visible wire label if it still belongs to the measured wire.
export async function refineLabels(call,snapshot){
  const {attrs,wires}=snapshot.result
  const ids=new Set(wires.map(w=>w.primitiveId))
  const edits=attrs.filter(a=>ids.has(a.parentPrimitiveId) && a.key==='Name' && a.valueVisible && a.rotation%180)
    .map(a=>[a.primitiveId,a.parentPrimitiveId,a.value,a.rotation])
  if(!edits.length)return []
  const {result}=await call({code:`
    if(target.uuid!==${JSON.stringify(snapshot.project)})throw Error('目标工程已变化')
    const api=eda.sch_PrimitiveAttribute
    const attrs=await api.getAll()
    const changed=[]
    for(const [id,parent,value,rotation] of ${JSON.stringify(edits)}){
      if(!attrs.some(a=>a.primitiveId===id && a.parentPrimitiveId===parent && a.value===value && a.rotation===rotation))
        throw Error('标注已变化，请重新读取')
      await guard()
      const updated=await api.modify(id,{rotation:0})
      if(updated?.rotation!==0)throw Error('标注调整失败')
      changed.push(id)
    }
    return changed
  `},snapshot.page)
  return result
}
