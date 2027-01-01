import {join,resolve,basename,extname} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync,readFileSync} from 'node:fs'
import {readdir,lstat,readFile} from 'node:fs/promises'
import {builtinEntry,startSkill} from './skills.mjs'

export async function projectPreview(folder, segments, action, shell) {
  if(!Array.isArray(segments)||!['设计','机械','文档','固件'].includes(segments[0]))throw Error('请选择项目目录')
  let path=folder
  let info
  for(const part of segments){
    if(!part || part!==basename(part) || /[\\/:]|[. ]$/.test(part))throw Error('无效文件名')
    path=join(path,part)
    info=await lstat(path)
    if(info.isSymbolicLink())throw Error('请打开工程内的原文件')
  }
  if(action==='list' && info.isDirectory()){
    const entries=await readdir(path,{withFileTypes:true})
    return entries.filter(e=>!e.name.startsWith('.') && e.name!=='__pycache__' && (e.isFile()||e.isDirectory()))
      .map(e=>({name:e.name,dir:e.isDirectory()}))
      .sort((a,b)=>Number(b.dir)-Number(a.dir)||a.name.localeCompare(b.name,'zh',{numeric:true}))
  }
  if(!info.isFile())throw Error('请选择文件')
  const ext=extname(path).toLowerCase()
  if(ext==='.step'||ext==='.stp'){
    const finish=startSkill('render','打开 STEP 装配体')
    try {
      const tools=[resolve(import.meta.dirname,"../../engineering-tools/P9"),resolve(import.meta.dirname,'../../local-data/P9'),resolve(import.meta.dirname,'../../../../../P9')]
        .find(dir=>existsSync(join(dir,'tools.json')))
      if(!tools)throw Error('未找到 CadQuery 环境')
      const {python=resolve(tools,"../python/python.exe")}=JSON.parse(readFileSync(join(tools,'tools.json'),'utf8'))
      const script=join(builtinEntry('render'),'scripts','assembly.py')
      const {stdout}=await promisify(execFile)(python,['-B',script,path],{windowsHide:true,timeout:120000,maxBuffer:128*1024*1024,
        env:{...process.env,PYTHONPATH:join(tools,'cad'),PYTHONUTF8:'1'}})
      const parts=JSON.parse(stdout.trim().split('\n').at(-1))
      if(!Array.isArray(parts) || !parts.length || parts.some(p=>!p.positions?.length || !p.indices?.length))
        throw Error('缺少装配零件网格')
      finish('读取 '+parts.length+' 个零件','已读取装配网格','partial')
      return {parts}
    } catch(error) {
      finish('打开失败','待重新核对')
      throw error
    }
  }
  if(ext==='.md' && info.size<2000000)return {text:await readFile(path,'utf8')}
  if(['.png','.jpg','.jpeg'].includes(ext) && info.size<24000000)
    return {image:'data:image/'+(ext==='.png'?'png':'jpeg')+';base64,'+(await readFile(path)).toString('base64')}
  shell.showItemInFolder(path)
  return null
}
