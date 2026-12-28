const spec={
 eda_get_status:['status','检测 EDA 是否连接'],
 eda_list_sessions:['sessions','列出 EDA 窗口'],
 eda_get_project:['project','查询当前工程名称和标识'],
 eda_get_document:['project','当前文档名称类型和标识'],
 eda_get_components:['components','列出当前页器件、型号和封装'],
 eda_get_nets:['nets','PCB 网络，电源用途需核实'],
 eda_get_component_stats:['components','统计当前页电阻电容和 U 位号数量'],
 eda_find_component:['components','按位号查询单个器件的型号及封装'],
 eda_get_project_summary:['project','工程及当前文档概览']
}
export const tools=Object.entries(spec).map(([name,[,description]])=>{
 const find=name==='eda_find_component'
 return {type:'function',function:{name,description,parameters:{type:'object',properties:find?{ref:{type:'string',description:'位号如 U3'}}:{},required:find?['ref']:[],additionalProperties:false}}}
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
export async function execute(eda,fn){
 if(!Object.hasOwn(spec,fn.name))throw Error('禁止调用未授权工具')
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
