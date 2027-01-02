import {createHash,randomUUID} from 'node:crypto'
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync,unlinkSync} from 'node:fs'
import {join,dirname} from 'node:path'

const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
// Reuse only stored objects in consecutive saves of the same workspace.
let recentSnapshot
function fingerprint(path){
  const info=lstatSync(path,{bigint:true})
  if(!info.isFile())throw Error('工程文件类型已变化')
  return [info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs].join(':')
}
const read=file=>JSON.parse(readFileSync(file,'utf8'))
function atomic(file,bytes){
  mkdirSync(dirname(file),{recursive:true})
  const tmp=file+'.'+randomUUID()+'.tmp'
  writeFileSync(tmp,bytes)
  renameSync(tmp,file)
}
function allowed(name){
  return !['工程.json','文档/主对话.json','.git','.pio','__pycache__','node_modules'].includes(name) &&
    !name.endsWith('.tmp') && !name.startsWith('文档/已删除-')
}
function safeFile(root,key){
  let path=root
  for(const part of key.split('/')){
    if(!allowed(part)||!allowed(key)||!part || /[\\:]|[. ]$/.test(part))throw Error('无效的版本路径')
    path=join(path,part)
    if(existsSync(path)&&lstatSync(path).isSymbolicLink())throw Error('版本路径含有链接')
  }
  return path
}
export function projectVersions(base,entry,session,commit,args){
  const root=entry.workspacePath
  const store=join(base,'project-versions',digest(entry.id))
  const flow=session?.product
  const token=flow?.token??''
  if(lstatSync(root).isSymbolicLink() || read(join(root,'工程.json')).id!==entry.id)throw Error('工程目录已变化')
  function scan(save){
    const files=Object.create(null)
    const cached=save && recentSnapshot?.root===root ? recentSnapshot.files : undefined
    const next=new Map()
    function visit(dir,prefix){
      for(const item of readdirSync(dir,{withFileTypes:true})){
        const key=prefix+item.name
        if(!allowed(item.name)||!allowed(key))continue
        const path=join(dir,item.name)
        if(item.isSymbolicLink())throw Error('请移出外部链接后再保存版本 '+key)
        if(item.isDirectory())visit(path,key+'/')
        if(!item.isFile())continue
        const stamp=save ? fingerprint(path) : ''
        const previous=cached?.get(key)
        if(previous && previous.stamp===stamp && existsSync(join(store,'objects',previous.id))){
          files[key]=previous.id
          next.set(key,previous)
          continue
        }
        const bytes=readFileSync(path)
        if(save && fingerprint(path)!==stamp)throw Error('保存期间文件发生变化，请重试 '+key)
        const id=digest(bytes)
        const dest=join(store,'objects',id)
        if(save && !existsSync(dest))atomic(dest,bytes)
        if(save)next.set(key,{stamp,id})
        files[key]=id
      }
    }
    visit(root,'')
    if(save)recentSnapshot={root,files:next}
    return files
  }
  function snapshot(label){
    const id=randomUUID()
    const record={id,at:Date.now(),label,projectId:entry.id,session:session?.scope,stage:flow?.current.title??'工程文件',
      files:scan(true),flow}
    atomic(join(store,id+'.json'),JSON.stringify(record))
    return record
  }
  const history=(flow?.history??[]).flatMap(({at,command,before},i)=>
    ['approve','reopen','revise'].includes(command)&&before?.revision &&
    ['review','approved'].includes(before.status)?
      [{id:'stage-'+i,at,label:before.title+' v'+before.revision,stage:before.title}]:[])
  if(args.action==='list'){
    const saved=existsSync(store)?readdirSync(store).filter(name=>/^[a-f0-9-]{36}\.json$/.test(name)).map(name=>{
      const {id,label,stage,at,files}=read(join(store,name))
      return {id,label,stage,at,files:Object.keys(files).length}
    }):[]
    return {projectId:entry.id,token,versions:[...saved,...history].sort((a,b)=>b.at-a.at)}
  }
  if(args.projectId!==entry.id || args.token!==token || session?.running)throw Error('工程正在处理或已切换，请刷新版本列表')
  if(args.action==='save')return snapshot(String(args.label||'').trim().slice(0,64)||'手动保存').id
  const stage=history.find(item=>item.id===args.id)
  let target
  if(stage){
    const index=Number(stage.id.slice(6))
    const {before:current,context}=flow.history[index]
    const accepted=[]
    for(const [position,row] of flow.history.slice(0,index).entries()){
      if(row.command==='reopen'){
        const reopened=flow.history[position+1]?.before
        if(reopened)accepted.length=Math.min(accepted.length,reopened.index)
      }
      if(['approve','skip','acceptDraft'].includes(row.command) && row.before.status!=='direction'){
        accepted.length=row.before.index
        accepted.push({...row.before,status:row.command==='approve'?'approved':row.command==='skip'?'skipped':'draft'})
        if(row.carried)accepted.push(...row.carried)
      }
    }
    if(!context && accepted.length!==current.index)throw Error('历史阶段信息不完整')
    target={flow:{...flow,current,accepted,pendingSteps:[],reopened:undefined,previousResults:undefined,...context},stage:current.title}
  }else{
    if(!/^[a-f0-9-]{36}$/.test(args.id))throw Error('请重新选择版本')
    target=read(join(store,args.id+'.json'))
    if(target.projectId!==entry.id || target.session!==session?.scope)throw Error('版本与当前工程主对话不匹配')
  }
  if(target.files && !target.flow && flow)throw Error('该版本缺少当前主对话的阶段信息')
  const current=target.files?scan(false):{}
  const delta=[...new Set([...Object.keys(current),...Object.keys(target.files??{})])]
    .filter(k=>current[k]!==target.files[k])
  if(args.action==='diff'){
    const summary=stage?'仅恢复阶段和方案，保留现有设计文件。':delta.length+' 个文件有变化'
    return {text:[(flow?.current.title??'工程文件')+' → '+target.stage,summary,
      ...delta.slice(0,20).map(k=>(!target.files[k]?'移出工作区 ':current[k]?'还原 ':'找回 ')+k)].join('\n')}
  }
  if(args.action!=='restore')throw Error('无效的版本操作')
  function apply(files,keys){
    for(const key of keys){
      const path=safeFile(root,key)
      const id=files[key]
      if(!id){
        if(existsSync(path))unlinkSync(path)
        continue
      }
      if(!/^[0-9a-f]{64}$/.test(id))throw Error('版本索引异常')
      const bytes=readFileSync(join(store,'objects',id))
      if(digest(bytes)!==id)throw Error('版本文件校验失败 '+key)
      atomic(path,bytes)
    }
  }
  for(const key of delta)safeFile(root,key)
  const backup=snapshot('回退前自动保存')
  if(target.files && JSON.stringify(current)!==JSON.stringify(backup.files))throw Error('保存时工程发生变化，请重试')
  try{
    if(delta.length){
      apply(target.files,delta)
      const restored=scan(false)
      if(delta.some(key=>restored[key]!==target.files[key]))throw Error('回退后文件校验失败')
    }
    if(target.flow){
      commit({...target.flow,token:randomUUID(),history:[...(flow?.history??[]),
        ...(flow?[{at:Date.now(),command:'restoreVersion',token,before:flow.current,backup:backup.id,source:args.id}]:[])]})
    }
    return {backup:backup.id,changed:delta.length,design:delta.some(k=>k.startsWith('设计/'))}
  } catch(error){
    apply(backup.files,delta)
    throw error
  }
}
