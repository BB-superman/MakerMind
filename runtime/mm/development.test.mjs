import {test} from "node:test";
import assert from "node:assert/strict";
import {develop,bench,scale} from "./development.mjs";
import {parseRequirements} from "./requirements.mjs";
const record=text=>({name:"测试",projectId:"p",version:1,items:parseRequirements(text)});
test("scope and product-specific dependencies",()=>{
  assert.equal(scale("什么是分压电路？"),"answer");
  assert.equal(scale("将 R1 改成 10kΩ"),"change");
  for(const text of ["无主控分压器","RC 低通滤波器"]){
    const ids=develop(record(text),"v").tasks.map(t=>t.taskId);
    assert.ok(ids.includes("simulation")&&!ids.includes("firmware"));
  }
  const plan=develop(record("桌面温湿度计，锁定屏幕和 USB，在右侧增加按键切换温标"),"v");
  assert.ok(plan.impact.includes("复核 GPIO"));
  assert.equal(plan.impact.filter(i=>i.includes("保持")).length,2);
  assert.deepEqual(plan.tasks.find(t=>t.taskId==="integration").dependencies,["pcb","enclosure","firmware"]);
});
test("derive confirmed parameters without substituting defaults",()=>{
  assert.equal(bench("RC 低通滤波器"),undefined);
  assert.ok(Math.abs(bench("RC 低通 10kΩ 100nF").frequency-159.155)<0.001);
  assert.deepEqual(bench("分压器，5V 输入，两个10kΩ电阻，输出2.5V"),{analysis:"divider-dc",vin:5,r1:10000,r2:10000});
});
