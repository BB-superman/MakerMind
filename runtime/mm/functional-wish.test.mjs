import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {intent} from "./conversations.mjs";
import {recommendBench} from "./functional-wish.mjs";
import {confirmedBench,develop} from "./development.mjs";
import {RequirementsStore} from "./requirements.mjs";

const wish="把 5V 降到 2.5V 给 ADC 采样";
const parts=[{id:"R1",value:"10k"},{id:"R2",value:"10k"}];
test("functional wishes distinguish requests from discussion",()=>{
  assert.equal(intent(wish),"create");
  assert.equal(intent("过滤传感器信号中的高频噪声"),"create");
  assert.equal(intent("如何"+wish),"discussion");
});
test("confirmed proposal survives restart separately and becomes stale on edit",t=>{
  const dir=mkdtempSync(join(tmpdir(),"functional-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const store=new RequirementsStore(dir);
  const proposal=recommendBench("divider",parts,wish,5);
  store.initialize("project","ADC",wish,"v1",proposal);
  const record=new RequirementsStore(dir).get("project");
  assert.equal(record.items[0].text,wish);
  assert.equal(record.items[1].source,"recommendation");
  assert.deepEqual(confirmedBench(record.items),{analysis:"divider-dc",vin:5,r1:10000,r2:10000});
  assert.ok(develop(record,"v1").tasks.some(t=>t.taskId==="simulation"));
  const next=store.apply("project",1,[{action:"edit",id:record.items[0].id,text:"改为 3V"}],"v1");
  assert.equal(confirmedBench(next.items),undefined);
});
test("use resolved values and reject inconsistent ADC ratios",()=>{
  assert.throws(()=>recommendBench("divider",parts,wish,3),/不符/);
  assert.throws(()=>recommendBench("divider",parts,wish.replace("2.5","2"),5),/不符/);
  const rc=recommendBench("rc-lowpass",[parts[0],{id:"C1",value:"100nF"}],"滤除高频噪声");
  assert.equal(rc.request.frequency.toFixed(3),"159.155");
  assert.equal(recommendBench("other",parts,wish),undefined);
});
import {draftRequirements} from "./requirements.mjs";
test("draft preview uses only the approved, current engineering proposal",()=>{
  const proposal=recommendBench("divider",parts,wish,5);
  const list={approved:true,text:wish,plan:{proposal}};
  const preview=onlineParts=>draftRequirements({text:wish,onlineParts});
  for(const invalid of [undefined,{...list,approved:false},{...list,stale:true},{...list,text:"旧需求"}]){
    assert.equal(confirmedBench(preview(invalid)),undefined);
  }
  const items=preview(list);
  assert.deepEqual(confirmedBench(items),proposal.request);
  const plan=develop({projectId:"draft",version:0,items},"draft");
  assert.ok(plan.tasks.some(t=>t.taskId==="simulation"));
  assert.ok(!plan.tasks.some(t=>t.taskId==="firmware"));
});
import {previewSimulation} from "./conversations.mjs";
import {SimulationService,discoverNgspice} from "./simulation.mjs";
test("preview displays real ngspice values before creating a project",{skip:!discoverNgspice().available},async t=>{
  const directory=mkdtempSync(join(tmpdir(),"mm-preview-"));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const service=new SimulationService({directory});
  const run=request=>service.run(request);
  const dc=await previewSimulation(run,recommendBench("divider",parts,wish,5).request);
  assert.equal(dc.summary,"输出 2.5 V");
  assert.equal((await service.get(dc.id)).verified,true);
  const ac=await previewSimulation(run,recommendBench("rc-lowpass",[parts[0],{id:"C1",value:"100nF"}],"滤波").request);
  assert.match(ac.summary,/159.15 Hz，增益 0.7071，相位 -45.00°/);
  assert.ok(ac.verified);
});

test("passive product keeps approved bench after enclosure edits but invalidates electrical edits",t=>{
  const dir=mkdtempSync(join(tmpdir(),"passive-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const store=new RequirementsStore(dir);
  const proposal=recommendBench("divider",parts,wish,5);
  const first=store.initialize("p","ADC",wish,"v",proposal);
  const plan=develop(first,"v");
  const simulation=plan.tasks.find(t=>t.taskId==="simulation");
  simulation.status="已完成";
  const second=store.apply("p",1,[{action:"add",text:"外壳增加安装柱"}],"v");
  const next=develop(second,"v",plan);
  assert.deepEqual(confirmedBench(second.items),proposal.request);
  assert.equal(next.tasks.find(t=>t.taskId==="simulation").status,"已完成");
  assert.equal(next.tasks.find(t=>t.taskId==="enclosure").optional,false);
  assert.ok(!next.tasks.some(t=>t.taskId==="firmware"));
  const third=store.apply("p",2,[{action:"add",text:"外壳不变，分压输出改为 2V"}],"v");
  assert.equal(confirmedBench(third.items),undefined);
  assert.equal(develop(third,"v",next).tasks.find(t=>t.taskId==="simulation").status,"待复核");
});

test("loaded divider must meet the functional target under the stated load",()=>{
  const goal="把 5V 信号降到 2.5V 供采样，ADC 输入阻抗 10kΩ";
  assert.throws(()=>recommendBench("divider",parts,goal),/不符/);
  const result=recommendBench("divider",[{id:"R1",value:"5k"},parts[1]],goal);
  assert.equal(result.request.rl,10000);
  assert.match(result.text,/2.5V/);
});
test("source and load change the RC passband and relative cutoff",()=>{
  const proposal=recommendBench("rc-lowpass",[parts[0],{id:"C1",value:"100nF"}],
    "滤除高频噪声，源内阻 2kΩ，负载 12kΩ");
  assert.equal(proposal.request.rs,2000);
  assert.equal(proposal.request.rl,12000);
  assert.equal(proposal.request.frequency.toFixed(3),"265.258");
  assert.match(proposal.text,/直流增益 0\.5/);
});

test("restored requirements keep external impedances out of the BOM",()=>{
  const fromText=text=>confirmedBench([{text,confirmed:true}]);
  assert.equal(fromText("分压器，5V 输入，一颗 10kΩ 电阻，负载 10kΩ，输出 2.5V"),undefined);
  assert.deepEqual(fromText("分压器，负载 10kΩ，5V 输入，5kΩ 和 10kΩ，输出 2.5V"),
    {analysis:"divider-dc",vin:5,r1:5000,r2:10000,rl:10000});
  assert.equal(fromText("RC 低通，源内阻 2kΩ，负载 12kΩ，10kΩ 100nF").frequency.toFixed(3),"265.258");
});
