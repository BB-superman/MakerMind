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
