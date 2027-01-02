import {createHash,randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {copyFileSync,readFileSync,existsSync,lstatSync,mkdirSync,writeFileSync,readdirSync,renameSync} from 'node:fs'
import {join,resolve,relative,sep,basename,isAbsolute} from 'node:path'
import {pathToFileURL} from 'node:url'
import {discoverNgspice} from './simulation.mjs'
import {settings} from './engineering-settings.mjs'
import {discoverPlatformio} from './cross-domain.mjs'
import {buildFirmware} from './product-tools.mjs'
import {builtinEntry,startSkill} from './skills.mjs'

const run=promisify(execFile)
const hash=data=>createHash('sha256').update(data).digest('hex')
const json=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const save=(path,value)=>writeFileSync(path,JSON.stringify(value,null,2))
const tools=[resolve(import.meta.dirname,"../../engineering-tools/V04"),resolve(import.meta.dirname,'../../local-data/V04'),resolve(import.meta.dirname,'../../../../../V04')]
  .find(dir=>existsSync(join(dir,'tools')))
function input(folder,file){
  if(typeof file!=='string'||!file||isAbsolute(file)||file.includes(':'))throw Error('请提供项目内的相对路径')
  const parts=file.split(/[\\/]/)
  let path=folder
  for(const part of parts){
    if(!part||part==='.'||part==='..'||/[. ]$/.test(part))throw Error('无效路径')
    path=join(path,part)
    if(lstatSync(path).isSymbolicLink())throw Error('请使用项目内原文件')
  }
  return path
}
async function execute(file,args,cwd,extra={},timeout=240000){
  return run(file,args,{cwd,windowsHide:true,timeout,maxBuffer:16*1024*1024,
    env:{...process.env,PYTHONUTF8:'1',...extra}})
}
function python(env){
  if(!tools)throw Error('缺少 MakerMind 工程工具环境')
  const bundled=join(tools,'tools',env,'python.exe')
  return existsSync(bundled) ? bundled : join(tools,'tools',env,'Scripts','python.exe')
}

function boardModel(schematic,pcb){
  const source=schematic.result?.netlist ?? schematic.netlist ?? schematic
  const netlist=typeof source==='string'?JSON.parse(source):source
  if(!netlist.components||!pcb.Component?.length)throw Error('需要原理图网表及 PCB 回读文件')
  const issues=[],parts=[],nets=new Map()
  const placed=new Map(pcb.Component.map(c=>[c.designator,c]))
  if(placed.size!==pcb.Component.length)throw Error('PCB 有重复位号')
  for(const [id,c] of Object.entries(netlist.components)){
    const props=c.props
    const ref=props.Designator
    if(!ref||['no','false',false].includes(props['Convert to PCB']))continue
    const actual=placed.get(ref)
    placed.delete(ref)
    const code=props['Supplier Part']||''
    if(!actual)issues.push(ref+' 缺少 PCB 器件')
    else {
      if(actual.uniqueId && actual.uniqueId!==id)issues.push(ref+' 器件身份变化')
      if(code && actual.supplierId!==code)issues.push(ref+' 料号不一致')
      if(props.Footprint && ![actual.footprint?.uuid,actual.footprint?.name].includes(props.Footprint))issues.push(ref+' 封装不一致')
    }
    const pins={}
    for(const pin of Object.values(c.pinInfoMap??{})){
      const number=String(pin.number)
      const net=pin.net||''
      pins[number]=net
      if(net){
        if(!nets.has(net))nets.set(net,[])
        nets.get(net).push({ref,number})
      }
      const pads=actual?.pads?.filter(p=>String(p.padNumber)===number)??[]
      if(actual && (net&&!pads.length || pads.some(p=>(p.net||'')!==net)))issues.push(ref+'.'+number+' 网络不一致')
    }
    for(const pad of actual?.pads??[]){
      if(pad.net && !Object.hasOwn(pins,pad.padNumber))issues.push(ref+'.'+pad.padNumber+' 额外连网焊盘')
    }
    parts.push({id,ref,code,mpn:props['Manufacturer Part'],footprintId:props.Footprint,footprint:actual?.footprint?.name,
      datasheet:props.Datasheet,pins,placement:actual&&{x:actual.x,y:actual.y,layer:actual.layer,rotation:actual.rotation}})
  }
  for(const ref of placed.keys())issues.push(ref+' 仅出现在 PCB')
  if(!parts.length||!nets.size)throw Error('网表没有有效器件或网络')
  return {schema:1,unit:'mil',project:netlist.projectId,parts,nets:Object.fromEntries(nets),issues}
}

async function model({read,out}){
  const data=boardModel(json(read('schematic')),json(read('pcb')))
  save(join(out,'工程数据.json'),data)
  const signals=new Map(Object.keys(data.nets).map((name,i)=>[name,'n'+i]))
  const lines=[],body=['module Board:']
  for(const [name,id] of signals)body.push('    signal '+id+'  # '+name.replace(/[\r\n]/g,' '))
  data.parts.forEach(({ref,pins},i)=>{
    lines.push('component Part'+i+':')
    body.push('    u'+i+' = new Part'+i+'  # '+ref.replace(/[\r\n]/g,' '))
    if(!Object.keys(pins).length)lines.push('    pass')
    Object.entries(pins).forEach(([number,net],j)=>{
      lines.push('    pin p'+j+'  # '+number.replace(/[\r\n]/g,' '))
      if(net)body.push('    u'+i+'.p'+j+' ~ '+signals.get(net))
    })
  })
  writeFileSync(join(out,'board.ato'),[...lines,...body,''].join('\n'))
  await execute(python('ato'),['-c',"from atopile.parse import parse_text_as_file; parse_text_as_file(open('board.ato',encoding='utf8').read())"],out)
  return {summary:data.parts.length+' 个器件，'+signals.size+' 个网络，'+data.issues.length+' 处差异',issues:data.issues}
}

const titles={model:'原理图与电路板核对',components:'器件资料与报价',power:'电池续航预算',firmware:'固件编译',
  mechanical:'装配检查',routing:'走线与铜层检查',models:'仿真模型匹配',render:'外观预览',slice:'打印件切片',review:'整机审查'}
const operations={
  model:['engine',model],components:['components',components],power:['simulation',power],
  firmware:['firmware',firmware],mechanical:['mechanical',mechanical],routing:['pcb',routing],
  models:['simulation',models],render:['render',render],slice:['mechanical',slice],review:['review',review]
}
export async function engineering(folder,action,options={}){
  if(!Object.hasOwn(operations,action))throw Error('未知工程操作')
  if(lstatSync(folder).isSymbolicLink())throw Error('工程目录异常')
  const docs=input(folder,'文档')
  const publication=action==='render' && options.publication
  const root=join(docs,publication?'整机交付':'工程核验')
  if(!existsSync(root))mkdirSync(root,{recursive:true})
  if(!lstatSync(root).isDirectory())throw Error('请核对文档目录')
  const out=join(root,(publication?'产品资料':titles[action])+'-'+new Date().toISOString().slice(0,16).replace(/[:T]/g,'-')+'-'+randomUUID().slice(0,6))
  mkdirSync(out)
  const [skill,handler]=operations[action]
  const finish=startSkill(skill,titles[action])
  const inputs={}
  function read(key,index){
    const name=index===undefined?options[key]:options[key][index]
    return track(name)
  }
  function track(name){
    const file=input(folder,name)
    inputs[name]=hash(readFileSync(file))
    return file
  }
  try{
    const result=await handler({folder,read,out,options,track})
    for(const [path,digest] of Object.entries(inputs)){
      if(hash(readFileSync(input(folder,path)))!==digest)throw Error('执行时输入文件发生变化，请重新核验')
    }
    const outputs={}
    for(const file of readdirSync(out,{recursive:true})){
      const path=join(out,file)
      if(lstatSync(path).isFile())outputs[file]=hash(readFileSync(path))
    }
    const project=json(input(folder,'工程.json')).id
    if(!project)throw Error('缺少工程标识')
    const record={action,project,inputs,outputs,options,at:new Date().toISOString(),...result}
    save(join(out,'result.json'),record)
    writeFileSync(join(out,'报告.md'),'# '+titles[action]+'\n\n'+result.summary+'\n\n'+(result.records??[]).map(r=>'## '+r.title+'\n\n'+r.summary+'\n\n').join('')+(result.issues??[]).map(s=>'- '+s).join('\n'))
    finish(result.summary,'已归档本次核验','partial')
    return {...record,dir:relative(folder,out)}
  }catch(error){
    finish('执行中断','待重新核对')
    writeFileSync(join(out,'错误.txt'),String(error.message).slice(-1600))
    throw error
  }
}
export function publicationReport(folder,token){
  const root='文档/整机交付'
  const project=json(input(folder,'工程.json')).id
  const records=[]
  for(const entry of readdirSync(input(folder,root),{withFileTypes:true})){
    if(!entry.isDirectory() || !entry.name.startsWith('产品资料-'))continue
    const dir=root+'/'+entry.name
    if(!existsSync(join(folder,dir,'result.json')))continue
    const record=json(input(folder,dir+'/result.json'))
    if(token && record.action==='render' && record.publication && record.project===project && record.options?.token===token)
      records.push({dir,record})
  }
  const latest=records.sort((a,b)=>b.record.at.localeCompare(a.record.at))[0]
  if(!latest)throw Error('请先为本轮整机交付生成产品资料')
  const {dir,record}=latest
  const files=['整机.png','正面.png','背面.png','产品说明书.md','产品说明书.pdf','宣发海报.png','产品资料.zip','海报预览.png','说明书预览.png',
    '爆炸视图.png','爆炸预览.png','装配动画.mp4','产品宣传片.mp4']
  for(const name of ['整机工程.zip','素材索引.json','PCB.png']){
    if((record.options.items && name!=='PCB.png') || record.outputs[name])files.push(name)
  }
  if(!record.inputs[record.options.step])throw Error('缺少装配模型记录')
  for(const [file,digest] of Object.entries(record.inputs)){
    if(hash(readFileSync(input(folder,file)))!==digest)throw Error('产品输入已更新，请重新渲染')
  }
  for(const name of files){
    const data=readFileSync(input(folder,dir+'/'+name))
    if(!data.length || hash(data)!==record.outputs[name])throw Error('请重新生成 '+name)
  }
  const images=['海报预览.png','爆炸预览.png','正面.png','背面.png'].map(name=>
    'data:image/png;base64,'+readFileSync(input(folder,dir+'/'+name)).toString('base64'))
  const manual=readFileSync(input(folder,dir+'/产品说明书.md'),'utf8').replace(/^!\[.*?\]\(.+?\)$/gm,'')
  return {images,detail:manual+'\n\n资料目录　'+dir,dir,files,deliveryToken:token}
}

export function engineeringHint(folder,title,skipped=[],token){
  const scope=skipped.length?',skipped:'+JSON.stringify(skipped):''
  if(!folder)return ''
  const guide={
    '需求分析':'components({pcb,units}) 按实际料号查资料；power({states,capacityMah,usable,days}) 按工作周期估算续航。',
    '电路设计':'components({pcb,units}) 可复核已有板器件。models({pcb,library}) 按料号匹配模型。',
    '原理图仿真':'models({pcb,library}) 按料号匹配 SPICE 文件，复核引脚后仿真。',
    'PCB 设计':'model({schematic,pcb}) 检查原理图与 PCB 对应。routing({pcb,layers,optimization}) 复核并生成精修候选。optimization 包含 groups、holes、window、min、keepouts、protectedNets，按实际板内范围填写。',
    'PCB 仿真':'routing({pcb,layers}) 复核铜层与回流风险，模型超出适用范围时停止外推。',
    '固件开发':'firmware({environment}) 构建并校验。用户明确要求实机时指定 port、baud、expect；仅明确授权烧录才传 upload:true。power({states,capacityMah,usable,days}) 估算续航。',
    '结构设计':'mechanical({step,connector}) 检查装配与接口尺寸。render({step}) 生成视图。slice({files,supportedFiles}) 切片打印件，supportedFiles 可选，列出需要支撑和 4 mm 裙边的文件。',
    '综合验证':'review({records'+scope+'}) 逐个回读本轮 result.json 并校验输入输出。将报告写入文档/综合验证.md，以“综合验证成果｜”开头汇报。',
    '整机交付':'重做单项时使用 render 的 items 和 materials，读取内置渲染技能中的素材索引约定。review({records'+scope+'}) 汇总本版本已核验成果。调用 render({step,token:'+JSON.stringify(token)+',publication:{name,edition,headline,subhead,features,sections,layers}})，step 传机械层整机装配 STEP。features 为三组 [卖点,短说明]，sections 至少三组 [页标题,[[小标题,操作正文],...]]，每组一页。layers 从上到下按装配分组，每项 {label,detail,parts:[STEP叶零件名]}，逐个覆盖全部零件。核对爆炸图和两段视频。按已实现功能写首次使用、操作、维护和排障。可选 screen 传固件截图相对路径，display 传 {crop:[左,上,右,下],plane:[中心X,中心Y,Z,宽,高]}，仅适用于水平朝上的屏幕。回看图片和说明书，产品资料.zip 随工程包交付。缺整机模型时说明缺项。完成后以“整机交付成果｜”开头简述。'
  }[title]
  if(!guide)return ''
  return '工程默认配置 '+JSON.stringify(settings())+'。本阶段按需使用 Node ESM import {engineering} from '+JSON.stringify(import.meta.url)+'。调用 await engineering('+JSON.stringify(folder)+',操作名字符串,参数对象)。文件传工程内相对路径；先读取模块参数约定，结果存文档/工程核验。'+guide
}

async function components({read,options,out}){
  const parts=json(read('pcb')).Component.filter(c=>c.addIntoBom!==false)
  const expected=new Map()
  const rows=[],issues=[]
  for(const part of parts){
    const code=part.supplierId
    if(!/^C\d+$/.test(code)){issues.push(part.designator+' 无商城料号');continue}
    rows.push(code+':1')
    expected.set(code,{mpn:part.manufacturerId,package:part.otherProperty?.['Supplier Footprint']})
  }
  const {quoteBom}=await import(pathToFileURL(join(builtinEntry('components'),'scripts','quote.mjs')).href)
  const quote=await quoteBom(options.units??settings().units,rows,expected)
  save(join(out,'商城报价.json'),quote)
  if(quote.blocked)issues.push(quote.blocked)
  for(const p of quote.parts)if(p.missing && p.missing!==quote.blocked)issues.push(p.code+' '+p.missing)
  const codes=options.codes??[...expected.keys()]
  if(!codes.length||codes.some(code=>!expected.has(code)))throw Error('请指定本板已有料号')
  const queue=[...new Set(codes)]
  async function collect(){
    while(queue.length){
      const code=queue.shift()
      const dir=join(out,code)
      mkdirSync(dir)
      for(let attempt=0;attempt<2;attempt++){
        try{
          const result=await execute(python('elec'),
            ['-m','easyeda2kicad','--lcsc_id',code,'--full','--overwrite','--output',join(dir,'part')],dir)
          writeFileSync(join(dir,'查询记录.txt'),result.stdout+result.stderr)
          if(!existsSync(join(dir,'part.kicad_sym')))throw Error('缺少符号')
          break
        }catch(error){
          if(attempt===1){
            issues.push(code+' 器件资料未完整取得')
            writeFileSync(join(dir,'错误.txt'),error.stderr||error.message)
          }
        }
      }
    }
  }
  await Promise.all([collect(),collect(),collect()])
  const files=readdirSync(out,{recursive:true})
  const models=files.filter(name=>/\.step$/i.test(name))
  const footprints=files.filter(name=>name.endsWith('.kicad_mod'))
  const index=[]
  for(const file of footprints){
    const {stdout}=await execute(python('elec'),['-c',
      "from sexp_parser import parseSexp;import sys,json;x=parseSexp(open(sys.argv[1],encoding='utf8').read());print(json.dumps([str(i[2]).strip(chr(34)) for i in x if isinstance(i,list) and i[1]=='pad']))",file],
      out,{PYTHONPATH:join(tools,'repos/kicadStepUpMod/fcad_parser')})
    const pins=JSON.parse(stdout)
    const part=parts.find(p=>p.supplierId===file.split(sep)[0] && p.footprint?.name===basename(file,'.kicad_mod'))
    const missing=part?.pads?.filter(p=>p.net&&!pins.includes(String(p.padNumber))).map(p=>p.padNumber)
    if(!part||missing?.length)issues.push(file+' 需复核封装及焊盘')
    index.push({file,code:part?.supplierId,pins,missing})
  }
  save(join(out,'封装引脚.json'),index)
  if(models.length<codes.length)issues.push('有器件缺少独立 STEP，需核对共享模型')
  return {summary:'核价 '+quote.coverage+'，取回 '+footprints.length+' 个封装、'+models.length+' 个 STEP',issues,models}
}

function positive(value){
  if(!Number.isFinite(value)||value<=0)throw Error('参数应为正数')
  return value
}
async function power({options,out}){
  const {capacityMah,usable,days,states}=options
  if(positive(usable)>1||!states?.length)throw Error('需给出电池可用比例和各状态的电池侧电流')
  let duration=0,charge=0
  for(const state of states){
    duration+=positive(state.seconds)
    if(!Number.isFinite(state.ma)||state.ma<0)throw Error('电池电流无效')
    charge+=state.seconds*state.ma
  }
  const average=positive(charge)/duration
  const predicted=positive(capacityMah)*usable/average/24
  const required=average*positive(days)*24/usable
  const {stdout}=await execute(python('elec'),['-c',String.raw`import sys,json,time
from ppk2_api.ppk2_api import PPK2_API
ports=PPK2_API.list_devices()
result={'ports':ports}
if sys.argv[1]:
    if sys.argv[1] not in ports: raise ValueError('未连接指定 PPK2')
    device=PPK2_API(sys.argv[1])
    device.get_modifiers()
    device.use_ampere_meter()
    device.start_measuring()
    values=[]
    try:
        end=time.monotonic()+float(sys.argv[2])
        while time.monotonic()<end:
            data=device.get_data()
            if data: values.extend(device.get_samples(data)[0])
            time.sleep(.005)
    finally: device.stop_measuring()
    if not values: raise ValueError('缺少采样')
    result.update(samples=len(values),meanUA=sum(values)/len(values),peakUA=max(values))
print(json.dumps(result))`,options.port||'',String(Math.min(60,positive(options.sampleSeconds??5)))],out)
  const measurement=JSON.parse(stdout.trim().split('\n').at(-1))
  save(join(out,'续航预算.json'),{...options,average,predicted,required,measurement})
  return {summary:'估算 '+predicted.toFixed(1)+' 天，目标需要 '+Math.ceil(required)+' mAh',
    issues:predicted<days?['续航未达标']:[],measurement}
}

async function firmware({options,folder,out,track}){
  const dir=input(folder,'固件')
  for(const name of readdirSync(dir,{recursive:true})){
    const path=input(folder,'固件/'+name)
    if(lstatSync(path).isFile() && /\.(ini|h|c|cpp|hpp|ino|s|json)$/i.test(name))track('固件/'+name)
  }
  const files=await buildFirmware(folder,options.environment)
  const {stdout}=await execute(python('elec'),['-c',`from pytest_embedded.app import App
from elftools.elf.elffile import ELFFile
import serial.tools.list_ports,json,sys,pathlib
app=App(app_path=sys.argv[1],build_dir=sys.argv[1])
with open(pathlib.Path(app.binary_path)/'firmware.elf','rb') as f:
    elf=ELFFile(f)
    print(json.dumps(dict(arch=elf.get_machine_arch(),entry=elf.header.e_entry,ports=[p.device for p in serial.tools.list_ports.comports()])))`,join(folder,'固件')],out)
  const result=JSON.parse(stdout.trim())
  for(const file of files)track('固件/'+file)
  const artifacts=Object.fromEntries(files.map(file=>[file,hash(readFileSync(join(folder,'固件',file)))]))
  if(options.port){
    if(!result.ports.includes(options.port))throw Error('未连接指定开发板')
    if(options.upload===true){
      const pio=discoverPlatformio()
      await execute(pio.path,[...(pio.args ?? []),'run','-e',options.environment,'-t','upload','--upload-port',options.port],dir,pio.env)
      result.uploaded=true
    }
    await execute(python('elec'),['-c',String.raw`from pytest_embedded_serial.serial import Serial
import queue,sys,time
q=queue.Queue()
port=Serial(msg_queue=q,port=sys.argv[1],baud=int(sys.argv[2]))
try:
    time.sleep(5)
finally:
    port.close()
with open('serial.log','wb') as log:
    while not q.empty():
        buf=q.get()
        log.write(buf if isinstance(buf,bytes) else str(buf).encode())`,options.port,String(positive(options.baud??115200))],out)
    const log=readFileSync(join(out,'serial.log'),'utf8')
    if(!log.trim() || (options.expect&&!log.includes(options.expect)))throw Error('串口未读到目标输出')
    result.serialBytes=Buffer.byteLength(log)
  }
  save(join(out,'构建信息.json'),{result,artifacts})
  return {summary:'PlatformIO 编译成功，'+result.arch+'，串口 '+result.ports.length+' 个',artifacts,uploaded:result.uploaded,serialBytes:result.serialBytes}
}

async function mechanical({read,options,out}){
  const args=[join(import.meta.dirname,'assembly-review.py'),read('step'),'check']
  if(options.connector)args.push(read('connector'))
  await execute(python('cad'),args,out)
  const report=json(join(out,'检查.json'))
  const dimensions=([min,max])=>max.map((value,i)=>Number((value-min[i]).toFixed(3)))
  const size=dimensions(report.bounds)
  const issues=report.collisions.map(c=>{
    const volume=c.volume>0 && c.volume<0.001 ? c.volume.toPrecision(3) : c.volume.toFixed(3)
    return '干涉 '+c.parts.join(' / ')+'，'+volume+' mm³'
  })
  if(report.connector){
    report.connectorSize=dimensions(report.connector)
    if(options.envelope){
      if(options.envelope.length!==3)throw Error('请提供相同安装方向的三轴包络')
      report.connectorSize.forEach((s,i)=>{
        if(s>positive(options.envelope[i])+0.01)issues.push('接口第 '+(i+1)+' 轴超出预留尺寸')
      })
    }else issues.push('接口模型需对齐装配坐标后检查开孔')
  }
  if(options.boardSize){
    const [x,y,z]=options.boardSize.map(positive)
    if(!z)throw Error('缺少板厚')
    const scad=join(tools,'tools/openscad-2021.01/openscad.com')
    const source=join(tools,'repos/YAPP_Box/YAPP_Template_v3.scad')
    const bosl=readdirSync(join(tools,'tools')).find(name=>name.startsWith('BOSL2-'))
    const library=join(tools,'tools',bosl)
    writeFileSync(join(out,'接口避让.scad'),'include <std.scad>\ncuboid(['+
      (report.connectorSize??[x,y,z]).map(n=>n+0.4).join(',')+'], rounding=0.15, $fn=32);')
    const result=await execute(scad,['-o','接口避让.stl','接口避让.scad'],out,{OPENSCADPATH:library})
    if(/ERROR|unknown module|Can't open include/i.test(result.stderr))throw Error(result.stderr.slice(-480))
    await execute(scad,['-o','结构预研.csg','-D','pcbLength='+x,'-D','pcbWidth='+y,
      '-D','pcbThickness='+z,source],out)
  }
  save(join(out,'装配尺寸.json'),report)
  return {summary:report.count+' 个实体，'+size.join(' × ')+' mm，干涉 '+report.collisions.length+' 处',issues}
}

const materialFiles={
  photos:['整机.png','正面.png','背面.png'],
  poster:['宣发海报.png','海报预览.png'],
  guide:['产品说明书.pdf','产品说明书.md','说明书预览.png'],
  exploded:['爆炸视图.png','爆炸预览.png'],
  assembly:['装配动画.mp4'],movie:['产品宣传片.mp4'],pcb:['PCB.png'],bundle:[]
}

async function publishItems({folder,options,track,out},studio,script){
  const scripts=join(builtinEntry('render'),'scripts')
  const selected=new Set(options.items)
  if(!selected.size || [...selected].some(key=>!Object.hasOwn(materialFiles,key)))throw Error('请选择交付项目')
  const deck=options.publication.profile==='makerdeck-m5'
  const source=options.materials
  if(deck && selected.has('photos'))selected.add('movie')
  const index=json(track(source+'/素材索引.json'))
  if(!index.inputs[options.step])throw Error('请选择素材索引对应的整机装配')
  if(deck && !selected.has('pcb') && !index.files['PCB.png'])throw Error('缺少主板照片')
  if(index.name!==options.publication.name || index.edition!==options.publication.edition)throw Error('请核对产品和版本')
  for(const [key,digest] of Object.entries(index.inputs)){
    if(hash(readFileSync(track(key)))!==digest)throw Error('素材输入已变化，请重新核对 '+key)
  }
  function reuse(name){
    const file=track(source+'/'+name)
    if(hash(readFileSync(file))!==index.files[name])throw Error('素材版本已变化 '+name)
    const target=join(out,name)
    mkdirSync(resolve(target,'..'),{recursive:true})
    copyFileSync(file,target)
  }
  for(const [key,files] of Object.entries(materialFiles)){
    if(key==='pcb' && !index.files['PCB.png'])continue
    if(!selected.has(key))for(const file of files)reuse(file)
  }
  if(!selected.has('guide')){
    for(const file of Object.keys(index.files))if(/^插图[/]\d+\.png$/.test(file))reuse(file)
  }
  if(selected.has('pcb')){
    const {renderBoard}=await import(pathToFileURL(join(scripts,'render.mjs')).href)
    if(!index.inputs[options.boardStep] || !index.inputs[options.gerber])throw Error('请先登记同版主板 STEP 和制板文件')
    const board=await renderBoard(folder,track(options.boardStep),{quality:'ultra',gerber:track(options.gerber)})
    copyFileSync(join(board.out,'actual.png'),join(out,'PCB.png'))
  }
  const recipe=[...selected].filter(key=>['photos','poster','guide','exploded','assembly','movie'].includes(key) &&
    !(deck && ['guide','movie'].includes(key)))
  if(recipe.some(key=>key!=='poster'))await execute(studio,[join(scripts,'studio.py'),...recipe],out,{},3600000)
  if(recipe.length)await execute(python('cad'),[script,...recipe],out,{},900000)
  if(deck){
    for(const key of ['events.txt','face.png','interior.png',...Array.from({length:6},(_,i)=>'Key'+i+'.png'),
      ...Array.from({length:3},(_,i)=>'oled'+i+'.raw'),...Array.from({length:4},(_,i)=>'Cu'+i+'.png')])reuse(key)
    copyFileSync(track('固件/tools/预设.txt'),join(out,'预设.txt'))
    if(selected.has('guide'))await execute(python('cad'),[join(scripts,'deck_guide.py')],out)
    if(selected.has('movie'))await execute(python('cad'),[join(scripts,'deck_movie.py')],out,{},900000)
  }
  await execute(python('cad'),[join(scripts,'delivery.py'),folder],out,{},900000)
  writeMaterialIndex(out,index)
  return {publication:true,summary:'已更新所选资料并核验产品资料与整机工程包。'}
}

function writeMaterialIndex(out,index){
  const files={}
  for(const file of readdirSync(out,{recursive:true})){
    const path=join(out,file)
    if(lstatSync(path).isFile() && !file.endsWith('.zip'))files[file.replaceAll('\\','/')]=hash(readFileSync(path))
  }
  save(join(out,'素材索引.json'),{...index,files})
}

async function render(context){
  const {read,out,options}=context
  const publication=options.publication
  const args=[join(import.meta.dirname,'assembly-review.py'),read('step'),publication?'product':'render',
    JSON.stringify(publication?[]:options.hidden??[])]
  if(publication){
    if(!options.token || !/^机械[\\/].+\.st(?:ep|p)$/i.test(options.step))throw Error('请选择本轮整机 STEP 和交付版本')
    if(options.screen)args.push(JSON.stringify({...options.display,file:read('screen')}))
    save(join(out,'内容.json'),publication)
  }
  await execute(python('cad'),args,out)
  if(publication){
    const script=join(builtinEntry('render'),'scripts','publication.py')
    const studio=[process.env.MAKERMIND_ATLAS,resolve(tools,'../Atlas-Render'),resolve(import.meta.dirname,'../../../../../Atlas-Render')]
      .filter(Boolean).map(root=>join(root,'.atlas','studio','Scripts','python.exe')).find(path=>existsSync(path))
    if(!studio)throw Error('请安装 Atlas Render 的 Blender Studio 环境并设置 MAKERMIND_ATLAS')
    if(options.items)return publishItems(context,studio,script)
    if(Boolean(options.boardStep)!==Boolean(options.gerber))throw Error('请同时提供主板 STEP 和制板文件')
    await execute(studio,[join(builtinEntry('render'),'scripts','studio.py')],out,{},3600000)
    await execute(python('cad'),[script],out,{},900000)
    const inputs={}
    for(const key of ['step','screen','boardStep','gerber']){
      if(options[key])inputs[options[key]]=hash(readFileSync(read(key)))
    }
    if(options.boardStep && options.gerber){
      const {renderBoard}=await import(pathToFileURL(join(builtinEntry('render'),'scripts','render.mjs')).href)
      const board=await renderBoard(folder,read('boardStep'),{quality:'ultra',gerber:read('gerber')})
      copyFileSync(join(board.out,'actual.png'),join(out,'PCB.png'))
    }
    await execute(python('cad'),[join(builtinEntry('render'),'scripts','delivery.py'),context.folder],out,{},900000)
    writeMaterialIndex(out,{name:publication.name,edition:publication.edition,inputs})
    return {summary:'已生成整机主图、正背视图、爆炸视图、装配动画、产品宣传片、产品说明书和宣发海报。',publication:true}
  }
  for(const file of ['正面.png','背面.png']){
    if(readFileSync(join(out,file)).readUInt32BE(16)!==1200)throw Error('视图输出异常')
  }
  return {summary:'生成装配体正反两面 1200 × 800 几何预览'}
}

async function slice({options,read,out}){
  const config=settings()
  const slicer=join(tools,'tools/PrusaSlicer-2.9.8/prusa-slicer-console.exe')
  if(!Array.isArray(options.files)||!options.files.length)throw Error('请选择打印件')
  const results=[],issues=[]
  for(const [i,name] of options.files.entries()){
    const file=read('files',i)
    if(!/\.stl$/i.test(file))throw Error('请选择 STL 文件')
    const dest=join(out,i+'-'+basename(file)+'.gcode')
    const supports=options.supportedFiles?.includes(name) ? ['--support-material','--brim-width','4'] : []
    const {stdout,stderr}=await execute(slicer,[...supports,'--export-gcode','--layer-height',String(config.layer),
      '--nozzle-diameter',String(config.nozzle),'--fill-density',config.infill+'%','--output',dest,file],out)
    writeFileSync(dest+'.log',stdout+stderr)
    const text=readFileSync(dest,'utf8')
    const layers=text.match(/^;LAYER_CHANGE/gm)?.length??0
    const filament=Number(text.match(/; filament used \[mm\] = ([\d.]+)/)?.[1])
    const time=text.match(/; estimated printing time .*? = (.+)/)?.[1]
    if(!layers||!(filament>0)||!/^G1 .*E\d/m.test(text))throw Error('切片缺少有效挤出 '+name)
    const warnings=(stdout+stderr).split(/\r?\n/).filter(s=>/warning|error|needs supports|floating/i.test(s))
    if(warnings.length)issues.push(basename(name)+' '+warnings.join(' '))
    results.push({name,layers,filament,time,supports:supports.length>0})
  }
  save(join(out,'切片参数.json'),{config,results})
  return {summary:results.length+' 件切片成功，预计耗材 '+(results.reduce((s,r)=>s+r.filament,0)/1000).toFixed(2)+' m',results,issues}
}

// Call only on a new board or a working copy. Read the host's actual copper table after every change.
export async function copperStack(layerApi,count){
  const original=await layerApi.getTheNumberOfCopperLayers()
  if(![2,4,6,8,10,12,14,16].includes(count)||count<original)throw Error('请核对目标叠层，禁止自动减少铜层')
  if(count!==original&&!await layerApi.setTheNumberOfCopperLayers(count))throw Error('编辑器拒绝修改叠层')
  const actual=await layerApi.getTheNumberOfCopperLayers()
  const layers=(await layerApi.getAllLayers()).filter(l=>l.layerStatus!==0&&['SIGNAL','PLANE'].includes(l.type))
  if(actual!==count||layers.length!==actual)throw Error('铜层回读与设计不一致，请检查工作副本')
  return {original,count:actual,layers}
}

export async function reviewRoutingGeometry(pcb){
  const {reviewPaths}=await import(pathToFileURL(join(builtinEntry('pcb'),'scripts','path-review.mjs')).href)
  const report=reviewPaths({...pcb,Via:pcb.Via??[]})
  const notes=[]
  if(!report.segments || report.padContext!=='available' || !Array.isArray(pcb.Via)){
    notes.push('请补齐铜线、焊盘和过孔回读，再判断局部转折。')
  }else{
    const turns=report.findings.filter(f=>['shortZigzag','shortTurn'].includes(f.type))
    if(turns.length)notes.push('建议复核 '+turns.length+' 处局部短折线，优先查看 '+[...new Set(turns.map(f=>f.net))].slice(0,4).join('、')+'。')
  }
  for(const f of report.findings.filter(f=>f.type==='detour')){
    notes.push(f.net+' 走线为直线距离的 '+f.ratio.toFixed(2)+' 倍，检查能否缩短。')
  }
  const changes=report.rows.filter(r=>r.role!=='ground' && r.vias>=2).sort((a,b)=>b.vias-a.vias)
  const details=changes.slice(0,5).map(r=>r.net+' '+r.vias+' 个过孔')
  if(details.length)details.unshift('换层复核')
  details.unshift('局部转折和绕行按顶层、底层铜线复核。')
  for(const f of report.findings){
    if(f.type==='shortTurn'||f.type==='shortZigzag'){
      if(report.padContext==='available')details.push(f.net+' 第 '+f.layer+' 层 '+f.atMil.join(',')+' mil，'+f.lengthMm+' mm')
    }else if(f.type==='referenceReview')details.push(f.net+' 下方有 '+f.under+'，请核对参考层。')
    else if(f.type==='duplicate'||f.type==='zero')notes.push(f.net+' 存在重复或零长线段。')
  }
  return {report,notes,details}
}

async function routing({read,options,out}){
  const pcb=json(read('pcb'))
  const lines=pcb.Line?.filter(line=>line.net)
  if(!lines?.length)throw Error('缺少走线数据')
  const {calcTraceWidth,calcImpedance}=await import(pathToFileURL(join(tools,'tools/calculators.mjs')).href)
  const layers=new Set([...lines,...(pcb.Pour??[])].map(line=>line.layer))
  const issues=[],traces={},checks=[]
  for(const line of lines){
    const name=line.net
    const trace=traces[name]??={length:0,minWidth:Infinity,vias:0}
    trace.length+=Math.hypot(line.endX-line.startX,line.endY-line.startY)*0.0254
    trace.minWidth=Math.min(trace.minWidth,positive(line.lineWidth))
  }
  for(const via of pcb.Via??[])if(traces[via.net])traces[via.net].vias++
  if(options.layers!==layers.size)issues.push('可见铜层与目标不一致，需从编辑器核查叠层')
  for(const rail of options.rails??[]){
    if(!traces[rail.net]){issues.push(rail.net+' 无可核对走线');continue}
    const {minWidth}=calcTraceWidth({layer:rail.layer??'external',current:positive(rail.amps),
      thickness:positive(rail.copperUm)/25.4,tempRise:positive(rail.rise)})
    checks.push({net:rail.net,minWidthMil:minWidth,actualMil:traces[rail.net].minWidth})
    if(minWidth>traces[rail.net].minWidth)issues.push(rail.net+' 线宽需核对')
  }
  for(const pair of options.pairs??[]){
    const [a,b]=pair.nets.map(name=>traces[name])
    if(!a||!b){issues.push('差分网络缺失');continue}
    const diff=Math.abs(a.length-b.length)
    const result={nets:pair.nets,lengthDifferenceMm:diff}
    if(pair.toleranceMm!=null&&diff>positive(pair.toleranceMm))issues.push(pair.nets.join('/')+' 长度差超出指定范围')
    if(pair.spacingMil)result.estimateOhm=calcImpedance({type:'diff_microstrip',width:a.minWidth,
      height:positive(pair.heightMil),spacing:positive(pair.spacingMil),er:positive(pair.er),
      thickness:positive(pair.copperUm)/25.4}).impedance
    checks.push(result)
  }
  if(options.dsn){
    const router=join(tools,'../freerouting-265d36/freerouting-cli.exe')
    copyFileSync(read('dsn'),join(out,'input.dsn'))
    const {stdout,stderr}=await execute(router,['--usage_and_diagnostic_data.disable_analytics=true',
      '--router.max_threads=2','--router.autorouter.max_passes=5','--router.optimizer.enabled=false',
      '-l','en','-de','input.dsn','-do','candidate.ses'],out)
    writeFileSync(join(out,'布线日志.txt'),stdout+stderr)
    if(!/\(session\s/i.test(readFileSync(join(out,'candidate.ses'),'utf8')))throw Error('未生成有效候选')
    const status=(stdout+stderr).match(/final score:.*?\((\d+) unrouted and (\d+) violations\)/i)
    if(!status)issues.push('候选统计未回读，需检查布线日志')
    else{
      const unrouted=Number(status[1]),violations=Number(status[2])
      checks.push({unrouted,violations})
      if(unrouted||violations)issues.push('候选有 '+unrouted+' 处未连、'+violations+' 项违规，保留原走线')
      else issues.push('候选需在副本回导并通过原生 DRC')
    }
  }
  const {report,notes,details}=await reviewRoutingGeometry(pcb)
  if(options.optimization){
    const script=name=>pathToFileURL(join(builtinEntry('pcb'),'scripts',name+'.mjs')).href
    const {fromSnapshot}=await import(script('trial-placement'))
    const {optimizeRoutes}=await import(script('optimize-routes'))
    const candidate=optimizeRoutes(fromSnapshot(pcb,{body:[]}),options.optimization)
    save(join(out,'走线精修候选.json'),candidate)
    details.push('离线精修 '+candidate.changes.length+' 处，短折疑点 '+candidate.before.turns+' → '+candidate.after.turns+'。写入前核对候选及原始接点。')
  }
  issues.push(...notes)
  save(join(out,'走线检查.json'),{layers:[...layers],traces,checks,paths:report})
  return {summary:layers.size+' 个已用铜层，'+lines.length+' 段连线，'+checks.length+' 项电气估算',issues,checks,records:[{title:'走线几何复核',summary:details.join('\n\n')}]}
}

async function models({read,options,out,track}){
  const pcb=json(read('pcb'))
  const index=options.library?json(read('library')):[]
  const rows=[],passives=[]
  const prefixes={p:1e-12,n:1e-9,u:1e-6,'µ':1e-6,m:1e-3,'':1,k:1e3,K:1e3,M:1e6}
  for(const p of pcb.Component.filter(c=>c.supplierId)){
    const matches=index.filter(m=>m.code===p.supplierId && m.mpn===p.manufacturerId)
    let status='待补模型'
    if(matches.length===1){
      const m=matches[0]
      const file=track(m.file)
      const text=readFileSync(file,'utf8')
      const definition=text.split(/\r?\n/).find(line=>/^\s*\.subckt\s/i.test(line)&&line.trim().split(/\s+/)[1]===m.name)
      if(definition && hash(readFileSync(file))===m.sha256 && m.source && m.pins?.length===definition.trim().split(/\s+/).length-2 &&
         m.pins.every(num=>p.pads.some(pad=>String(pad.padNumber)===String(num))))status='模型及引脚已匹配'
      else status='核对模型来源、文件或引脚'
    }else if(matches.length>1)status='多个模型待选择'
    else if(p.pads?.length===2){
      const value=String(p.otherProperty?.Value??'').trim().match(/^(\d+(?:\.\d+)?)\s*([pnuµmkKM]?)(Ω|F)$/)
      if(value && Number(value[1])>0){
        const kind=value[3]==='F'?'C':'R'
        const si=Number(value[1])*prefixes[value[2]]
        const i=passives.length
        const resistance=kind==='R'?si:1000
        const capacitance=kind==='C'?si:1e-6
        passives.push({ref:p.designator,kind,si,resistance,capacitance,i})
        status='标称参数模型'
      }
    }
    rows.push({ref:p.designator,code:p.supplierId,mpn:p.manufacturerId,status})
  }
  if(passives.length){
    const engine=discoverNgspice()
    if(!engine.available)throw Error('缺少 ngspice')
    const lines=['Passive RC unit-step at t = RC', 'V1 in 0 DC 1']
    for(const {i,resistance,capacitance} of passives){
      lines.push('R'+i+' in n'+i+' '+resistance,'C'+i+' n'+i+' 0 '+capacitance+' ic=0')
    }
    const times=passives.map(p=>p.resistance*p.capacitance)
    const ratio=Math.max(...times)/Math.min(...times)
    if(ratio>50000)throw Error('时间常数跨度过大，请按工作条件分组')
    lines.push('.tran '+Math.min(...times)/50+' '+Math.max(...times)*1.1+' uic')
    times.forEach((t,i)=>lines.push('.meas tran check'+i+' find v(n'+i+') at='+t))
    lines.push('.end')
    writeFileSync(join(out,'passives.cir'),lines.join('\n'))
    await execute(engine.path,['-b','-o','solve.log','passives.cir'],out)
    const text=readFileSync(join(out,'solve.log'),'utf8')
    for(const part of passives){
      const result=text.match(new RegExp('^check'+part.i+'\\s*=\\s*(\\S+)','mi'))
      if(!result||!(Math.abs(Number(result[1])-(1-Math.exp(-1)))<0.005))throw Error('参数模型复算异常 '+part.ref)
      part.voltage=Number(result[1])
    }
    save(join(out,'标称参数复算.json'),passives)
  }
  save(join(out,'器件模型索引.json'),rows)
  return {summary:rows.length+' 个器件，'+passives.length+' 个标称模型已复算，'+rows.filter(row=>row.status==='模型及引脚已匹配').length+' 个精确模型',
    issues:rows.filter(r=>!['模型及引脚已匹配','标称参数模型'].includes(r.status)).map(r=>r.ref+' '+r.status)}
}

async function review({options,read,folder,out}){
  const issues=[],records=[]
  const boards=new Set()
  const excluded=new Set()
  const skipped=options.skipped??[]
  for(const title of skipped){
    const actions={'原理图仿真':['models'],'PCB 仿真':[],'结构设计':['mechanical','render','slice'],'固件开发':['firmware']}[title]
    if(!Array.isArray(actions))throw Error('无效的跳过阶段')
    for(const action of actions)excluded.add(action)
  }
  if(!options.records?.length)throw Error('请选择本轮核验记录')
  for(const [i,path] of options.records.entries()){
    const record=json(read('records',i))
    if(record.project!==json(input(folder,'工程.json')).id || !record.inputs||!record.outputs||record.action==='review')throw Error('无效核验记录')
    const base=path.split(/[\\/]/).slice(0,-1).join('/')
    if(!Object.hasOwn(titles,record.action))throw Error('未知工程记录')
    if(excluded.has(record.action))continue
    if(record.options?.pcb)boards.add(record.inputs[record.options.pcb])
    if(record.action==='power' && !record.measurement?.samples)issues.push('续航依据工作周期估算，待实测')
    if(record.action==='firmware' && !record.uploaded)issues.push('尚未记录固件烧录验证')
    const entries={...record.inputs}
    for(const [key,digest] of Object.entries(record.outputs))entries[base+'/'+key]=digest
    for(const [key,digest] of Object.entries(entries)){
      try{
        if(hash(readFileSync(input(folder,key)))!==digest)issues.push(key+' 已更新')
      }catch{issues.push(key+' 文件缺失')}
    }
    records.push({action:record.action,title:titles[record.action],summary:record.summary})
    if(record.action==='models'){
      if(record.issues?.length)issues.push('未匹配精确模型的器件 '+record.issues.map(item=>item.split(' ')[0]).join('、')+'，按电路用途选用等效模型或手册复核')
    }else issues.push(...(record.issues??[]))
  }
  if(boards.size>1)issues.push('PCB 输入来自不同版本，请重新核对')
  for(const name of Object.keys(operations)){
    if(name!=='review'&&!excluded.has(name)&&!records.some(r=>r.action===name))issues.push(name+' 缺少本轮记录')
  }
  save(join(out,'核验明细.json'),{records,issues,skipped})
  return {summary:'已回读 '+records.length+' 份记录，'+issues.length+' 项待核对'+(skipped.length?'。已跳过：'+skipped.join('、'):''),issues,records}
}
