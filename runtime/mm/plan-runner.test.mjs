import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as wait} from "node:timers/promises";
import {PlanRunner} from "./plan-runner.mjs";
import {RequirementsStore} from "./requirements.mjs";
import {SimulationService,discoverNgspice} from "./simulation.mjs";
test("online plan reads by UUID, detects netlist drift and never reviews another project",async t=>{
 const root=mkdtempSync(join(tmpdir(),"mm-online-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const requirements=new RequirementsStore(join(root,"meta"));
 const record=requirements.initialize("workspace:p","RC","RC 低通滤波器，10kΩ，100nF","p");
 let uuid="p",value="10k",reviews=0;
 const runner=new PlanRunner({root,requirements,current:()=>({projectId:record.projectId,projectVersion:"p",uuid:"p",path:""}),
   graph:async()=>({project:{uuid},schematicNetlist:{components:{R1:{value}}}}),
   review:()=>{reviews++;throw Error("unexpected review")}});
 const p=runner.make(record,"p");
 const sch=p.tasks.find(t=>t.taskId==="schematic");
 const check=p.tasks.find(t=>t.taskId==="verification");
 const read=await runner.execute(p,sch);
 assert.equal(read.status,"已完成");
 sch.projectHash=read.projectHash;
 value="12k";
 assert.equal((await runner.execute(p,check)).status,"已阻塞");
 uuid="other";
 await assert.rejects(runner.execute(p,sch),/标识不匹配/);
 await assert.rejects(runner.execute(p,check),/标识不匹配/);
 assert.equal(reviews,0);
});
test("actual RC bench, pause at safe boundary, recover, reuse and invalidate evidence",{skip:!discoverNgspice().available,timeout:30000},async t=>{
 const root=mkdtempSync(join(tmpdir(),"mm-plan-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const requirements=new RequirementsStore(join(root,"records"));
 const record=requirements.initialize("p","RC","RC 低通滤波器，10kΩ，100nF","v");
 const service=new SimulationService({directory:join(root,"sim")});
 await service.init();
 let calls=0;
 const open=()=>new PlanRunner({root,requirements,current:()=>({projectId:"p",projectVersion:"v",path:join(root,"missing")}),
 simulate:async request=>{
   calls++;
   const data=await service.run(request);
   console.log(data.status,data.handCalculation,data.measured);
   runner.command("p",{planId,action:"pause"});
   return data;
 }});
 let runner=open();
 const {planId}=runner.make(record,"v");
 const start=async()=>{
   runner.command("p",{planId,action:"start"});
   while(runner.running.size)await wait(10);
   return runner.get("p");
 };
 assert.throws(()=>runner.command("p",{planId,action:"omit",taskId:"verification"}));
 assert.equal((await start()).status,"已暂停");
 runner=open();
 const sim=runner.get("p").tasks[2];
 assert.equal(sim.status,"已完成");
 assert.equal((await start()).status,"已失败");
 assert.equal(calls,1);
 writeFileSync(sim.artifacts[0].path,"invalid");
 await start();
 assert.equal(calls,2);
 runner.command("p",{planId,action:"cancel"});
 assert.equal(open().get("p").status,"已取消");
});
