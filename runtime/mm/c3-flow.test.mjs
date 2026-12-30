import test from "node:test";
import assert from "node:assert/strict";
import {TaskManager} from "./tasks.mjs";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {climateActions,c3Option,buildClimate} from "./c3-flow.mjs";

const args={scope:"a",planId:"plan"};
function fixture(build,root=mkdtempSync(join(tmpdir(),"mm-c3-task-")),restored,lookup){
  const tasks=new TaskManager({root});
  const s=restored??{scope:"a",mode:"auto",kind:"none",text:"桌面温湿度计，左侧按键，0x45",definition:{key:"key",planId:"plan"}};
  const events=[],saved=[];
  const service={skillRoot:()=>fileURLToPath(new URL("../../resources/easyeda/skills/easyeda-eprj3-skill",import.meta.url))};
  const actions=climateActions({lookup,service,saveRevision:()=>{},tasks,build,bin:()=>"cli",key:()=>"key",audit:{append:e=>events.push(e.type)},
    conversations:{state:()=>s,save:x=>saved.push(structuredClone(x))}});
  return {s,events,saved,tasks,root,...actions};
}
function listings(keywords){
  return keywords.map((q,i)=>{
    if(/^C\d+$/.test(q))return [];
    const [value,supplierPackage]=q.split(" ");
    const res=value.endsWith("Ω");
    return [{name:"MPN-"+value,code:"C"+(100+i),supplierPackage,packageName:(res?"R":"C")+supplierPackage,
      description:value+(res?" ±1% 100mW":" ±10% 16V")}];
  });
}
test("online selection saves matches, retries only missing parts and reuses all bindings after restart",async()=>{
  let calls=0;
  const build=async(_,option)=>{
    assert.equal(option.passives.length,19);
    if(++calls===1)throw Error("EDA interrupted");
    return {failures:[],candidatePath:"copy"};
  };
  let missing=true;
  const f=fixture(build,undefined,undefined,async(_,{keywords})=>{
    if(!missing)assert.deepEqual(keywords,["100nF 0402"]);
    return listings(keywords).map((rows,i)=>missing&&keywords[i]==="100nF 0402"?[]:rows);
  });
  const {id}=await f.handle("c3-build",args);
  assert.match((await f.tasks.waitForCompletion(id)).error.message,/C1/);
  assert.equal(calls,0);
  assert.equal(f.saved.at(-1).climateRuns[0].option.passives.length,18);
  missing=false;
  await f.tasks.retry(id);
  assert.match((await f.tasks.waitForCompletion(id)).error.message,/EDA interrupted/);
  const restored=fixture(build,f.root,f.saved.at(-1),async()=>{throw Error("offline")});
  await restored.tasks.init();
  await restored.tasks.resume(id);
  assert.equal((await restored.tasks.waitForCompletion(id)).state,"completed");
  assert.equal(calls,2);
  assert.equal(restored.events.includes("climate.selection"),false);
  assert.deepEqual(restored.s.climateRuns[0].option.passives,f.s.climateRuns[0].option.passives);
});
test("a mode change during online lookup stops selection before the first write",async()=>{
  let writes=0;
  const f=fixture(async()=>{writes++},undefined,undefined,async(_,{keywords})=>{
    f.s.mode="discussion";
    return listings(keywords);
  });
  const {id}=await f.handle("c3-build",args);
  assert.match((await f.tasks.waitForCompletion(id)).error.message,/模式/);
  assert.equal(writes,0);
  assert.deepEqual(f.s.climateRuns[0].option.passives,[]);
});
test("revision retains bindings, skips generic locks and respects locked key removal",async()=>{
  const build=async()=>({failures:[],candidatePath:"copy"});
  const f=fixture(build,undefined,undefined,async(_,{keywords})=>listings(keywords));
  const {id}=await f.handle("c3-build",args);
  assert.equal((await f.tasks.waitForCompletion(id)).state,"completed");
  const option=f.s.climateRuns[0].option;
  option.passives=option.passives.filter(p=>p.ref!=="R6");
  const prev={id,option,locks:["R13"],snapshot:{poses:{R5:[1,2,0],R6:[3,4,0]}}};
  f.s.climateHistory={current:id,versions:[prev]};
  f.s.text="移除温标键，锁定 R5 和 R6";
  await assert.rejects(f.handle("c3-build",args),/已锁定/);
  prev.locks=[];
  const next=await f.handle("c3-build",args);
  assert.equal((await f.tasks.waitForCompletion(next.id)).state,"completed");
  const selected=f.s.climateRuns[1].option.passives;
  assert.deepEqual(selected,option.passives.filter(p=>p.ref!=="R13"));
  assert.equal(option.passives.length,18);
});
test("C3 creation keeps alternatives explicit",()=>{
  assert.deepEqual(c3Option("桌面温湿度计，左侧按键，0x45"),{side:"left",address:69,displayAddress:60,unitKey:true});
  for(const text of ["无主控分压器","RC 滤波器","温湿度计无屏","温湿度计不要按键","锁定温湿度计","温湿度计裸片"])
    assert.equal(c3Option(text),undefined);
});
test("review failure remains visible after restoring the same draft",async()=>{
  const f=fixture(async(service,option,bin,stage)=>{
    for(const step of ["schematic","placement","routing"])await stage(step);
    return {failures:["clearance"],candidatePath:"copy",productionEligible:false};
  });
  const started=await f.handle("c3-build",args);
  await f.tasks.waitForCompletion(started.id);
  const result=f.preview(f.s).run;
  assert.deepEqual(f.events,["climate.start","climate.schematic","climate.placement","climate.routing","climate.review"]);
  assert.equal(result.stage,"待复核");
  assert.equal(f.preview(f.saved.at(-1)).run.candidatePath,"copy");
  assert.equal(f.tasks.tasks.get(started.id).progress.message,"待复核");
  f.s.definition.planId="other";
  assert.equal(f.preview(f.s).run,undefined);
});
test("discussion, stale plan and duplicate request never dispatch the builder",async()=>{
  let calls=0;
  const f=fixture(async(service,option,bin,stage)=>{
    calls++;
    await assert.rejects(f.handle("c3-build",args));
    f.s.mode="discussion";
    await stage("placement");
  });
  await assert.rejects(f.handle("c3-build",{...args,planId:"old"}));
  const started=await f.handle("c3-build",args);
  const failed=await f.tasks.waitForCompletion(started.id);
  assert.match(failed.error.message,/模式/);
  await assert.rejects(f.handle("c3-build",args));
  assert.equal(calls,1);
  assert.equal(f.events.at(-1),"climate.failed");
});

function testShell(calls){
  return async work=>{
      calls.push("shell");
      mkdirSync(join(work,"enclosure"));
      for(const file of ["cad-job.json","shell-status.json","enclosure/result.json","enclosure/lower-shell.step",
        "enclosure/lid.step","enclosure/enclosure.step","enclosure/lid.stl","enclosure/lower-shell.stl"])
        writeFileSync(join(work,file),"test");
      return {stepReadback:true};
    };
}

function stageFiles(dir,stage){
  const work=join(dir,stage);
  mkdirSync(join(work,"C3Climate.eprj3","pcb"),{recursive:true});
  for(const file of ["design.json","geometry.json","build-report.json","readback.json","verification.json",
      "placement.json","C3Climate.eprj3/pcb/PCB1.epcb2"])writeFileSync(join(work,file),stage);
  return {work,verified:true};
}

test("cancel after placement, restore from disk and finish without duplicate writes",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mm-c3-resume-"));
  const calls=[];
  const entered=Promise.withResolvers(),release=Promise.withResolvers();
  const tools={
    enclosure:testShell(calls),
    schematic:async()=>{calls.push("sch");return stageFiles(root,"sch")},
    placement:async()=>{
      calls.push("pcb");entered.resolve();await release.promise;
      return stageFiles(root,"pcb");
    },
    firmware:async()=>{calls.push("fw");return {compile:"passed"}},
    routing:async()=>{
      calls.push("route");
      const {work}=stageFiles(root,"route");
      for(const file of ["route-review.json","route-input.json","native-placement.json"])writeFileSync(join(work,file),"{}");
      return {failures:["clearance"],candidatePath:"candidate",summary:"待复核",evidence:join(work,"route-review.json")};
    }
  };
  const build=(a,b,c,d,ctx)=>buildClimate(a,b,c,d,{...ctx,tools});
  const first=fixture(build,root);
  const {id}=await first.handle("c3-build",args);
  await entered.promise;
  await first.tasks.cancel(id);
  release.resolve();
  assert.equal((await first.tasks.waitForCompletion(id)).state,"cancelled");
  const restored=fixture(build,root,first.saved.at(-1));
  await restored.tasks.init();
  assert.ok(restored.preview(restored.s).run.canResume);
  const queues=await restored.tasks.railQueues([{id}]);
  assert.equal(queues.queue.length,0);
  assert.equal(queues.productTasks[0].id,id);
  restored.s.mode="discussion";
  const blocked=(await restored.tasks.railQueues([])).productTasks[0];
  assert.equal(blocked.canResume,false);
  assert.match(blocked.blocked,/自动模式/);
  await assert.rejects(restored.tasks.resume(id),/自动模式/);
  restored.s.mode="auto";
  assert.equal((await restored.tasks.railQueues([])).productTasks[0].canResume,true);
  await restored.tasks.resume(id);
  const task=await restored.tasks.waitForCompletion(id);
  assert.equal(task.state,"completed");
  assert.equal(task.progress.message,"待复核 外壳 STEP 回读通过，元件装配待核实。 固件已编译，未烧录或实测。");
  assert.equal(task.attempts,2);
  assert.equal((await restored.tasks.resume(id)).status,"already_completed");
  assert.deepEqual(calls,["sch","pcb","route","fw","shell"]);
  assert.equal(restored.preview(restored.s).run.candidatePath,"candidate");
});

test("restart marks unfinished task interrupted, changed geometry prevents reuse",async()=>{
  const f=fixture(async(a,b,c,d,ctx)=>buildClimate(a,b,c,d,{...ctx,tools:{
    schematic:async()=>stageFiles(f.root,"sch"),placement:async()=>{throw Error("EDA offline")}
  }}));
  const {id}=await f.handle("c3-build",args);
  await f.tasks.waitForCompletion(id);
  const file=join(f.root,id,"task.json");
  const task=JSON.parse(readFileSync(file));
  writeFileSync(file,JSON.stringify({...task,state:"running"}));
  const restored=fixture(buildClimate,f.root,f.saved.at(-1));
  await restored.tasks.init();
  assert.equal(restored.preview(restored.s).run.stage,"已中断");
  writeFileSync(join(f.root,"sch","geometry.json"),"changed");
  await restored.tasks.retry(id);
  assert.match((await restored.tasks.waitForCompletion(id)).error.message,/已变更/);
});

test("firmware retry uses the saved full-board result",async()=>{
  const calls=[];
  const tools={
    enclosure:testShell(calls),
    schematic:async()=>stageFiles(f.root,"sch"),
    placement:async()=>stageFiles(f.root,"pcb"),
    routing:async()=>{
      calls.push("route");
      const {work}=stageFiles(f.root,"routed");
      for(const file of ["route-review.json","route-input.json","native-placement.json"])writeFileSync(join(work,file),"{}");
      return {failures:["clearance"],candidatePath:"pcb-copy",evidence:join(work,"route-review.json"),summary:"待复核"};
    },
    firmware:async()=>{
      calls.push("compile");
      return calls.length===2?{compile:"failed",reason:"tool unavailable"}:{compile:"passed"};
    }
  };
  const f=fixture((a,b,c,d,ctx)=>buildClimate(a,b,c,d,{...ctx,tools}));
  const {id}=await f.handle("c3-build",args);
  assert.equal((await f.tasks.waitForCompletion(id)).state,"failed");
  assert.equal(f.preview(f.s).run.candidatePath,"pcb-copy");
  await f.tasks.retry(id);
  assert.equal((await f.tasks.waitForCompletion(id)).state,"completed");
  assert.deepEqual(calls,["route","compile","shell","compile"]);
  assert.equal(f.preview(f.s).run.stage,"待复核");
});
