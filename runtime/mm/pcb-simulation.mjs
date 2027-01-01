import {createHash,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync,lstatSync,readFileSync,writeFileSync,renameSync,mkdirSync,unlinkSync,rmdirSync} from 'node:fs'
import {basename,join,resolve} from 'node:path'
import {builtinEntry} from './skills.mjs'
import {discoverNgspice} from './simulation.mjs'

const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const json=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
function localFile(dir,name) {
  if(!name || basename(name)!==name || /[:\\/]/.test(name))throw Error('文件名无效')
  const file=join(dir,name)
  if(!lstatSync(file).isFile())throw Error('请使用工程内的文件')
  return file
}
function paths(folder,token) {
  if(!folder || !/^[\da-f-]{16,80}$/i.test(token))throw Error('请先打开 PCB 仿真阶段')
  const pcb=join(folder,'设计','PCB')
  const docs=join(folder,'文档')
  for(const dir of [folder,join(folder,'设计'),pcb,docs]){
    if(!lstatSync(dir).isDirectory())throw Error('请核对工程目录')
  }
  return {pcb,docs,index:join(docs,'PCB仿真-'+token+'.json')}
}
function toolsRoot(){
  const roots=[process.env.MAKERMIND_PCB_TOOLS,resolve(import.meta.dirname,"../../engineering-tools/P9"),process.resourcesPath && resolve(process.resourcesPath,'../../../P9'),
    resolve('local-data/P9'),resolve(import.meta.dirname,'../../local-data/P9'),resolve(import.meta.dirname,'../../../../../P9')]
  const root=roots.find(p=>p && existsSync(join(p,'tools.json')))
  if(!root)throw Error('本机缺少 PCB 仿真环境')
  return root
}

export function readBoardSimulation(folder,token,preview=false){
  const {pcb,docs,index}=paths(folder,token)
  if(!existsSync(index))return null
  const {name,hash}=json(localFile(docs,basename(index)))
  if(!/^PCB仿真-[a-f0-9]{64}$/.test(name))throw Error('报告目录无效')
  const dir=join(docs,name)
  if(!lstatSync(dir).isDirectory())throw Error('报告目录异常')
  const file=localFile(dir,'result.json')
  if(digest(file)!==hash)throw Error('仿真记录有变化')
  const data=json(file)
  if(data.token!==token || data.paths.length<2 || !data.paths.every(p=>Number.isFinite(p.ohms)&&p.ohms>0))
    throw Error('缺少有效的回路结果')
  for(const [key,value] of Object.entries(data.inputs)){
    if(digest(localFile(pcb,key))!==value)throw Error('PCB 输入已变更，请重新仿真')
  }
  for(const [key,value] of Object.entries(data.outputs)){
    if(digest(localFile(dir,key))!==value)throw Error('仿真成果已变更')
  }
  const detail=readFileSync(join(dir,'报告.md'),'utf8').replace(/^!\[.*?\]\(.+?\)$/gm,'')
  const images=preview ? data.images.map(key=>'data:image/png;base64,'+readFileSync(localFile(dir,key)).toString('base64')) : undefined
  return {detail,images,name,token,seconds:data.seconds}
}

export async function runBoardSimulation({folder,token,level,spice},plan,{signal}={}){
  const {pcb,docs,index}=paths(folder,token)
  const root=toolsRoot()
  const {python=resolve(root,'../python/python.exe')}=json(join(root,'tools.json'))
  const script=join(builtinEntry('pcb-simulation'),'scripts','run.py')
  const input={...plan,level}
  const files=[plan.snapshot,plan.gerber].map(key=>localFile(pcb,key))
  const hashes=files.map(digest)
  const key=createHash('sha256').update(JSON.stringify([token,input,hashes,digest(script),
    digest(join(script,'../board.py')),digest(join(script,'../analysis.py')),digest(join(script,'../em.py')),
    digest(join(script,'../impedance.cjs'))])).digest('hex')
  const name='PCB仿真-'+key
  const dir=join(docs,name)
  const tmp=join(docs,'.pcb-'+randomUUID())
  if(!existsSync(dir)){
    mkdirSync(tmp)
    const config=join(tmp,'plan.json')
    writeFileSync(config,JSON.stringify(input))
    const out=join(tmp,'output')
    await promisify(execFile)(python,[script,config,out],{cwd:pcb,windowsHide:true,signal,timeout:240000,
      env:{...process.env,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',PYTHONPATH:join(root,'lib'),
        MAKERMIND_NODE:process.execPath,MAKERMIND_PCB_TOOLS:root,MAKERMIND_NGSPICE:spice || discoverNgspice().path}})
    const file=join(out,'result.json')
    const data=json(file)
    data.token=token
    data.outputs=Object.fromEntries(['报告.md',...data.images].map(k=>[k,digest(localFile(out,k))]))
    writeFileSync(file,JSON.stringify(data,null,2))
    if(files.some((f,i)=>digest(f)!==hashes[i]))throw Error('仿真期间输入有变化')
    try{
      renameSync(out,dir)
      unlinkSync(config)
      rmdirSync(tmp)
    }catch(error){if(!existsSync(dir))throw error}
  }
  const pointer=tmp+'.json'
  writeFileSync(pointer,JSON.stringify({name,hash:digest(localFile(dir,'result.json'))}),{flag:'wx'})
  renameSync(pointer,index)
  return readBoardSimulation(folder,token)
}
