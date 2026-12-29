import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {mkdtempSync,rmSync} from "node:fs"
import {setTimeout as wait} from "node:timers/promises"
import {Conversations} from "./conversations.mjs"
import {gateway} from "./model.mjs"
import {RequirementsStore} from "./requirements.mjs"
import {SimulationService,discoverNgspice} from "./simulation.mjs"
import {PlanRunner} from "./plan-runner.mjs"
import {handlePlanMessage} from "./plan-chat.mjs"

test("plan questions use bound local gateway while RC bench executes",{skip:!discoverNgspice().available,timeout:30000},async t=>{
 const root=mkdtempSync(join(tmpdir(),"mm-status-"))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const requirements=new RequirementsStore(join(root,"records"))
 const record=requirements.initialize("p","RC","RC 低通滤波器，10kΩ，100nF","v")
 const service=new SimulationService({directory:join(root,"sim")})
 await service.init()
 const current=()=>({kind:"existing",projectId:"p",projectVersion:"v",uuid:"p",path:"",versionId:"v"})
 const conversations=new Conversations({file:join(root,"chat.json"),current,notify:()=>{}})
 const cfg={id:"cloud",model:"offline",base:"https://offline.invalid"}
 const proxy=await gateway(()=>[cfg],{},()=>{throw Error("unexpected cloud confirmation")},{conversations})
 t.after(()=>proxy.server.close())
 const scope="agent-session:test"
 const ask=async(text,stream=false)=>{
  const id=conversations.prepare(scope,text)
  const turn=conversations.requests.get(id)
  turn.planReply=handlePlanMessage({text,plans,record,mode:turn.mode,version:"v"})
  const tag=String.fromCodePoint(0xe0001,...Array.from(id,c=>0xe0000+c.charCodeAt(0)),0xe007f)
  const r=await fetch(proxy.url+"/cloud/v1/chat/completions",{method:"POST",headers:{authorization:"Bearer "+proxy.token},body:JSON.stringify({model:cfg.model,stream,messages:[{role:"user",content:text+tag}]})})
  assert.equal(r.status,200)
  if(!stream)return (await r.json()).choices[0].message.content
  const chunks=await r.text()
  assert.ok(chunks.endsWith("data: [DONE]\n\n"))
  return JSON.parse(chunks.split("\n")[0].slice(6)).choices[0].delta.content
 }
 let status,paused,measurement
 const plans=new PlanRunner({root,current,requirements,simulate:async request=>{
  const pending=service.run(request)
  status=await ask("当前做到哪一步了？",true)
  paused=await ask("暂停一下")
  measurement=await pending
  return measurement
 }})
 await ask("制定开发计划")
 const p=plans.get("p")
 plans.command("p",{planId:p.planId,action:"start"})
 while(plans.running.size)await wait(10)
 assert.match(status,/已完成 2 \/ 6 项/)
 assert.match(status,/正在执行「固定测试台仿真/)
 assert.match(paused,/已暂停/)
 assert.equal(measurement.status,"passed")
 assert.equal(p.status,"已暂停")
 assert.equal(p.tasks[2].status,"已完成")
 assert.equal(p.tasks[3].status,"待执行")
 assert.equal(handlePlanMessage({text:"为什么选择 SHT30？"}),undefined)
 assert.match(handlePlanMessage({text:"继续开发",plans,record,version:"v",mode:"discussion"}),/未执行/)
 assert.equal(p.status,"已暂停")
 assert.match(await ask("取消这次修改"),/已取消/)
 assert.match(await ask("继续开发"),/执行中/)
 while(plans.running.size)await wait(10)
 assert.equal(p.tasks[2].artifacts.length,1)
 assert.equal(p.tasks[2].verificationEvidence.length,1)
})
