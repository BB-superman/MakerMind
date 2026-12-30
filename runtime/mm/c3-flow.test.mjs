import test from "node:test";
import assert from "node:assert/strict";
import {climateActions,c3Option} from "./c3-flow.mjs";

const args={scope:"a",planId:"plan"};
function fixture(build){
  const s={scope:"a",mode:"auto",kind:"none",text:"桌面温湿度计，左侧按键，0x45",definition:{key:"key",planId:"plan"}};
  const events=[],saved=[];
  const actions=climateActions({build,bin:()=>"cli",key:()=>"key",audit:{append:e=>events.push(e.type)},
    conversations:{state:()=>s,save:x=>saved.push(structuredClone(x))}});
  return {s,events,saved,...actions};
}
test("C3 creation keeps alternatives explicit",()=>{
  assert.deepEqual(c3Option("桌面温湿度计，左侧按键，0x45"),{side:"left",address:69});
  for(const text of ["无主控分压器","RC 滤波器","温湿度计无屏","温湿度计不要按键","锁定温湿度计","温湿度计裸片"])
    assert.equal(c3Option(text),undefined);
});
test("review failure remains visible after restoring the same draft",async()=>{
  const f=fixture(async(service,option,bin,stage)=>{
    for(const step of ["schematic","placement","routing"])await stage(step);
    return {failures:["clearance"],candidatePath:"copy",productionEligible:false};
  });
  const result=await f.handle("c3-build",args);
  assert.deepEqual(f.events,["climate.start","climate.schematic","climate.placement","climate.routing","climate.review"]);
  assert.equal(result.stage,"待复核");
  assert.equal(f.preview(f.saved.at(-1)).run.candidatePath,"copy");
  assert.equal(f.preview(f.saved[1]).run.stage,"已中断，可重新生成");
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
  await assert.rejects(f.handle("c3-build",args),/模式/);
  await assert.rejects(f.handle("c3-build",args));
  assert.equal(calls,1);
  assert.equal(f.events.at(-1),"climate.failed");
});
