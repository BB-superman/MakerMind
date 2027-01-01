import {snapshotCode} from './capture.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'

// Each wire is a flat polyline. Crossings without a junction are allowed.
export function inspectPlan({pins,W}){
  const errors=[]
  const segments=[]
  for(const [net,line] of W){
    if(!net || line.length<4 || line.length%2 || !line.every(Number.isFinite)){
      errors.push(['invalid wire',net,line])
      continue
    }
    for(let i=2;i<line.length;i+=2){
      const [x,y,u,v]=line.slice(i-2,i+2)
      if((x===u)===(y===v))errors.push(['invalid segment',net,x,y,u,v])
      else segments.push({net,x,y,u,v})
    }
  }
  const touches=(x,y,s)=>(x-s.x)*(x-s.u)<=0 && (y-s.y)*(y-s.v)<=0
  for(const [ref,pin,net,x,y] of pins){
    const hits=segments.filter(s=>touches(x,y,s))
    if(net!=='-' && !hits.some(s=>s.net===net))errors.push(['open',ref,pin,net,x,y])
    for(const hit of hits)if(hit.net!==net)errors.push(['pin conflict',ref,pin,net,hit])
  }
  for(const [i,a] of segments.entries()){
    for(let j=i+1;j<segments.length;j++){
      const b=segments[j]
      if(a.net===b.net)continue
      if(touches(a.x,a.y,b)||touches(a.u,a.v,b)||touches(b.x,b.y,a)||touches(b.u,b.v,a))
        errors.push(['junction conflict',a,b])
    }
  }
  return errors
}

// Compile only the initial placement on an empty sheet. The caller keeps
// ownership of the page, baseline and post-write connectivity comparison.
export function initialEdit(plan){
  const errors=inspectPlan(plan)
  if(errors.length)throw Error(JSON.stringify(errors.slice(0,10)))
  const {P,W,G=[],T=[]}=plan
  if(!P.length || !W.length || !plan.pins.length)throw Error('缺少器件、导线或引脚')
  const refs=new Set()
  for(const part of P){
    if(!part.d || refs.has(part.d) || !part.dev?.uuid || !part.dev.libraryUuid ||
       !Number.isFinite(part.x) || !Number.isFinite(part.y))throw Error('器件信息异常 '+part.d)
    refs.add(part.d)
  }
  return `
    const components=eda.sch_PrimitiveComponent
    const wires=eda.sch_PrimitiveWire
    if((await components.getAll()).some(c=>c.getState_Designator()) || (await wires.getAll()).length)
      throw Error('图页已有内容，请回读后局部修改')
    const {P,W,G,T}=${JSON.stringify({P,W,G,T})}
    for(const part of P){
      await guard()
      const item=await components.create(part.dev,part.x,part.y,undefined,part.r??0,false)
      if(!item)throw Error(part.d)
      await guard()
      const props={designator:part.d}
      if(part.name)props.name=part.name
      await components.modify(item.getState_PrimitiveId(),props)
      if(Object.values(part.n).includes('-')){
        for(const pin of await item.getAllPins()){
          if(part.n[pin.getState_PinNumber()]!=='-')continue
          await guard()
          await pin.setState_NoConnected(true).done()
        }
      }
    }
    for(const [net,line] of W){
      await guard()
      if(!await wires.create(line,net))throw Error(net)
    }
    for(const [x,y] of G){
      await guard()
      await components.createNetFlag('Ground','GND',x,y,0,false)
    }
    for(const [x,y,label] of T){
      await guard()
      await eda.sch_PrimitiveText.create(x,y,label)
    }
  `
}

export async function capture(call,page,{draft=false,edit}={}){
  const read=snapshotCode(draft)
  if(edit!==undefined && (!page || typeof edit!=='string' || !edit.trim()))throw Error('请指定图页和修改内容')
  const payload=edit ? {code:`await guard(); await (async()=>{${edit}\n})(); await guard();\n${read}`} : read
  let snapshot
  try {
    snapshot=await call(payload,page)
  } catch(error){
    if(edit || !page || !error.message.includes('后台工程已变化'))throw error
    snapshot=await call({code:snapshotCode(false),recoverSnapshot:true},page)
  }
  const {project,page:id,result}=snapshot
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
