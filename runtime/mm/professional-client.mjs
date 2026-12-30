import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

export async function professionalCall(root,name,command=process.execPath,config={}){
  const client=new Client({name:"MakerMind",version:"0.1.0"});
  const worker=fileURLToPath(new URL("./professional-server.mjs",import.meta.url));
  const transport=new StdioClientTransport({command,args:[worker,resolve(root)],stderr:"ignore",
    env:{MM_SLICE_PROFILE:JSON.stringify(config)}});
  try{
    await client.connect(transport);
    const {tools}=await client.listTools();
    if(name==="list")return tools;
    if(!tools.some(t=>t.name===name))throw Error("未发现指定专业工具");
    const answer=await client.callTool({name,arguments:{}},undefined,{timeout:345000});
    if(answer.isError)throw Error(answer.content[0].text);
    return JSON.parse(answer.content[0].text);
  }finally{await client.close()}
}
