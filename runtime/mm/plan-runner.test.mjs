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
test("edited acceptance, independent task order and optional omissions survive restart",t=>{
 const root=mkdtempSync(join(tmpdir(),"mm-edit-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const requirements=new RequirementsStore(join(root,"meta"));
 for(const [projectId,text] of [["passive","RC 低通 10kΩ 100nF"],["device","桌面温湿度计，USB 供电，OLED 显示"]]){
  const record=requirements.initialize(projectId,projectId,text,"v");
  const open=()=>new PlanRunner({root,requirements,current:()=>({projectId,projectVersion:"v"})});
  const runner=open();
  const {planId}=runner.make(record,"v");
  const edit=(action,taskId,value)=>runner.command(projectId,{planId,action,taskId,value});
  edit("acceptance",undefined,"保留原始测量证据");
  if(projectId==="passive"){
   edit("up","schematic");
   assert.throws(()=>edit("up","schematic"),/依赖/);
  }else{
   edit("omit","enclosure");
   assert.throws(()=>edit("omit","pcb"),/安全检查/);
  }
  const saved=open().get(projectId);
  assert.equal(saved.acceptance,"保留原始测量证据");
  assert.equal(saved.status,"等待确认");
  if(projectId==="passive")assert.deepEqual(saved.tasks.slice(2,4).map(t=>t.taskId),["schematic","simulation"]);
  else assert.deepEqual(saved.omitted,["enclosure"]);
  const done=new Set();
  for(const task of saved.tasks){
   assert.ok(task.dependencies.every(dep=>done.has(dep)));
   assert.notEqual(task.taskId,"enclosure");
   done.add(task.taskId);
  }
 }
});

test("divider plan derives the DC bench from confirmed Chinese requirements and reuses evidence after restart",
 {skip:!discoverNgspice().available,timeout:30000},async t=>{
 const root=mkdtempSync(join(tmpdir(),"mm-divider-"))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const requirements=new RequirementsStore(join(root,"records"))
 const record=requirements.initialize("divider","二分压","设计一个无主控分压器，5V 输入，两颗 10kΩ 电阻串联，输出 2.5V，中点加测试点","v1")
 const engine=new SimulationService({directory:join(root,"sim")})
 let calls=0
 const open=()=>new PlanRunner({root,requirements,current:()=>({projectId:"divider",projectVersion:"v1",uuid:"v1",path:""}),
   simulate:async request=>{
     calls++
     assert.deepEqual(request,{analysis:"divider-dc",vin:5,r1:10000,r2:10000})
     const report=await engine.run(request)
     assert.equal(report.measured.vout,2.5)
     assert.ok(report.verified)
     return report
   },
   graph:async()=>{throw Error("未连接目标 EDA 工程")}
 })
 const p=open().make(record,"v1")
 assert.ok(!p.tasks.some(t=>t.taskId==="firmware"))
 async function execute(){
  const runner=open()
  runner.command("divider",{planId:p.planId,action:"start"})
  while(runner.running.size)await wait(10)
  const tasks=open().get("divider").tasks
  assert.equal(tasks.find(t=>t.taskId==="calculate").message,"输出 2.5 V")
  assert.equal(tasks.find(t=>t.taskId==="simulation").status,"已完成")
  assert.equal(tasks.find(t=>t.taskId==="schematic").status,"已失败")
  return tasks.find(t=>t.taskId==="simulation").artifacts
 }
 assert.deepEqual(await execute(),await execute())
 assert.equal(calls,1)
})
import {checkCarrierInterfaces,carrierSpec} from "./carrier-spec.mjs";
test("selection records the same candidate pin checks as carrier generation",async t=>{
 const root=mkdtempSync(join(tmpdir(),"mm-selection-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const requirements=new RequirementsStore(join(root,"meta"));
 const text="桌面温湿度计，SHT30，右侧增加按键";
 const record=requirements.initialize("workspace:p","温湿度计",text,"p");
 const runner=new PlanRunner({root,requirements,current:()=>({projectId:record.projectId,projectVersion:"p"})});
 const plan=runner.make(record,"p");
 const task=plan.tasks.find(t=>t.taskId==="selection");
 assert.equal(task.reason,"");
 const result=await runner.execute(plan,task);
 assert.equal(result.status,"已完成");
 assert.deepEqual(result.data.spec,carrierSpec(text));
 const spec=result.data.spec;
 spec.key.gpio=5;
 assert.throws(()=>checkCarrierInterfaces(spec),/冲突/);
 spec.key.gpio=3;
 spec.ports[2].address=spec.ports[1].address;
 assert.throws(()=>checkCarrierInterfaces(spec),/重复/);
});
