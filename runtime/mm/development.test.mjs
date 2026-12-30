import {test} from "node:test";
import assert from "node:assert/strict";
import {develop,bench,scale} from "./development.mjs";
import {parseRequirements} from "./requirements.mjs";
const record=text=>({name:"测试",projectId:"p",version:1,items:parseRequirements(text)});
test("enclosure-only revision retains valid electronics evidence",()=>{
  const r=record("桌面温湿度计，SHT30");
  const first=develop(r,"v");
  for(const task of first.tasks)task.status="已完成";
  const second=develop({...r,version:2,items:[...r.items,...parseRequirements("外壳开孔")]}, "v",first);
  const state=id=>second.tasks.find(t=>t.taskId===id).status;
  assert.equal(state("selection"),"已完成");
  assert.equal(state("schematic"),"已完成");
  assert.notEqual(state("enclosure"),"已完成");
});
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
test("divider reads component counts without borrowing unrelated quantities",()=>{
  for(const phrase of ["两颗 10kΩ 电阻串联","2 只 10kΩ 电阻","两枚电阻，各为 10kΩ","R1 和 R2 均为 10kΩ"]){
    assert.deepEqual(bench("分压器，5V 输入，"+phrase+"，输出 2.5V"),{analysis:"divider-dc",vin:5,r1:10000,r2:10000})
  }
  for(const phrase of ["两个测试点，一颗 10kΩ 电阻","12颗 10kΩ 电阻","10kΩ，10kΩ，1kΩ","两颗电阻 10kΩ 和 0Ω"]){
    assert.equal(bench("分压器，5V 输入，"+phrase+"，输出 2.5V"),undefined)
  }
})

test("functional signal goals preview the relevant bench without inventing component values",()=>{
  for(const [text,title] of [["把 5V 降到 2.5V 给 ADC 采样","计算分压与阻值"],["过滤传感器信号中的高频噪声","计算 RC 截止频率"]]){
    const tasks=develop(record(text),"draft").tasks;
    assert.equal(tasks.find(t=>t.taskId==="calculate").title,title);
    assert.ok(tasks.some(t=>t.taskId==="simulation"));
    assert.ok(!tasks.some(t=>t.taskId==="firmware"));
    assert.equal(bench(text),undefined);
  }
  assert.ok(develop(record("做一个温湿度计，过滤传感器信号中的高频噪声"),"draft").tasks.some(t=>t.taskId==="firmware"));
});
test("replanning preserves custom order and distinguishes retained evidence from new work",()=>{
  const r=record("RC 低通滤波器，10kΩ，100nF");
  const old=develop(r,"v");
  const tasks=old.tasks;
  const sim=tasks.findIndex(t=>t.taskId==="simulation");
  tasks[sim].status="已完成";
  [tasks[sim],tasks[sim+1]]=[tasks[sim+1],tasks[sim]];
  const next=develop({...r,version:2,items:[...r.items,...parseRequirements("外壳增加安装柱")]},"v",old);
  const ids=next.tasks.map(t=>t.taskId);
  assert.ok(ids.indexOf("schematic")<ids.indexOf("simulation"));
  assert.ok(next.changes.retained.some(s=>s.includes("仿真")));
  assert.ok(next.changes.added.some(s=>s.includes("结构")));
  assert.ok(!ids.includes("firmware"));
  for(const task of next.tasks)for(const id of task.dependencies)assert.ok(ids.indexOf(id)<ids.indexOf(task.taskId));
});
