import {readCcSwitchDatabase} from "../runtime/mm/cc-switch.mjs";
import {gateway} from "../runtime/mm/model.mjs";
import {Conversations} from "../runtime/mm/conversations.mjs";
import {prepareChat} from "../runtime/mm/chat-prepare.mjs";
import {RequirementsStore,requirementProjectId} from "../runtime/mm/requirements.mjs";
import {RequirementWorkflow} from "../runtime/mm/requirement-workflow.mjs";
import {manifestDirectory} from "../runtime/mm/mutation.mjs";
import {join,resolve} from "node:path";
import {homedir} from "node:os";
import {mkdtempSync} from "node:fs";
import assert from "node:assert/strict";

const projects=process.argv.slice(2).map(path=>({kind:"existing",path:resolve(path)}));
assert.equal(projects.length,2,"请提供两个独立测试工程目录");
const cfg=readCcSwitchDatabase(join(homedir(),".cc-switch","cc-switch.db")).entries.find(
  x=>x.name==="gpt_pro" && x.model==="gpt-6.3-astra" && x.enabled!==false && x.base.startsWith("https://"));
assert.ok(cfg,"未找到 Astra HTTPS 配置");
const root=mkdtempSync(resolve("local-data/isolation-"));
const hashes=()=>Promise.all(projects.map(async p=>(await manifestDirectory(p.path)).fingerprint));
const before=await hashes();
assert.notEqual(...before);
console.log(root,cfg.name,cfg.model,before);
const codes=["RC731","DIV926"];
const seed=new RequirementsStore(root);
projects.forEach((p,i)=>seed.initialize(requirementProjectId(p),"测试","产品代号为"+codes[i],"v1"));
const requirements=new RequirementsStore(root);
let active;
const current=()=>active;
const conversations=new Conversations({file:join(root,"sessions.json"),current,notify(){}});
const requirementFlow=new RequirementWorkflow({store:requirements,current,key:requirementProjectId});
const text="查看需求清单，只回答产品代号。";
const approvals=[];
const started=[],finished=[];
const firstApproval=Promise.withResolvers();
const g=await gateway(()=>[cfg],{},async (_,data)=>{
  const i=approvals.length;
  assert.equal(data,JSON.stringify(requirements.get(requirementProjectId(projects[i])).items.map(({text,confirmed,source})=>({text,confirmed,source}))));
  approvals.push(i);
  if(i===0)firstApproval.resolve();
  return true;
},{conversations});
async function ask(i){
  active=projects[i];
  const scope="agent-session:check-"+i;
  const id=prepareChat({scope,text},{conversations,metadataKey:requirementProjectId,requirements,requirementFlow});
  const tag=String.fromCodePoint(0xe0001,...Array.from(id,c=>0xe0000+c.charCodeAt(0)),0xe007f);
  started[i]=Date.now();
  console.log("start",i,started[i],text);
  const r=await fetch(g.url+"/"+cfg.id+"/v1/chat/completions",{
    method:"POST",headers:{Authorization:"Bearer "+g.token,"Content-Type":"application/json"},
    body:JSON.stringify({model:cfg.model,messages:[{role:"user",content:text+tag}],stream:false}),
    signal:AbortSignal.timeout(90000)
  });
  const data=await r.json();
  const answer=data.choices?.[0]?.message?.content;
  finished[i]=Date.now();
  console.log("end",i,finished[i],r.status,answer);
  assert.ok(answer?.includes(codes[i])&&!answer.includes(codes[1-i]));
}
try{
  const a=ask(0);
  await Promise.race([a,firstApproval.promise]);
  assert.equal(approvals.length,1);
  await Promise.all([a,ask(1)]);
  assert.equal(approvals.length,2);
  assert.ok(started[1]<finished[0],"请求未重叠");
  console.log("请求重叠毫秒",Math.min(...finished)-started[1]);
}finally{
  g.server.close();
  assert.deepEqual(await hashes(),before);
  console.log("工程目录指纹一致");
}
