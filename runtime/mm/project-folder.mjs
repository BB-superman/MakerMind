import {createHash, randomUUID} from 'node:crypto'
import {basename, join} from 'node:path'
import {cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, lstatSync} from 'node:fs'
import {normalizeProjectPath} from './project-library.mjs'

const sections = ['文档','设计','机械']
const read = file => existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : null
function save(file, data) {
  const tmp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp,JSON.stringify(data,null,2))
  renameSync(tmp,file)
}

export function projectFolders(root, library) {
  const pending = new Map()
  function ensure(entry, copyLocal=false) {
    const slug = entry.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,48)
    const suffix = createHash('sha256').update(entry.id).digest('hex').slice(0,12)
    const name = entry.directoryName || slug+'-'+suffix
    if(basename(name)!==name || !name.endsWith('-'+suffix))throw Error('工程目录无效')
    const path = join(root,name)
    for (const dir of [path,...sections.map(section=>join(path,section))]) {
      mkdirSync(dir,{recursive:true})
      if(lstatSync(dir).isSymbolicLink())throw Error('工程目录不能是链接')
    }
    const manifest = join(path,'工程.json')
    const old = read(manifest)
    if(old && old.id!==entry.id)throw Error('工程目录已被占用')
    if(copyLocal && entry.localPath && !entry.originalPath){
      const source = entry.localPath
      const target = join(path,'设计',basename(source))
      if(normalizeProjectPath(source)!==normalizeProjectPath(target)){
        if(!existsSync(target)){
          const temp = target+'.'+randomUUID()+'.tmp'
          cpSync(source,temp,{recursive:true,errorOnExist:true,force:false,filter:file=>{
            if(lstatSync(file).isSymbolicLink())throw Error('工程包含外部链接，请核对来源')
            return true
          }})
          renameSync(temp,target)
        } else if(old?.originalPath!==source)throw Error('目标已存在，请检查电子设计目录')
        entry.originalPath=source
        entry.localPath=target
      }
    }
    entry.directoryName=name
    entry.workspacePath=path
    save(manifest,{id:entry.id,name:entry.name,uuid:entry.edaProjectUuid,localPath:entry.localPath,originalPath:entry.originalPath})
    return path
  }
  function chat({path,sessionId,action,messages,workspaceId,tabId,product}) {
    const entry=library().find(p=>p.workspacePath && normalizeProjectPath(p.workspacePath)===normalizeProjectPath(path))
    if(!entry)return null
    const dir=join(root,entry.directoryName,'文档')
    if(basename(entry.directoryName)!==entry.directoryName || entry.directoryName==='..' ||
       normalizeProjectPath(join(root,entry.directoryName))!==normalizeProjectPath(path))throw Error('工程路径无效')
    const file=join(dir,'主对话.json')
    if(!existsSync(dir) && action==='delete')return
    if(lstatSync(path).isSymbolicLink() || lstatSync(dir).isSymbolicLink())throw Error('请检查工程目录')
    const current=read(file)
    if(action==='milestones'){
      const flow=current?.product
      if(!flow?.current)return []
      const rows=[...flow.accepted.slice(0,flow.current.index),flow.current,...(flow.pendingSteps??[])]
      return rows.map(step=>{
        const {index,title,revision,result,review}=step
        let status=step.reused?'reused':step.status
        if(index>flow.current.index){
          status=step.reuse?'reusable':step.status==='skipped' && !step.requested?'skipped':'revision'
        }
        return {index,title,status,revision,current:index===flow.current.index,
          summary:String(status==='revision'?step.requested || step.feedback || '等待更新':review?.summary || result || '').slice(0,480)}
      })
    }
    if(action==='restore'){
      if(!current || current.sessionId!==sessionId)return null
      return {product:current.product,messages:(current.messages??[]).filter(row=>
        ['user','assistant'].includes(row.role) && typeof row.text==='string' && row.text.trim()
      ).map(({id,role,text,timestamp})=>({id,role,text,timestamp}))}
    }
    if(action==='detach'){
      if(!current || current.sessionId!==sessionId || pending.has(entry.id))throw Error('主对话已变化，请重新打开')
      save(file,{...current,sessionId:null,workspaceId:null,tabId:null})
      return
    }
    if(action==='get')return {managed:true,main:current && {sessionId:current.sessionId,workspaceId:current.workspaceId,tabId:current.tabId}}
    if(!sessionId)throw Error('缺少对话标识')
    if(action==='release'){
      if(pending.get(entry.id)===sessionId)pending.delete(entry.id)
      return
    }
    if(action==='delete'){
      if(current?.sessionId!==sessionId)return
      renameSync(file,join(dir,'已删除-'+randomUUID()+'.json'))
      pending.delete(entry.id)
      return
    }
    if(action==='stages'){
      if(current?.sessionId===sessionId)save(file,{...current,product})
      return
    }
    if(action==='transcript' && current?.sessionId!==sessionId)return
    if((current?.sessionId && current.sessionId!==sessionId) || (pending.has(entry.id)&&pending.get(entry.id)!==sessionId))
      throw Error('此工程已有主对话，请回到主对话，删除后才能新建')
    if(action==='reserve'){
      pending.set(entry.id,sessionId)
      return true
    }
    if(action!=='save' && action!=='transcript')throw Error('无效的对话操作')
    const rows=new Map((current?.messages??[]).map(m=>[m.id,m]))
    for(const message of messages??[])rows.set(message.id,message)
    save(file,{...current,sessionId,workspaceId,tabId:tabId??current?.tabId,messages:[...rows.values()].sort((a,b)=>a.timestamp-b.timestamp)})
    pending.delete(entry.id)
    return true
  }
  function chatOwner(sessionId) {
    if (!sessionId) return
    for (const entry of library()) {
      const path = entry.workspacePath
      if (!path || !existsSync(join(path,'文档','主对话.json'))) continue
      try {
        if (chat({path,action:'get'})?.main?.sessionId === sessionId) return entry
      } catch {
        // Other projects may be offline or have an unreadable manifest.
        continue
      }
    }
  }
  function deletionTarget(entry) {
    const path = entry.workspacePath
    const suffix = createHash('sha256').update(entry.id).digest('hex').slice(0,12)
    const manifest = join(path,'工程.json')
    if (!entry.directoryName.endsWith('-'+suffix) || join(root,entry.directoryName)!==path ||
        lstatSync(root).isSymbolicLink() || lstatSync(path).isSymbolicLink() ||
        !lstatSync(manifest).isFile() || read(manifest)?.id!==entry.id) {
      throw Error('项目文件夹与工程记录不符')
    }
    const stat = lstatSync(path,{bigint:true})
    return {id:entry.id,name:entry.name,path,identity:String(stat.dev)+'-'+String(stat.ino)}
  }
  return {ensure,chat,chatOwner,deletionTarget}
}
