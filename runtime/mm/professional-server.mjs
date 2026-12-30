import {Server} from "@modelcontextprotocol/sdk/server/index.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {ListToolsRequestSchema,CallToolRequestSchema} from "@modelcontextprotocol/sdk/types.js";
import {inspectStep,localSlice} from "./professional-tools.mjs";
import {resolve} from "node:path";
console.log=console.error;
const root=resolve(process.argv[2]);
const config=JSON.parse(process.env.MM_SLICE_PROFILE||"{}");
const server=new Server({name:"makermind-professional",version:"0.1.0"},{capabilities:{tools:{}}});
const definitions=[
  ["cad_inspect_step","读取绑定工程的装配 STEP，测量三维外形和体积",true],
  ["bambu_slice_local","使用本地拓竹 Studio 切片上下壳，仅导出 3MF",false]
];
server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:definitions.map(([name,description,readOnlyHint])=>({
  name,description,inputSchema:{type:"object",properties:{},additionalProperties:false},
  annotations:{readOnlyHint,destructiveHint:false,openWorldHint:false}
}))}));
server.setRequestHandler(CallToolRequestSchema,async({params})=>{
  try{
    if(Object.keys(params.arguments??{}).length)throw Error("工具仅使用已绑定的版本");
    const value=params.name==="cad_inspect_step"?await inspectStep(root):
      params.name==="bambu_slice_local"?await localSlice(root,config):null;
    if(!value)throw Error("未知专业工具");
    return {content:[{type:"text",text:JSON.stringify(value)}]};
  }catch(e){return {isError:true,content:[{type:"text",text:e.message.slice(-500)}]}}
});
await server.connect(new StdioServerTransport());
