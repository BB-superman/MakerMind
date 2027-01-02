import {createHash} from 'node:crypto'
import {existsSync,lstatSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'

const ids=['requirements','schematic','simulation','pcb','pcb-simulation','firmware','mechanical','verification','delivery']
const hash=value=>createHash('sha256').update(value).digest('hex')
const cache=new Map()

function readOutput(root,key){
  let path=root
  for(const part of key.split('/')){
    if(!part || /[\\:]|[. ]$/.test(part))return
    path=join(path,part)
    if(!existsSync(path) || lstatSync(path).isSymbolicLink())return
  }
  const stat=lstatSync(path,{bigint:true})
  if(!stat.isFile())return
  const stamp=[stat.ino,stat.size,stat.ctimeNs,stat.mtimeNs].join('/')
  if(cache.get(path)?.stamp===stamp)return cache.get(path).value
  const bytes=readFileSync(path)
  const value={digest:hash(bytes)}
  if(/^设计\/PCB\/readback-v\d+\.json$/.test(key)){
    try{
      const board=JSON.parse(bytes)
      const {Component,Pad,Line,Via,Pour,Region,Fill,Polyline,layers}=board
      if([Component,Pad,Line,Via,Pour,Polyline].every(Array.isArray)){
        const placements=Component.map(({layer,x,y,rotation,footprint,model3D})=>[layer,x,y,rotation,footprint,model3D])
        const outline=Polyline.filter(item=>item.layer===11)
        value.fit=hash(JSON.stringify([placements,outline,Pad,layers,Region]))
        value.copper=hash(JSON.stringify([value.fit,Line,Via,Pour,Fill,Polyline.filter(item=>![3,4].includes(item.layer))]))
      }
    }catch{ /* Keep the file digest, invalidate dependent geometry. */ }
  }
  if(cache.size>=512)cache.clear()
  cache.set(path,{stamp,value})
  return value
}

function outputs(root,step,id){
  const version=Number(step.revision)
  const paths={
    requirements:['文档/'+(step.proposal?'方向调研':'需求分析')+'-v'+version+'.md'],
    pcb:['设计/PCB/readback-v'+version+'.json'],
    simulation:['文档/原理图仿真-v'+version+'.md'],
    firmware:['文档/固件开发.md','固件/firmware.bin','固件/platformio.ini'],
    mechanical:['文档/结构设计.md']
  }[id]??[]
  if(!root || !existsSync(root) || lstatSync(root).isSymbolicLink())return {}
  function collect(dir,pattern){
    let path=root
    for(const part of dir.split('/')){
      if(!part || /[\\:]|[. ]$/.test(part))return
      path=join(path,part)
      if(!existsSync(path) || !lstatSync(path).isDirectory())return
    }
    for(const item of readdirSync(path,{withFileTypes:true})){
      const key=dir+'/'+item.name
      if(item.isDirectory() && !item.name.startsWith('.'))collect(key,pattern)
      if(item.isFile() && pattern.test(item.name))paths.push(key)
    }
  }
  if(id==='mechanical')collect('机械',/\.(step|stp|stl|3mf|glb)$/i)
  if(id==='firmware')collect('固件/src',/\.(cpp|c|h|ino|hpp)$/i)
  if(id==='delivery' && /^文档[/]整机交付[/][^/\\:]+$/.test(step.evidence?.dir)){
    collect(step.evidence.dir,/\.(pdf|mp4|png|jpg|md|zip)$/i)
  }
  if(id==='pcb-simulation' && /^[a-f0-9-]+$/i.test(step.evidence?.token))collect('文档/PCB仿真-'+step.evidence.token,/\.(json|md|csv)$/i)
  if(id==='schematic'){
    collect('设计/S1-v'+version,/\.(json|svg|pdf)$/i)
    if(!paths.length){
      const design=join(root,'设计')
      if(existsSync(design) && lstatSync(design).isDirectory()){
        for(const item of readdirSync(design,{withFileTypes:true})){
          if(item.isDirectory() && !item.name.startsWith('.'))collect('设计/'+item.name,/(-final\.eprj3|-P[0-9]+\.png)$/i)
        }
      }
    }
  }
  return Object.fromEntries(paths.sort().map(key=>[key,readOutput(root,key)]).filter(([,value])=>value))
}

export function stageRecord(root,step,token){
  const stageId=step.title==='结构设计'?'mechanical':step.title==='固件开发'?'firmware':ids[step.index]
  const files=step.files??(step.revision && step.result ? outputs(root,step,stageId) : undefined)
  return {...step,stageId,files,runToken:step.runToken??token}
}

export function unchanged(root,step){
  return !step.files || JSON.stringify(step.files)===JSON.stringify(outputs(root,step,step.stageId))
}

export function checkQueue(flow,root){
  if(!flow.pendingSteps?.some(step=>step.reuse))return flow
  const current=flow.current
  const before=flow.previousResults?.[current.title]?.files
  const geometry=files=>Object.values(files??{}).find(file=>file.fit)
  const a=geometry(before),b=geometry(current.files)
  const compare=current.index===3 && current.status==='review'
  const pendingSteps=flow.pendingSteps.map(step=>{
    if(!step.reuse)return step
    const field=step.stageId==='mechanical'?'fit':step.stageId==='pcb-simulation'?'copper':null
    const mismatch=compare && field && (!a || !b || a[field]!==b[field])
    return mismatch || !unchanged(root,step)?{...step,reuse:false,reason:mismatch?'PCB 几何发生变化或缺少回读':'成果文件发生变化'}:step
  })
  const reusable=pendingSteps.filter(step=>step.reuse).map(step=>step.title)
  const impact=current.impact && {...current.impact,reusable,
    recheck:[...new Set([...current.impact.recheck,...pendingSteps.filter(step=>step.reason).map(step=>step.title)])]}
  return {...flow,current:{...current,impact},pendingSteps}
}
