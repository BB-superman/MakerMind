import {searchDevices} from './device-search.mjs'
import { validateOperations } from "./mutation.mjs"

const spec={
 eda_search_devices:['library','全在线查元件库、商城料号、系统库、非系统库及账号可访问的库。关键词为型号或料号，结果仅为候选。'],
 requirements_get:['project','读取当前工程的产品需求'],
 requirements_history:['project','列出需求版本和变更记录'],
 requirements_check:['project','检查冲突、缺失、锁定和待复核需求'],
 requirements_propose:['project','预览一条 AI 建议，不确认、不修改工程'],
 eda_get_status:['status','检测 EDA 是否连接'],
 eda_list_sessions:['sessions','列出 EDA 窗口'],
 eda_get_project:['project','查询当前工程名称和标识'],
 eda_get_document:['project','当前文档名称类型和标识'],
 eda_get_components:['components','列出当前页器件、型号和封装'],
 eda_get_nets:['nets','PCB 网络，电源用途需核实'],
 eda_get_component_stats:['components','统计当前页电阻电容和 U 位号数量'],
 eda_find_component:['components','按位号查询单个器件的型号及封装'],
 eda_get_project_summary:['project','工程及当前文档概览'],
 eda_run_review:['project','读取当前完整嘉立创工程并运行本地只读工程体检，返回有证据位置的 ReviewReport。不会修改或保存原工程。'],
 eda_get_review:['project','读取 MakerMind 最近一次持久化的本地工程体检报告。'],
 eda_get_bom:['project','读取当前嘉立创工程并生成本地 BOM。未知料号、价格和数据手册证据保持未知，不会伪装成 0 或已确认。'],
 eda_get_part_evidence:['project','按制造商料号读取本地缓存的数据手册证据，包含来源、版本、质量、引脚、极限参数和替代料。'],
 eda_list_blocks:['project','列出本地已注册的官方标准电路模块清单、版本、来源、许可证、参数、端口和约束。'],
 eda_inspect_block:['project','读取指定官方标准电路模块的完整 BlockManifest。'],
 eda_simulation_capabilities:['project','检测本机 ngspice 与嘉立创官方仿真网表接口的真实可用状态。'],
 eda_run_simulation:['project','三种测试台均可附加 rs 信号源串联内阻、rl 输出并联负载，仅明确指定时传入。其余参数如下。divider-dc 只传 analysis,vin,r1,r2。rc-lowpass-ac 只传 analysis,r,c,frequency，禁止传 vin。rc-lowpass-tran 只传 analysis,r,c,vin,time。电容 100nF 写成 100n，电阻 10kΩ 写成 10k。返回手算与真实仿真结果。'],
 eda_cross_domain_status:['project','读取当前激活的电子/结构/固件协同版本、锁定约束、STEP/STL 回读和固件编译状态；只读，不暴露完整工程内容。'],
 eda_propose_change:['project','直接为一个或多个修改请求生成真实工程 ChangeSet 并等待用户确认，绝不直接修改或保存工程。一次最多 8 个不同目标；原理图改名时可省略 expected，由服务端读取当前值。'],
 wish_generate:['project','在 MakerMind 新建的空白本地工程草稿中，按用户许愿调用已安装的嘉立创官方 Skill 生成并校验原理图和 PCB。仅用于从零设计新电路，不用于查询或修改已有工程。'],
 skill_list:['','列出内置和已启用的 GitHub Skill、版本、许可证和本地验证状态'],
 skill_inspect:['','读取指定 Skill 的 SKILL.md 或经过路径白名单校验的参考文件']
}
export const tools=Object.entries(spec).map(([name,[,description]])=>{
 if(name==='eda_search_devices')return {type:'function',function:{name,description,parameters:{type:'object',properties:{keyword:{type:'string',maxLength:80},offset:{type:'integer',minimum:0,maximum:1000,multipleOf:5}},required:['keyword'],additionalProperties:false}}}
 if(name==='requirements_propose')return {type:'function',function:{name,description,parameters:{type:'object',properties:{text:{type:'string',maxLength:4000}},required:['text'],additionalProperties:false}}}
 const find=name==='eda_find_component'
 const proposal=name==='eda_propose_change'
 const inspectSkill=name==='skill_inspect'
 const partEvidence=name==='eda_get_part_evidence'
 const inspectBlock=name==='eda_inspect_block'
 const runSimulation=name==='eda_run_simulation'
 const wish=name==='wish_generate'
 const operationProperties={
  kind:{type:'string',enum:['schematic.setComponentName','pcb.moveComponentBy'],description:'修改原理图器件名称或移动 PCB 器件'},
  ref:{type:'string',description:'唯一器件位号，如 R1'},
  expected:{type:'string',description:'原理图器件当前显示值，可省略，由服务端读取并绑定'},
  value:{type:'string',description:'原理图器件新显示值，仅名称修改时提供'},
  dx:{type:'number',description:'PCB X 方向增量，仅移动时提供'},
  dy:{type:'number',description:'PCB Y 方向增量，仅移动时提供'},
 }
 return {type:'function',function:{name,description,parameters:{type:'object',properties:find?{ref:{type:'string',description:'位号如 U3'}}:inspectSkill?{id:{type:'string',description:'Skill 标识'},file:{type:'string',description:'可选的 Skill 内相对文件路径，默认 SKILL.md'}}:partEvidence?{mpn:{type:'string',description:'制造商料号或供应商料号'}}:inspectBlock?{id:{type:'string',description:'BlockManifest 标识'}}:runSimulation?{analysis:{type:'string',enum:['divider-dc','rc-lowpass-ac','rc-lowpass-tran'],description:'固定测试台'},rs:{type:"string",description:"源内阻，如 1k"},rl:{type:"string",description:"负载电阻，如 100k"},vin:{type:'string',description:'输入电压，如 10 或 5V'},r1:{type:'string',description:'分压上臂电阻，如 10k'},r2:{type:'string',description:'分压下臂电阻，如 20k'},r:{type:'string',description:'RC 电阻，如 1k'},c:{type:'string',description:'RC 电容，如 100n'},frequency:{type:'string',description:'AC 频率，如 100Hz 或 1kHz'},time:{type:'string',description:'瞬态时间点，如 100us'}}:wish?{wish:{type:'string',description:'用户希望生成的电路或产品的完整需求，包含电源、接口、功能和尺寸约束'}}:proposal?{
  ...operationProperties,
  operations:{type:'array',minItems:1,maxItems:8,description:'一次确认的多个不同目标修改；与顶层 kind/ref 二选一',items:{type:'object',properties:operationProperties,required:['kind','ref'],additionalProperties:false}},
 }:{},required:find?['ref']:inspectSkill?['id']:partEvidence?['mpn']:inspectBlock?['id']:runSimulation?['analysis']:wish?['wish']:[],additionalProperties:false}}}
})
export function reference(key){
 const references={
  project:'[DMT_Project(getProjectInfo)] 当前工程标识与名称',
  components:'[SCH_PrimitiveComponent(getAll)] / [PCB_PrimitiveComponent(getAll)] 当前页器件',
  nets:'[PCB_Net(getAllNetName)] 当前 PCB 网络',
  document:'[DMT_SelectControl(getCurrentDocumentInfo)] 当前文档类型与标识',
 }
 return references[key]||''
}
function compactReview(report) {
 if(!report||typeof report!=='object')return null
 const evidenceText=value=>{
  if(value===undefined)return undefined
  try{const text=JSON.stringify(value);return text.length>360?text.slice(0,357)+'...':text}
  catch{return undefined}
 }
 const findings=Array.isArray(report.findings)?report.findings:[]
 return {
  id:report.id,
  generatedAt:report.generatedAt,
  trigger:report.trigger,
  project:report.project,
  summary:report.summary,
  stats:report.stats,
  officialChecks:report.officialChecks,
  findings:findings.slice(0,40).map(item=>({
   id:item.id,
   ruleId:item.ruleId,
   category:item.category,
   severity:item.severity,
   title:item.title,
   message:item.message,
   objects:item.objects,
   evidence:evidenceText(item.evidence),
   suggestion:item.suggestion,
   confidence:item.confidence,
   evidenceSource:item.evidenceSource,
  })),
  truncatedFindings:Math.max(0,findings.length-40),
  notice:'以上结论来自本地规则或嘉立创官方只读接口。未验证能力与缺失数据不得表述为通过。',
 }
}
export async function execute(eda,fn,deps={}){
 if(!Object.hasOwn(spec,fn.name))throw Error('禁止调用未授权工具')
 if(fn.name==='eda_search_devices')return searchDevices(eda,JSON.parse(fn.arguments||'{}'),deps.includeProject)
 if(fn.name.startsWith('requirements_')){
  const args=JSON.parse(fn.arguments||'{}')
  const propose=fn.name==='requirements_propose'
  if(!args||Array.isArray(args)||typeof args!=='object'||Object.keys(args).length!==(propose?1:0)||(propose&&typeof args.text!=='string'))throw Error('工具参数无效')
  if(!deps.requirements)throw Error('缺少工程关联')
  return deps.requirements(fn.name,args)
 }
 if(fn.name==='eda_run_review'||fn.name==='eda_get_review'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||Object.keys(raw).length)throw Error('工具参数无效')
  if(!deps.review)throw Error('工程体检服务不可用')
  if(fn.name==='eda_get_review')return {report:compactReview(deps.review.get())}
  if(typeof eda.projectGraph!=='function')throw Error('当前 EDA 适配器不支持完整工程读取')
  const graph=await eda.projectGraph()
  return {report:compactReview(deps.review.run(graph,{trigger:'assistant'}))}
 }
 if(fn.name==='eda_get_bom'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||Object.keys(raw).length)throw Error('工具参数无效')
  if(!deps.bom||typeof eda.projectGraph!=='function')throw Error('BOM 服务不可用')
  const graph=await eda.projectGraph()
  const bom=await deps.bom.buildFromGraph(graph)
  return {bom:{...bom,rows:bom.rows.slice(0,120),truncatedRows:Math.max(0,bom.rows.length-120)}}
 }
 if(fn.name==='eda_get_part_evidence'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||Object.keys(raw).length!==1||typeof raw.mpn!=='string'||!raw.mpn.trim()||raw.mpn.length>160)throw Error('工具参数无效')
  if(!deps.evidence)throw Error('器件证据服务不可用')
  const evidence=await deps.evidence.get(raw.mpn.trim())
  if(!evidence)return {mpn:raw.mpn.trim(),status:'unknown',evidence:null,notice:'本地没有该料号的数据手册证据，未知参数不能视为已确认'}
  return {mpn:evidence.mpn,status:evidence.quality.status,evidence:{manufacturer:evidence.manufacturer,description:evidence.description,package:evidence.package,pinout:evidence.pinout.slice(0,80),absoluteMax:evidence.absoluteMax,recommendedOperating:evidence.recommendedOperating,lifecycle:evidence.lifecycle,alternates:evidence.alternates,source:evidence.source,quality:evidence.quality}}
 }
 if(fn.name==='eda_list_blocks'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||Object.keys(raw).length)throw Error('工具参数无效')
  if(!deps.blocks)throw Error('标准模块注册表不可用')
  return {blocks:await deps.blocks.list()}
 }
 if(fn.name==='eda_inspect_block'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||Object.keys(raw).length!==1||typeof raw.id!=='string'||!raw.id.trim()||raw.id.length>160)throw Error('工具参数无效')
  if(!deps.blocks)throw Error('标准模块注册表不可用')
  return {block:await deps.blocks.get(raw.id.trim())}
 }
 if(fn.name==='eda_simulation_capabilities'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||Object.keys(raw).length)throw Error('工具参数无效')
  if(!deps.simulation)throw Error('仿真服务不可用')
  let official=null
  if(typeof eda.simulationNetlist==='function'){
   try{official=await eda.simulationNetlist()}catch(cause){official={supported:false,available:false,status:'api-limited',error:String(cause?.message||cause)}}
  }
  return {capabilities:await deps.simulation.capabilities({official})}
 }
 if(fn.name==='eda_run_simulation'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object')throw Error('工具参数无效')
  if(!deps.simulation)throw Error('仿真服务不可用')
  return {report:await deps.simulation.run(raw)}
 }
 if(fn.name==='eda_cross_domain_status'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object'||Object.keys(raw).length)throw Error('工具参数无效')
  if(!deps.crossDomain)throw Error('跨专业协同服务不可用')
  const listed=await deps.crossDomain.list({limit:8})
  const active=listed.activeVersionId?await deps.crossDomain.get(listed.activeVersionId):null
  return {
   capabilities:deps.crossDomain.capabilities(),
   activeVersionId:listed.activeVersionId||'',
   versions:listed.versions,
   activeVersion:active?{id:active.id,label:active.label,parentId:active.parentId,status:active.status,fingerprint:active.fingerprint,createdAt:active.createdAt}:null,
   report:active?await deps.crossDomain.getReport(active.id):null,
  }
 }
 if(fn.name==='skill_list')return {skills:deps.skills?.list?.()||[]}
 if(fn.name==='skill_inspect'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||typeof raw.id!=='string'||raw.file!==undefined&&typeof raw.file!=='string')throw Error('工具参数无效')
  if(!deps.skills)throw Error('Skill 注册表不可用')
  return deps.skills.inspect(raw.id,raw.file)
 }
 if(fn.name==='wish_generate'){
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  const keys=raw&&typeof raw==='object'&&!Array.isArray(raw)?Object.keys(raw):[]
  if(keys.length!==1||keys[0]!=='wish'||typeof raw.wish!=='string'||!raw.wish.trim()||raw.wish.length>4000)throw Error('工具参数无效')
  if(!deps.wish||typeof deps.wish.generate!=='function')throw Error('AI 许愿生成服务不可用')
  return deps.wish.generate(raw.wish.trim())
 }
 if(fn.name==='eda_propose_change'){
  if(!deps.mutation)throw Error('工程变更服务不可用')
  let raw
  try{raw=JSON.parse(fn.arguments||'{}')}catch{throw Error('工具参数无效')}
  if(!raw||Array.isArray(raw)||typeof raw!=='object')throw Error('工具参数无效')
  const hasOperations=Object.hasOwn(raw,'operations')
  if(hasOperations&&Object.keys(raw).some(key=>key!=='operations'))throw Error('工具参数无效')
  const operations=validateOperations(hasOperations?raw.operations:[raw])
  const status=eda.status?.()||{}
  const proposal=await deps.mutation.propose({sourcePath:status.path||'',operations})
  return {status:'awaiting_user_confirmation',proposalOnly:true,plan:{
   id:proposal.id,
   state:proposal.state,
   projectName:proposal.projectName,
   changeCount:proposal.changeCount,
   operation:proposal.operation,
   target:{documentName:proposal.target.documentName,documentType:proposal.target.documentType,ref:proposal.target.ref},
   operations:(proposal.changes||[]).map(item=>({operation:item.operation,target:{documentName:item.target.documentName,documentType:item.target.documentType,ref:item.target.ref},before:item.before,expectedAfter:item.expectedAfter})),
   before:proposal.before,
   expectedAfter:proposal.expectedAfter,
   message:'仅生成了待确认计划，工程尚未修改。请让用户在 MakerMind 确认框中确认或取消。',
  }}
 }
 const args=JSON.parse(fn.arguments||'{}'),find=fn.name==='eda_find_component'
 if(!args||Array.isArray(args)||typeof args!=='object'||Object.keys(args).length!==(find?1:0)||find&&(typeof args.ref!=='string'||!/^[A-Za-z][\w.-]{0,39}$/.test(args.ref)))throw Error('工具参数无效')
 const [key]=spec[fn.name]
 if(key==='status')return {connected:!!eda.selected&&!eda.fault,error:eda.fault,version:eda.version}
 if(key==='sessions')return eda.labels
 const {components,...data}=await eda.read(key)
 data.type=({1:'原理图页',3:'PCB'})[data.type]||data.type
 if(find)return {...data,component:components.find(c=>c.ref.toUpperCase()===args.ref.toUpperCase())||null}
 if(fn.name==='eda_get_component_stats'){
 const count=r=>components.filter(c=>r.test(c.ref)).length
 return {...data,total:components.length,R:count(/^R\d/i),C:count(/^C\d/i),U:count(/^U\d/i),note:'仅当前文档按位号统计，U 不一定是芯片',candidates:components.filter(c=>/^U\d/i.test(c.ref))}
 }
 return {...data,components}
}
